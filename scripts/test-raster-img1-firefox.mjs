// Nodevision/scripts/test-raster-img1-firefox.mjs
// Runs the disposable production raster acceptance through Firefox WebDriver when Chromium is unavailable.
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),temp=await fs.mkdtemp('/tmp/nv-raster-firefox-');
process.env.NODEVISION_ROOT=temp;let server,driver,session;
try {
  await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
  await fs.mkdir(path.join(temp,'browser'),{recursive:true});
  for(const name of ['fixture.png','fixture.jpg']){const r=spawnSync('convert',['-size','80x60','xc:#ee2211','-fill','#1122ee','-draw','rectangle 8,8 11,11',path.join(temp,'Notebook',name)],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);}
  const {default:createApp}=await import('../ApplicationSystem/server.mjs');
  const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
  server=http.createServer(app);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const reservation=net.createServer();await new Promise((resolve,reject)=>{reservation.once('error',reject);reservation.listen(0,'127.0.0.1',resolve);});
  const reservedPort=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  driver=spawn('geckodriver',['--host','127.0.0.1','--port',String(reservedPort)],{detached:true,stdio:['ignore','pipe','pipe']});
  const port=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('WebDriver startup timeout')),20000);driver.stdout.on('data',data=>{output+=data;const match=output.match(/Listening on 127\.0\.0\.1:(\d+)/);if(match){clearTimeout(timer);resolve(Number(match[1]));}});driver.on('error',reject);driver.on('exit',()=>reject(Error('WebDriver exited')));});
  const call=async(method,url,body)=>{const response=await fetch(`http://127.0.0.1:${port}${url}`,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();if(!response.ok)throw Error(JSON.stringify(result.value));return result.value;};
  const created=await call('POST','/session',{capabilities:{alwaysMatch:{browserName:'firefox','moz:firefoxOptions':{args:['-headless','-width','1200','-height','900','-profile',path.join(temp,'browser')]}}}});
  session=created.sessionId;await call('POST',`/session/${session}/timeouts`,{script:120000,pageLoad:60000});
  await call('POST',`/session/${session}/url`,{url:`http://127.0.0.1:${server.address().port}/`});
  const expression=await fs.readFile(new URL('./raster-img1-browser.mjs',import.meta.url),'utf8');
  const result=await call('POST',`/session/${session}/execute/async`,{script:`const done=arguments[arguments.length-1]; Promise.resolve(${expression}).then(value=>done({ok:true,value}),error=>done({ok:false,error:String(error&&error.message)+'\\n'+String(error&&error.stack||error)}));`,args:[]});
  if(!result.ok)throw Error(result.error);console.log('NV_RASTER_IMG1_FIREFOX '+JSON.stringify(result.value));
  const screenshot=await call('GET',`/session/${session}/screenshot`);await fs.writeFile('/tmp/nodevision-raster-img1-firefox.png',Buffer.from(screenshot,'base64'));
  await call('DELETE',`/session/${session}`);session=null;
} finally {
  if(driver?.pid){try{process.kill(-driver.pid,'SIGKILL');}catch{}}
  server?.closeAllConnections();if(server?.listening)await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
