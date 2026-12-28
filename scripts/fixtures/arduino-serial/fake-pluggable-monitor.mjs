#!/usr/bin/env node
// Simulated Arduino pluggable monitor: it never opens the requested port.
import readline from 'node:readline';
import net from 'node:net';
let socket,heartbeat;
const reply=value=>process.stdout.write(JSON.stringify(value)+'\n');
readline.createInterface({input:process.stdin}).on('line',line=>{
  const [command,...args]=line.trim().split(/\s+/);
  if(command==='HELLO')reply({eventType:'hello',protocolVersion:1,message:'OK'});
  else if(command==='DESCRIBE')reply({eventType:'describe',message:'ok',port_description:{protocol:'serial',configuration_parameters:{baudrate:{label:'Baudrate',type:'enum',value:['9600','19200','38400','57600','115200'],selected:'9600'}}}});
  else if(command==='CONFIGURE')reply({eventType:'configure',message:'ok'});
  else if(command==='OPEN'){
    if(args[1]!=='/dev/nv-simulated')return reply({eventType:'open',error:true,message:'Only the simulated port is supported.'});
    const [host,port]=args[0].split(':');socket=net.connect(Number(port),host,()=>{reply({eventType:'open',message:'ok'});socket.write('Nodevision ');setTimeout(()=>socket?.write('heartbeat\r\n'),300);setTimeout(()=>socket?.write(Array.from({length:70},(_,i)=>`simulated line ${i}\n`).join('')),1000);heartbeat=setInterval(()=>socket?.write('Nodevision heartbeat\r\n'),500);});
    socket.on('data',chunk=>socket.write(Buffer.concat([Buffer.from('received:'),chunk])));socket.on('error',()=>process.exit(1));
  }else if(command==='CLOSE'){clearInterval(heartbeat);socket?.destroy();reply({eventType:'close',message:'ok'});}
  else if(command==='QUIT'){clearInterval(heartbeat);socket?.destroy();reply({eventType:'quit',message:'OK'});process.exit(0);}
  else reply({eventType:'command_error',error:true,message:'Unknown command'});
});
