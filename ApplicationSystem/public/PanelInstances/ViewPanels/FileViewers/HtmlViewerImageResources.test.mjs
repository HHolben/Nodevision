// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerImageResources.test.mjs
// Verify inert source rewriting for the opaque viewer without changing authored content.

import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareHtmlViewerImages } from './HtmlViewerImageResources.mjs';
import { scoreRuntimeDigest } from '../../../ToolbarJSONfiles/publishedMidiIntegrity.mjs';

test('only conservatively passive HTML receives an inspectable preview', async () => {
  for (const [source, passive] of [
    ['<p><a href="next.html">Next</a></p>', true],
    ['<script type="application/json">{"worldMode":"3d"}</script>', true],
    ['<script>{"worldMode":"3d"}</script>', true],
    ['<script type="application/json" src="/evil.js">{}</script>', false],
    ['<script type="application/json" onload="evil()">{}</script>', false],
    ['<script type="module">window.evil = true</script>', false],
    ['<script>{"worldMode":"3d"};evil()</script>', false],
    ['<script>void 0</script>', false],
    ['<p onclick="void 0">Click</p>', false],
    ['<style>p { background: url(/private) }</style>', false],
    ['<link rel="stylesheet" href="style.css">', false],
    ['<iframe srcdoc="hello"></iframe>', false],
    ['<svg><a href="next.html">Next</a></svg>', false],
  ]) {
    const prepared = await prepareHtmlViewerImages(source, 'page.html', {
      request: async () => { throw Error('unexpected resource request'); }, origin: 'http://nodevision.test',
    });
    assert.equal(prepared.passive, passive, source);
    assert.equal(prepared.html.includes('nodevision-viewer-link-request'), !passive, source);
    prepared.dispose();
  }
});

test('viewer rewrites local image candidates while retaining scripts, data and document base', async () => {
  const calls = [];
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ group: 'group', urls: ['/api/html-image-content/a', '/api/html-image-content/b'] }) };
  };
  const source = '<!doctype html><html><head><base href="../assets/"></head><body><script>const text = "<img src=evil>";</script>' +
    '<picture><source srcset="small.png 1x, é.png 2x"><img src="small.png#part" crossorigin="anonymous" alt="keep"></picture><img src="data:image/png;base64,AAAA"></body></html>';
  const prepared = await prepareHtmlViewerImages(source, 'notes/deep/page.html', { request, origin: 'http://nodevision.test' });
  assert.deepEqual(JSON.parse(calls[0].options.body).paths, ['notes/assets/small.png', 'notes/assets/é.png']);
  assert.match(prepared.html, /<base href="http:\/\/nodevision\.test\/Notebook\/notes\/assets\/">/);
  assert.match(prepared.html, /src="http:\/\/nodevision\.test\/api\/html-image-content\/a#part"/);
  assert.match(prepared.html, /srcset="http:\/\/nodevision\.test\/api\/html-image-content\/a 1x, http:\/\/nodevision\.test\/api\/html-image-content\/b 2x"/);
  assert.ok(prepared.html.includes('<script>const text = "<img src=evil>";</script>'));
  assert.ok(prepared.html.includes('src="data:image/png;base64,AAAA"'));
  assert.ok(!prepared.html.includes('crossorigin='));
  assert.ok(source.includes('src="small.png#part"'));
  prepared.dispose();
  assert.ok(calls.some(call => call.url === '/api/html-image-tickets/group' && call.options.method === 'DELETE'));
});

test('an external authored base cannot redirect a capability to an external host', async () => {
  const request = async () => ({ ok: true, json: async () => ({ group: 'g', urls: ['/api/html-image-content/secret'] }) });
  const source = '<head><base href="https://outside.example/"></head><img src="/Notebook/private.png">';
  const prepared = await prepareHtmlViewerImages(source, 'page.html', { request, origin: 'https://nodevision.test' });
  assert.ok(prepared.html.includes('src="https://nodevision.test/api/html-image-content/secret"'));
  assert.ok(!prepared.html.includes('https://outside.example/api/html-image-content/secret'));
  prepared.dispose();
});

