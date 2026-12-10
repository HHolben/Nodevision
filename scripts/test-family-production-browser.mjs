// Nodevision/scripts/test-family-production-browser.mjs
// Run authenticated family-editor transactions through the production persistence worker.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const thingDescription = process.argv[2] === '--thing-description';
const jsonEditor = process.argv[2] === '--json-editor';
const mtlEditor = process.argv[2] === '--mtl-editor';
const universalEditor = process.argv[2] === '--universal-editor';
const epubEditor = process.argv[2] === '--epub-editor';
const phpEditor = process.argv[2] === '--php-editor';
const imageCrop = process.argv[2] === '--image-crop';
const pdfEditor = process.argv[2] === '--pdf-editor';
const scadEditor = process.argv[2] === '--scad-editor';
const sessionEditor = process.argv[2] === '--session-editor';
if (process.argv.length > 3 || (process.argv[2] && !thingDescription && !jsonEditor && !mtlEditor && !universalEditor && !epubEditor && !phpEditor && !imageCrop && !pdfEditor && !scadEditor && !sessionEditor)) throw Error('Usage: node scripts/test-family-production-browser.mjs [--thing-description|--json-editor|--mtl-editor|--universal-editor|--epub-editor|--php-editor|--image-crop|--pdf-editor|--scad-editor|--session-editor]');
const temp = await fs.mkdtemp(path.join((await import('node:os')).tmpdir(), 'nv-r1-gox-app-')); process.env.NODEVISION_ROOT = temp;
let server, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'));
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.txt'), 'original text');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.xml'), '<root>original</root>');
  await fs.writeFile(path.join(temp, 'Notebook', 'same.txt'), 'shared original');
  await fs.writeFile(path.join(temp, 'Notebook', 'same.xml'), '<root>original</root>');
  await fs.writeFile(path.join(temp, 'Notebook', 'bom.txt'), Buffer.from([0xef,0xbb,0xbf,65,13,10,66]));
  await fs.writeFile(path.join(temp, 'Notebook', 'invalid.txt'), Buffer.from([0xff,65]));
  await fs.writeFile(path.join(temp, 'Notebook', 'mixed.txt'), Buffer.from([65,13,10,66,10,67]));
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'replacement.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-document.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'pending-owner.pgn'), 'original words');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.geojson'), '{"type":"FeatureCollection","features":[]}');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'save.bin'), Buffer.from([1,2,3]), { mode:0o640 });
  await fs.writeFile(path.join(temp, 'Notebook', 'document.odt'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'geo.kmz'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'media.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'video.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'equation.bin'), 'x+y');
  await fs.writeFile(path.join(temp, 'Notebook', 'usd-text.bin'), '#usda 1.0\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'usd-binary.bin'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'gerber.bin'), 'G04 original*\nM02*\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'sound.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'sound-record.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'thing.td.json'), '{"title":"initial"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-thing.td.json'), '{"title":"shared"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'malformed.td.json'), '{broken');
  if (epubEditor) {
  await fs.writeFile(path.join(temp, 'Notebook', 'book.epub'), Buffer.from('UEsDBBQAAAAAANezhl1vYassFAAAABQAAAAIAAAAbWltZXR5cGVhcHBsaWNhdGlvbi9lcHViK3ppcFBLAwQUAAAAAADXs4Zd2DW9Zd0AAADdAAAAFgAAAE1FVEEtSU5GL2NvbnRhaW5lci54bWw8P3htbCB2ZXJzaW9uPSIxLjAiPz48Y29udGFpbmVyIHhtbG5zPSJ1cm46b2FzaXM6bmFtZXM6dGM6b3BlbmRvY3VtZW50OnhtbG5zOmNvbnRhaW5lciIgdmVyc2lvbj0iMS4wIj48cm9vdGZpbGVzPjxyb290ZmlsZSBmdWxsLXBhdGg9Ik9FQlBTL2NvbnRlbnQub3BmIiBtZWRpYS10eXBlPSJhcHBsaWNhdGlvbi9vZWJwcy1wYWNrYWdlK3htbCIvPjwvcm9vdGZpbGVzPjwvY29udGFpbmVyPlBLAwQUAAAAAADXs4Zd1mZUdkwDAABMAwAAEQAAAE9FQlBTL2NvbnRlbnQub3BmPD94bWwgdmVyc2lvbj0iMS4wIj8+PHBhY2thZ2UgeG1sbnM9Imh0dHA6Ly93d3cuaWRwZi5vcmcvMjAwNy9vcGYiIHZlcnNpb249IjMuMCIgdW5pcXVlLWlkZW50aWZpZXI9ImJvb2tpZCI+PG1ldGFkYXRhIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyI+PGRjOmlkZW50aWZpZXIgaWQ9ImJvb2tpZCI+dXJuOm5vZGV2aXNpb246dGVzdDwvZGM6aWRlbnRpZmllcj48ZGM6dGl0bGU+QXJjaGl2ZSBpbnRlZ3JpdHk8L2RjOnRpdGxlPjxkYzpsYW5ndWFnZT5lbjwvZGM6bGFuZ3VhZ2U+PG1ldGEgcHJvcGVydHk9ImRjdGVybXM6bW9kaWZpZWQiPjIwMjYtMDEtMDFUMDA6MDA6MDBaPC9tZXRhPjwvbWV0YWRhdGE+PG1hbmlmZXN0PjxpdGVtIGlkPSJuYXYiIGhyZWY9Im5hdi54aHRtbCIgbWVkaWEtdHlwZT0iYXBwbGljYXRpb24veGh0bWwreG1sIiBwcm9wZXJ0aWVzPSJuYXYiLz48aXRlbSBpZD0ib25lIiBocmVmPSJvbmUueGh0bWwiIG1lZGlhLXR5cGU9ImFwcGxpY2F0aW9uL3hodG1sK3htbCIvPjxpdGVtIGlkPSJ0d28iIGhyZWY9InR3by54aHRtbCIgbWVkaWEtdHlwZT0iYXBwbGljYXRpb24veGh0bWwreG1sIi8+PGl0ZW0gaWQ9ImNzcyIgaHJlZj0ic3R5bGUuY3NzIiBtZWRpYS10eXBlPSJ0ZXh0L2NzcyIvPjxpdGVtIGlkPSJpbWFnZSIgaHJlZj0iaW1hZ2UucG5nIiBtZWRpYS10eXBlPSJpbWFnZS9wbmciLz48aXRlbSBpZD0iZm9udCIgaHJlZj0iZm9udC53b2ZmIiBtZWRpYS10eXBlPSJmb250L3dvZmYiLz48L21hbmlmZXN0PjxzcGluZT48aXRlbXJlZiBpZHJlZj0ib25lIi8+PGl0ZW1yZWYgaWRyZWY9InR3byIvPjwvc3BpbmU+PC9wYWNrYWdlPlBLAwQUAAAAAADXs4ZdUnB9MMEAAADBAAAADwAAAE9FQlBTL25hdi54aHRtbDxodG1sIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hodG1sIj48aGVhZD48dGl0bGU+TmF2aWdhdGlvbjwvdGl0bGU+PC9oZWFkPjxib2R5PjxuYXY+PG9sPjxsaT48YSBocmVmPSJvbmUueGh0bWwiPk9uZTwvYT48L2xpPjxsaT48YSBocmVmPSJ0d28ueGh0bWwiPlR3bzwvYT48L2xpPjwvb2w+PC9uYXY+PC9ib2R5PjwvaHRtbD5QSwMEFAAAAAAA17OGXa5/j22ZAAAAmQAAAA8AAABPRUJQUy9vbmUueGh0bWw8aHRtbCB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMTk5OS94aHRtbCI+PGhlYWQ+PHRpdGxlPk9uZTwvdGl0bGU+PGxpbmsgcmVsPSJzdHlsZXNoZWV0IiBocmVmPSJzdHlsZS5jc3MiLz48L2hlYWQ+PGJvZHk+PHA+Q2hhcHRlciBvbmU8L3A+PC9ib2R5PjwvaHRtbD5QSwMEFAAAAAAA17OGXaHzI9pwAAAAcAAAAA8AAABPRUJQUy90d28ueGh0bWw8aHRtbCB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMTk5OS94aHRtbCI+PGhlYWQ+PHRpdGxlPlR3bzwvdGl0bGU+PC9oZWFkPjxib2R5PjxwPkNoYXB0ZXIgdHdvPC9wPjwvYm9keT48L2h0bWw+UEsDBBQAAAAAANezhl21FJJRGAAAABgAAAAPAAAAT0VCUFMvc3R5bGUuY3NzYm9keSB7IGNvbG9yOiAjMTIzNDU2OyB9UEsDBBQAAAAAANezhl0vZp0vRgAAAEYAAAAPAAAAT0VCUFMvaW1hZ2UucG5niVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQI12P4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJgglBLAwQUAAAAAADXs4ZdyTmg9RUAAAAVAAAADwAAAE9FQlBTL2ZvbnQud29mZndPRkZ0ZXN0LWZvbnQtZml4dHVyZVBLAQIUAxQAAAAAANezhl1vYassFAAAABQAAAAIAAAAAAAAAAAAAACAAQAAAABtaW1ldHlwZVBLAQIUAxQAAAAAANezhl3YNb1l3QAAAN0AAAAWAAAAAAAAAAAAAACAAToAAABNRVRBLUlORi9jb250YWluZXIueG1sUEsBAhQDFAAAAAAA17OGXdZmVHZMAwAATAMAABEAAAAAAAAAAAAAAIABSwEAAE9FQlBTL2NvbnRlbnQub3BmUEsBAhQDFAAAAAAA17OGXVJwfTDBAAAAwQAAAA8AAAAAAAAAAAAAAIABxgQAAE9FQlBTL25hdi54aHRtbFBLAQIUAxQAAAAAANezhl2uf49tmQAAAJkAAAAPAAAAAAAAAAAAAACAAbQFAABPRUJQUy9vbmUueGh0bWxQSwECFAMUAAAAAADXs4ZdofMj2nAAAABwAAAADwAAAAAAAAAAAAAAgAF6BgAAT0VCUFMvdHdvLnhodG1sUEsBAhQDFAAAAAAA17OGXbUUklEYAAAAGAAAAA8AAAAAAAAAAAAAAIABFwcAAE9FQlBTL3N0eWxlLmNzc1BLAQIUAxQAAAAAANezhl0vZp0vRgAAAEYAAAAPAAAAAAAAAAAAAACAAVwHAABPRUJQUy9pbWFnZS5wbmdQSwECFAMUAAAAAADXs4ZdyTmg9RUAAAAVAAAADwAAAAAAAAAAAAAAgAHPBwAAT0VCUFMvZm9udC53b2ZmUEsFBgAAAAAJAAkAJwIAABEIAAAAAA==', 'base64'));
  if (epubEditor) execFileSync('python3', ['scripts/r1/epub-archive-fixture.py', 'prepare', path.join(temp, 'Notebook', 'book.epub'), 'ApplicationSystem/public/fonts/cozette/CozetteVector.otf'], { cwd:repo });
  await fs.copyFile(path.join(temp, 'Notebook', 'book.epub'), path.join(temp, 'Notebook', 'same-book.epub'));
  await fs.copyFile(path.join(temp, 'Notebook', 'book.epub'), path.join(temp, 'original.epub'));
  }
  await fs.writeFile(path.join(temp, 'Notebook', 'universal.txt'), 'original');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-universal.txt'), 'shared');
  await fs.writeFile(path.join(temp, 'Notebook', 'universal.bin'), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(temp, 'Notebook', 'same-universal.bin'), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(temp, 'Notebook', 'material.mtl'), 'newmtl original\nKd 0.1 0.2 0.3\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-material.mtl'), 'newmtl shared\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'graph.json'), '{"name":"original"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-graph.json'), '{"name":"shared"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'malformed.json'), '{broken');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.php'), '<?php echo "original"; ?>\n', { mode:0o640 });
  await fs.writeFile(path.join(temp, 'Notebook', 'same.php'), '<?php echo "shared"; ?>\n');
  if (scadEditor) {
    await fs.writeFile(path.join(temp, 'Notebook', 'probe.scad'), 'cube([1,2,3]);\n', { mode:0o640 });
    await fs.writeFile(path.join(temp, 'Notebook', 'same.scad'), 'sphere(r=2);\n');
    await fs.writeFile(path.join(temp, 'Notebook', 'invalid.scad'), Buffer.concat([Buffer.from('cube(1); // '), Buffer.from([0xff]), Buffer.from('\n')]));
  }
  if (sessionEditor) {
    await fs.mkdir(path.join(temp, 'UserData', 'Sessions'), {recursive:true});
    await fs.writeFile(path.join(temp, 'UserData', 'Sessions', 'Invalid.NodevisionSession'), Buffer.from([0xff, 0x41]));
  }
  if (epubEditor) await fs.writeFile(path.join(temp, 'Notebook', 'ordinary.html'), '<!doctype html><html><head><title>Ordinary</title></head><body><p>Ordinary original</p></body></html>');
  if (imageCrop) {
    await fs.writeFile(path.join(temp, 'Notebook', 'crop.html'), '<!doctype html><html><head><title>Crop</title></head><body><p>Image:</p><img src="linked.png"><img src="photo.jpg"><img src="animation.gif"></body></html>');
    await fs.writeFile(path.join(temp, 'Notebook', 'crop-other.html'), '<!doctype html><html><head><title>Other</title></head><body><p>Other owner</p></body></html>');
  }
  if (pdfEditor) {
    for (const file of ['probe.pdf','same.pdf','new.pdf','bad.pdf','race.pdf','unsupported.pdf','read-error.pdf']) await fs.copyFile(path.join(repo,'docs/artifacts/midi-m1e2-letter.pdf'),path.join(temp,'Notebook',file));
    for (const file of ['probe.pdf','same.pdf']) await fs.writeFile(path.join(temp,'Notebook',file+'.annotations.svg'),Buffer.from('\ufeff<?xml version="1.0" encoding="UTF-8"?>\r\n<svg xmlns="http://www.w3.org/2000/svg" data-nodevision-pdf-annotations="1" data-source-pdf="'+file+'"><g data-page="1" data-width="321" data-height="654"><rect x="1" y="1" width="10" height="10"/></g></svg>'));
    await fs.writeFile(path.join(temp,'Notebook','pdf-neighbor.html'),'<!doctype html><html><head><title>Neighbor</title></head><body><p>Neighbor</p></body></html>');
    await fs.writeFile(path.join(temp,'Notebook','pdf-neighbor.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect x="0" y="0" width="40" height="40"/></svg>');
    await fs.chmod(path.join(temp,'Notebook','probe.pdf.annotations.svg'),0o640);
    await fs.writeFile(path.join(temp,'Notebook','bad.pdf.annotations.svg'),'<svg><broken');
    await fs.writeFile(path.join(temp,'Notebook','unsupported.pdf.annotations.svg'),'<svg xmlns="http://www.w3.org/2000/svg" data-nodevision-pdf-annotations="1" data-source-pdf="unsupported.pdf"><metadata>preserve me</metadata></svg>');
  }
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot:temp, applicationSystemRoot:path.join(repo,'ApplicationSystem'), nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'], { stdio:['ignore','ignore','pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output=''; const timer=setTimeout(() => reject(Error('Chromium endpoint timeout')),20000); browser.stderr.on('data',data => { output += data; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);} }); browser.on('exit',()=>reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve,reject) => { ws.onopen=resolve; ws.onerror=reject; });
  let seq=0; const pending=new Map(); ws.onmessage=event => { const message=JSON.parse(event.data), request=pending.get(message.id); if(!request){ if(message.method==='Runtime.consoleAPICalled' && message.params.args[0]?.value==='R1_FAMILY_CHECK') console.log('R1_FAMILY_CHECK '+message.params.args[1]?.value); if(message.method==='Page.javascriptDialogOpening') console.error('Unexpected browser dialog: '+message.params.message); return; } pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call=(method,params={},sessionId) => new Promise((resolve,reject) => { const id=++seq, timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timeout`));},210000); pending.set(id,{ resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);} }); ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})); });
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page'); const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Runtime.enable',{},sessionId); await call('Page.enable',{},sessionId);
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  for(let i=0;i<200;i++){const result=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(result.result?.value)break;await new Promise(resolve=>setTimeout(resolve,50));}
  const expression=await fs.readFile(new URL(thingDescription ? './td-persistence-browser.mjs' : jsonEditor ? './json-persistence-browser.mjs' : mtlEditor ? './mtl-persistence-browser.mjs' : universalEditor ? './universal-persistence-browser.mjs' : epubEditor ? './epub-persistence-browser.mjs' : phpEditor ? './php-persistence-browser.mjs' : imageCrop ? './linked-image-crop-browser.mjs' : pdfEditor ? './pdf-persistence-browser.mjs' : scadEditor ? './scad-persistence-browser.mjs' : sessionEditor ? './session-persistence-browser.mjs' : './family-persistence-browser.mjs',import.meta.url),'utf8');
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},sessionId);
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (!thingDescription && !jsonEditor && !mtlEditor && !universalEditor && !epubEditor && !phpEditor && !imageCrop && !pdfEditor && !scadEditor && !sessionEditor) {
    assert.ok((await fs.readFile(path.join(temp, 'Notebook', 'probe.xml'), 'utf8')).includes('external'));
    assert.equal((await fs.stat(path.join(temp, 'Notebook', 'save.bin'))).mode & 0o777, 0o640);
  }
  if (phpEditor) assert.equal((await fs.stat(path.join(temp, 'Notebook', 'probe.php'))).mode & 0o777, 0o640);
  if (pdfEditor) {
    assert.equal((await fs.stat(path.join(temp,'Notebook','probe.pdf.annotations.svg'))).mode & 0o777,0o640);
    assert.deepEqual(await fs.readFile(path.join(temp,'Notebook','probe.pdf')),await fs.readFile(path.join(repo,'docs/artifacts/midi-m1e2-letter.pdf')));
    const report=execFileSync('python3',['scripts/r1/pdf-annotation-fixture.py',path.join(temp,'Notebook','probe.pdf.annotations.svg')],{cwd:repo,encoding:'utf8'});console.log(report.trim());
  }
  if (epubEditor) {
    const report = execFileSync('python3', ['scripts/r1/epub-archive-fixture.py', 'inspect', path.join(temp, 'original.epub')], { cwd:repo, input:JSON.stringify(result.result.value.archives), encoding:'utf8' });
    console.log(report.trim()); delete result.result.value.archives;
  }
  if (scadEditor) assert.equal((await fs.stat(path.join(temp, 'Notebook', 'probe.scad'))).mode & 0o777, 0o640);
  console.log((thingDescription ? 'R1_TD_PRODUCTION ' : jsonEditor ? 'R1_JSON_PRODUCTION ' : mtlEditor ? 'R1_MTL_PRODUCTION ' : universalEditor ? 'R1_UNIVERSAL_PRODUCTION ' : epubEditor ? 'R1_EPUB_PRODUCTION ' : phpEditor ? 'R1_PHP_PRODUCTION ' : imageCrop ? 'R1_IMAGE_CROP_PRODUCTION ' : pdfEditor ? 'R1_PDF_PRODUCTION ' : scadEditor ? 'R1_SCAD_PRODUCTION ' : sessionEditor ? 'R1_SESSION_PRODUCTION ' : 'R1_FAMILY_PRODUCTION ')+JSON.stringify(result.result.value));
} finally {
  ws?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
