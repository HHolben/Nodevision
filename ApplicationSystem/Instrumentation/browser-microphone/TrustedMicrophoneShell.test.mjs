import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startTrustedMicrophoneShell } from './TrustedMicrophoneShell.mjs';
import { startBrowserMicrophoneOrigin } from '../BrowserMicrophoneOrigin.mjs';
function request(value, headers={}) { return new Promise((resolve,reject)=>{const url=new URL(value),host=url.host;url.hostname='127.0.0.1';const req=http.get(url,{headers:{host,...headers}},res=>{const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));});req.on('error',reject);}); }
test('shell capabilities are one-use and isolate the workspace from its microphone frame',async()=>{
  let now=1000;const shell=await startTrustedMicrophoneShell({now:()=>now,lifetimeMs:1000});
  try {
    assert.throws(()=>shell.launch('http://attacker.invalid:3000'));
    assert.throws(()=>shell.launch('http://localhost:3000/path'));
    const launch=shell.launch('http://localhost:3000');
    const page=await request(launch,{'sec-fetch-dest':'document'});
    assert.equal(page.status,200);assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/);
    assert.match(page.body,/sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"/);
    assert.doesNotMatch(page.body,/allow-modals|allow-top-navigation/);
    assert.match(page.body,/microphone 'none'/);assert.match(page.body,/data-workspace-origin="http:\/\/localhost:3000"/);
    const reloadPath=page.body.match(/data-reload-path="(\/workspace\/[a-f0-9]{64})"/)?.[1];assert.ok(reloadPath);
    const reload=`http://localhost:${shell.port}${reloadPath}`;
    assert.equal((await request(reload,{'sec-fetch-dest':'document'})).status,200);
    assert.equal((await request(reload,{'sec-fetch-dest':'iframe'})).status,403);
    assert.equal((await request(`http://localhost:${shell.port}/workspace/${'a'.repeat(64)}`,{'sec-fetch-dest':'document'})).status,404);
    assert.equal((await request(launch,{'sec-fetch-dest':'document'})).status,404);
    const expired=shell.launch('http://localhost:3000');now+=1000;assert.equal((await request(expired)).status,404);
    assert.equal((await request(`http://localhost:${shell.port}/shell.js`)).status,200);
    assert.equal((await request(`http://localhost:${shell.port}/shell.js`,{host:'evil.example'})).status,403);
  } finally {await shell.close();}
});
test('embedded microphone serves only iframe navigations and names exactly its trusted shell ancestor',async()=>{
  const origin=await startBrowserMicrophoneOrigin({frameAncestor:'http://localhost:3001',companion:()=>({})});
  try {
    const launch=origin.launchUrl;
    assert.equal((await request(launch,{'sec-fetch-mode':'navigate','sec-fetch-dest':'document'})).status,403);
    const response=await request(launch,{'sec-fetch-mode':'navigate','sec-fetch-dest':'iframe'});assert.equal(response.status,303);
    const base=new URL(response.headers.location,launch);const page=await request(base,{'sec-fetch-mode':'navigate','sec-fetch-dest':'iframe'});
    assert.equal(page.status,200);assert.match(page.headers['content-security-policy'],/frame-ancestors http:\/\/localhost:3001/);
    assert.equal(page.headers['x-frame-options'],undefined);assert.match(page.body,/nodevision-browser-embedded/);
  } finally {await origin.close();}
});