test('viewer fails closed for rejected image references without changing authored source', async () => {
  const source = '<img src="http://127.0.0.1/private" srcset="/api/private 1x, data:image/png;base64,AAAA 2x">';
  const prepared = await prepareHtmlViewerImages(source, 'page.html', { request: async () => { throw Error('unexpected request'); }, origin: 'http://nodevision.test' });
  assert.match(prepared.html, /src="data:,"/);
  assert.match(prepared.html, /srcset="data:, 1x, data:image\/png;base64,AAAA 2x"/);
  assert.ok(prepared.imageRewritten);
  assert.ok(source.includes('http://127.0.0.1/private'));
  prepared.dispose();
});

test('viewer prepares document-relative audio and video without changing authored media references', async () => {
  const calls=[];
  const request=async (url,options={})=>{calls.push({url,options});return {ok:true,json:async()=>({group:'media',urls:['/api/document-media-content/a','/api/document-media-content/b']})};};
  const source='<audio controls crossorigin="anonymous" src="../tone.wav?x=1"></audio><video><source src="clip.mp4" type="video/mp4"></video>';
  const prepared=await prepareHtmlViewerImages(source,'notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.deepEqual(JSON.parse(calls[0].options.body).resources,[{path:'notes/tone.wav',kind:'audio'},{path:'notes/deep/clip.mp4',kind:'video'}]);
  assert.match(prepared.html,/src="http:\/\/nodevision.test\/api\/document-media-content\/a\?x=1"/);
  assert.match(prepared.html,/src="http:\/\/nodevision.test\/api\/document-media-content\/b"/);
  assert.ok(!prepared.html.includes('crossorigin'));assert.ok(prepared.imageRewritten);assert.ok(source.includes('../tone.wav?x=1'));
  prepared.dispose();assert.ok(calls.some(call=>call.url==='/api/document-media-tickets/media'&&call.options.method==='DELETE'));
});

test('viewer hosts score layouts only for an exact verified current publication runtime', async () => {
  const runtime='trusted application runtime', digest=await scoreRuntimeDigest(runtime);
  const source=`<!doctype html><div data-nv-midi-score="score.mid"></div><script>/* nodevision-published-midi */ import("../../NodevisionDependencies/score-${digest}.mjs");</script>`;
  let installed=runtime;
  const request=async url=>({ok:true,arrayBuffer:async()=>new TextEncoder().encode(url==='/api/published-midi-runtime'?runtime:installed).buffer});
  const prepared=await prepareHtmlViewerImages(source,'notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.equal(prepared.scores.length,1);assert.equal(prepared.scores[0].reference,'score.mid');
  assert.match(prepared.html,/data-nv-view-score=/);assert.ok(!prepared.html.includes('nodevision-score-layout'));assert.ok(prepared.imageRewritten);assert.equal(prepared.passive,true);
  assert.ok(source.includes('data-nv-midi-score="score.mid"'));prepared.dispose();
  const authored=await prepareHtmlViewerImages(source+'<script>window.attack=true</script>','notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.equal(authored.passive,false);assert.equal(authored.scores.length,1);authored.dispose();
  const forged=await prepareHtmlViewerImages(source.replace(');</script>',');window.attack=true</script>'),'notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.equal(forged.passive,false);assert.equal(forged.scores.length,0);forged.dispose();
  installed='modified runtime';
  const rejected=await prepareHtmlViewerImages(source,'notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.equal(rejected.scores.length,0);assert.equal(rejected.passive,false);assert.ok(!rejected.html.includes('nodevision-score-layout'));rejected.dispose();
  installed=runtime;
  const wrongHeader=async url=>({ok:true,headers:{get:()=>url==='/api/published-midi-runtime'?'0'.repeat(64):null},arrayBuffer:async()=>new TextEncoder().encode(runtime).buffer});
  const mismatched=await prepareHtmlViewerImages(source,'notes/deep/page.html',{request:wrongHeader,origin:'http://nodevision.test'});
  assert.equal(mismatched.scores.length,0);assert.equal(mismatched.passive,false);mismatched.dispose();
  const outside=source.replace('score.mid','../../../private.mid');
  const unsafe=await prepareHtmlViewerImages(outside,'notes/deep/page.html',{request,origin:'http://nodevision.test'});
  assert.equal(unsafe.scores.length,0);unsafe.dispose();
});
