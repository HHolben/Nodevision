// Start only test-owned Chromium processes with bounded startup, isolated
// profiles and useful diagnostics. The single-process mode is opt-in for VMs
// whose Chromium network-service process cannot start.
import { spawn } from 'node:child_process';
import { stopBrowser } from './stop-browser.mjs';

export async function startTestBrowser({profileRoot, pipeTransport=false, singleProcess=false, attempts=3, reuseProfileOnRetry=false, defaultTimeout=180000}) {
  const failures=[];
  for (let attempt=0; attempt<attempts; attempt++) {
    const profile=attempt && !reuseProfileOnRetry ? `${profileRoot}-retry-${attempt}` : profileRoot;
    const args=['--headless','--disable-gpu','--disable-dev-shm-usage',...(singleProcess?['--no-sandbox','--no-zygote','--single-process','--disable-background-networking','--no-proxy-server','--disable-extensions','--disable-sync','--disable-breakpad','--disable-crash-reporter','--password-store=basic','--use-mock-keychain']:[]),pipeTransport?'--remote-debugging-pipe':'--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'];
    const browser=spawn('chromium',args,{stdio:pipeTransport?['ignore','ignore','pipe','pipe','pipe']:['ignore','ignore','pipe']});
    let diagnostics='', socket;
    browser.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk.toString()).slice(-12000);});
    try {
      if (pipeTransport) {
        let buffer='';
        socket={send(message){browser.stdio[3].write(message+'\0');},close(){browser.stdio[3].end();},onmessage:null};
        browser.stdio[3].on('error',()=>{});browser.stdio[4].setEncoding('utf8');
        browser.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))!==-1){const data=buffer.slice(0,end);buffer=buffer.slice(end+1);if(data)socket.onmessage?.({data});}});
      } else {
        const endpoint=await new Promise((resolve,reject)=>{
          let output='';const timer=setTimeout(()=>reject(Error('DevTools endpoint timeout')),20000);
          browser.stderr.on('data',chunk=>{output+=chunk;const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
          browser.once('exit',(code,signal)=>{clearTimeout(timer);reject(Error(`Chromium exited (code ${code}, signal ${signal})`));});
        });
        socket=new WebSocket(endpoint);
        await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('DevTools connection timeout')),20000);socket.onopen=()=>{clearTimeout(timer);resolve();};socket.onerror=error=>{clearTimeout(timer);reject(error);};});
      }
      let sequence=0;const pending=new Map();
      socket.onmessage=event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(!request)return;pending.delete(message.id);message.error?request.reject(Error(message.error.message)):request.resolve(message.result);};
      const call=(method,params={},sessionId,timeout=defaultTimeout)=>new Promise((resolve,reject)=>{
        const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timed out`));},timeout);
        pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
        try {socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));} catch(error){pending.delete(id);clearTimeout(timer);reject(error);}
      });
      const target=(await call('Target.getTargets',{},undefined,20000)).targetInfos.find(item=>item.type==='page');
      if (!target) throw Error('Chromium reported no page target');
      return {browser,socket,call,target,profile};
    } catch(error) {
      failures.push(`Attempt ${attempt+1}: ${error.message}\n${diagnostics || '(no Chromium diagnostics)'}`);
      try {socket?.close();} catch {}
      await stopBrowser(browser);
    }
  }
  throw Error(`Chromium could not initialize after ${attempts} attempt(s).\n${failures.join('\n')}`);
}
