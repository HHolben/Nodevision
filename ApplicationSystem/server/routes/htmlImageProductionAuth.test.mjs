// Nodevision/ApplicationSystem/server/routes/htmlImageProductionAuth.test.mjs
// Exercise capability routing and revocation with the actual application and authentication service.

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
function request(base, url, { method = 'GET', cookie = '', body = null, image = false, media = '', resource = false, range = '' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(url, base), { method, headers: { 'user-agent': 'Nodevision-auth-test', ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}), ...(image || media ? { 'sec-fetch-dest': image ? 'image' : media, 'sec-fetch-mode': 'no-cors' } : {}),
      ...(resource ? {'sec-fetch-dest':'empty','sec-fetch-mode':'cors'} : {}), ...(range ? { range } : {}) } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
}

test('production login issues image capabilities before generic API guards and logout revokes them', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-image-auth-test-'));
  process.env.NODEVISION_ROOT = root;
  let server;
  try {
    const notebook = path.join(root, 'Notebook'); await fs.mkdir(notebook);
    await fs.writeFile(path.join(notebook, 'pixel.png'), Buffer.from('89504e470d0a1a0a00000000', 'hex'));
    await fs.writeFile(path.join(notebook, 'tone.wav'), Buffer.concat([Buffer.from('RIFF1234WAVE'), Buffer.alloc(128)]));
    await fs.writeFile(path.join(notebook, 'fake.wav'), '<script>this is not audio</script>');
    await fs.writeFile(path.join(notebook,'score.mid'),Buffer.from('4d546864000000060001000101e0','hex'));
    const large=await fs.open(path.join(notebook,'large.wav'),'w');
    await large.write(Buffer.from('RIFF1234WAVE'));await large.truncate(64*1024*1024);await large.close();
    await fs.writeFile(path.join(root, 'outside.wav'), Buffer.concat([Buffer.from('RIFF1234WAVE'), Buffer.alloc(128)]));
    await fs.symlink(path.join(root, 'outside.wav'),path.join(notebook,'escape.wav'));
    const { default: createApp } = await import('../../server.mjs');
    const app = await createApp({ runtimeRoot: root, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
    server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await request(base, '/api/html-image-tickets', { method: 'POST', body: { paths: ['pixel.png'] } })).status, 401);
    const login = await request(base, '/api/login', { method: 'POST', body: { username: 'admin', password: 'admin' } });
    assert.equal(login.status, 200); const cookie = login.headers['set-cookie'][0].split(';')[0];
    const issued = await request(base, '/api/html-image-tickets', { method: 'POST', cookie, body: { paths: ['pixel.png', '../outside.png'] } });
    assert.equal(issued.status, 200); const result = JSON.parse(issued.body); assert.ok(result.urls[0]); assert.equal(result.urls[1], null);
    const image = await request(base, result.urls[0], { image: true });
    assert.equal(image.status, 200); assert.equal(image.headers['content-type'], 'image/png'); assert.equal(image.headers['access-control-allow-origin'], undefined);
    const mediaIssued = await request(base, '/api/document-media-tickets', { method:'POST', cookie, body:{ resources:[{path:'tone.wav',kind:'audio'},{path:'../outside.wav',kind:'audio'},{path:'fake.wav',kind:'audio'},{path:'escape.wav',kind:'audio'}] } });
    assert.equal(mediaIssued.status,200); const media=JSON.parse(mediaIssued.body); assert.equal(media.urls[1],null);assert.equal(media.urls[3],null);
    const partial=await request(base,media.urls[0],{media:'audio',range:'bytes=4-11'});
    assert.equal(partial.status,206);assert.equal(partial.headers['content-range'],'bytes 4-11/140');assert.equal(partial.body.toString(),'1234WAVE');
    assert.equal(partial.headers['access-control-allow-origin'],undefined);
    assert.equal((await request(base,media.urls[0],{media:'video'})).status,404);
    assert.equal((await request(base,media.urls[0],{media:'audio',range:'bytes=500-'})).status,416);
    assert.equal((await request(base,media.urls[0],{media:'audio',range:'bytes=0-1,3-4'})).status,416);
    assert.equal((await request(base,media.urls[2],{media:'audio'})).status,404);
    assert.equal((await request(base,`/api/document-media-tickets/${media.group}`,{method:'DELETE',cookie})).status,204);
    assert.equal((await request(base,media.urls[0],{media:'audio'})).status,404);
    const again=JSON.parse((await request(base,'/api/document-media-tickets',{method:'POST',cookie,body:{resources:[{path:'tone.wav',kind:'audio'}]}})).body);
    const score=JSON.parse((await request(base,'/api/document-media-tickets',{method:'POST',cookie,body:{resources:[{path:'score.mid',kind:'midi'}]}})).body);
    const midi=await request(base,score.urls[0],{resource:true});assert.equal(midi.status,200);assert.equal(midi.headers['content-type'],'audio/midi');assert.equal(midi.headers['access-control-allow-origin'],undefined);
    assert.equal((await request(base,score.urls[0],{media:'audio'})).status,404);
    const largeTicket=JSON.parse((await request(base,'/api/document-media-tickets',{method:'POST',cookie,body:{resources:[{path:'large.wav',kind:'audio'}]}})).body);
    let bytes=0, closed;
    const active=await new Promise((resolve,reject)=>{
      const req=http.get(new URL(largeTicket.urls[0],base),{headers:{'user-agent':'Nodevision-auth-test','sec-fetch-dest':'audio','sec-fetch-mode':'no-cors'}},res=>{
        closed=new Promise(done=>{res.on('close',done);res.on('error',()=>{});});
        res.on('data',chunk=>{bytes+=chunk.length;});res.once('data',()=>{res.pause();resolve(res);});
      });req.on('error',reject);
    });
    assert.equal((await request(base,`/api/document-media-tickets/${largeTicket.group}`,{method:'DELETE',cookie})).status,204);
    active.resume();let timer;
    try {await Promise.race([closed,new Promise((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Revoked media stream stayed open.')),3000);})]);}
    finally {clearTimeout(timer);}
    assert.ok(bytes<64*1024*1024,'revocation interrupts an active stream');
    assert.equal((await request(base, '/api/logout', { method: 'POST', cookie })).status, 200);
    assert.equal((await request(base, result.urls[0], { image: true })).status, 404);
    assert.equal((await request(base, again.urls[0], { media:'audio' })).status,404);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
