// W1 workflows and compatibility checks in an isolated temporary Notebook.
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {registerWorldRoutes} from '../ApplicationSystem/server/routes/worldRoutes.mjs';
import createFileSaveRouter from '../ApplicationSystem/routes/api/fileSaveRoutes.js';
import {worldLoadingFixture} from './world-loading-fixture.mjs';
import {registerNotebookRoutes} from '../ApplicationSystem/server/routes/notebookRoutes.mjs';
import createSearchRouter from '../ApplicationSystem/routes/api/search.js';
const root=path.resolve(import.meta.dirname,'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'nv-w1h-'));
const notebookDir=path.join(temp,'Notebook'),userSettingsDir=path.join(temp,'UserSettings'),resultPath=path.join(temp,'browser-result.txt');
await fs.mkdir(notebookDir);await fs.mkdir(userSettingsDir);
// Expand the parser fixture's crop from its small pixel rectangle to the full cached raster.
const html=worldLoadingFixture(),raw=html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1],definition=JSON.parse(raw);
definition.metadata.playerRules={allowToolUse:true};
definition.objects[1].representation='voxel';
definition.objects[1].geographic.effectiveRaster=[[[[0,0],[223,0],[223,289],[0,289],[0,0]]]];
await fs.writeFile(path.join(notebookDir,'world.html'),html.replace(raw,JSON.stringify(definition,null,2)));
const app=express();app.use(express.json({limit:'32mb'}));
const ctx={notebookDir,userSettingsDir,serverSettingsDir:path.join(temp,'ServerSettings')};
registerWorldRoutes(app,ctx);registerNotebookRoutes(app,ctx);app.use('/api',createSearchRouter(ctx));
// Existing upload adapter is CWD-relative; isolate it inside the temporary Notebook.
process.chdir(temp);app.use('/api/file',(await import('../ApplicationSystem/routes/api/fileUploadRoutes.js')).default);app.use('/api',createFileSaveRouter(ctx));
const modes={allqueues:'w1h1-allqueues',tiles:'w1h1-tiles',workflow:'w1h1-browser',matrix:'w1h1-matrix',settling:'w1h1-settling',repro:'w1h1-repro',browser:'w1h-browser',core:'w1h-core',scenario:'w1h-scenario',stress:'w1h-stress',c31:'c31-browser',c3:'c3-browser',performance:'w1h-performance',c2:'c2-browser',c1:'c1-browser',m14:'m14-browser',archery:'archery-browser',target:'archery-target-browser',teleporter:'raycasting-teleporter-browser'},mode=process.argv[2]||'browser';if(!modes[mode])throw Error('Unknown test mode');
const captureNames=['voxel','polygonal','target','target-properties','hare'].map(n=>'archery-'+n+'.png'),captures=new Map();for(const name of captureNames){try{captures.set(name,await fs.readFile(path.join(root,'docs/ArcheryVisuals',name)));}catch{captures.set(name,null);}}
const preserved=(JSON.parse(await fs.readFile(path.join(root,'docs/CreatureDesignerC31Validation.json'),'utf8'))).preserved;for(const [file,hash] of Object.entries(preserved)){assert.equal(crypto.createHash('sha256').update(await fs.readFile(path.join(root,file))).digest('hex'),hash,'Preserved original '+file);}
const baselineRoot=process.env.W1H_BASELINE_ROOT;const runtimeSourceHashes={};for(const file of [...['Definition','Composition','Bridge','Coordinates','Panel','EcologyEditor','Population','Water','Suitability','Tiles','Contours'].map(n=>'MetaWorld/WorldMap/'+n+'.mjs'),'MetaWorld/ProceduralVoxelWorld/SourceValidity.mjs','MetaWorld/ProceduralVoxelWorld/ProceduralVoxelWorldRuntime.mjs','MetaWorld/ProceduralVoxelWorld/VoxelTerrainGenerator.mjs','MetaWorld/Creatures/Capabilities/Resolver.mjs','MetaWorld/Creatures/Skills/Skills.mjs','MetaWorld/Creatures/Skills/RemoteTarget.mjs','MetaWorld/Creatures/Behaviors/Schema.mjs','MetaWorld/Creatures/Behaviors/Interpreter.mjs','MetaWorld/Creatures/Behaviors/Adapter.mjs','MetaWorld/Creatures/Behaviors/Library.mjs','MetaWorld/Mobs/Runtime.mjs','MetaWorld/Mobs/Ground.mjs','MetaWorld/Mobs/Perception.mjs']){const p='ApplicationSystem/public/'+file;runtimeSourceHashes[p]=crypto.createHash('sha256').update(await fs.readFile(baselineRoot&&await fs.stat(path.join(baselineRoot,p)).then(()=>true,()=>false)?path.join(baselineRoot,p):path.join(root,p))).digest('hex');}
app.post('/test/metrics',async(req,res)=>{req.body.variant=baselineRoot?'W1 baseline':'W1-H';req.body.runtimeSourceHashes=runtimeSourceHashes;req.body.preserved=preserved;await fs.writeFile(path.join(root,mode==='performance'?('docs/WorldMapW1H'+(baselineRoot?'Before':'After')+'Performance-'+(process.env.W1H_TRIAL||'0')+'.json'):mode==='browser'?'docs/WorldMapW1HBrowser.json':'docs/WorldMapW1H'+(baselineRoot?'Before':'After')+'-'+mode+'-'+(process.env.W1H_TRIAL||'0')+'.json'),JSON.stringify(req.body,null,2));res.json({ok:true});});
app.get('/',(req,res)=>res.type('html').send(`<div id="global-toolbar"></div><div id="sub-toolbar"></div><div id="editor"></div><pre id="result">RUNNING</pre><script>window.W1H1_CASE_FILTER=${JSON.stringify(process.env.W1H1_CASE_FILTER||null)};window.W1H1_TILE_TRACE=${process.env.W1H1_TILE_TRACE==='1'};window.addEventListener("error",e=>{document.getElementById("result").textContent="FAIL: "+(e.error?.stack||e.message||"Module load failed");},true);window.addEventListener("unhandledrejection",e=>{document.getElementById("result").textContent="FAIL: "+e.reason;});</script><script type="module" src="/scripts/${modes[mode]}.mjs"></script>`));
if(process.env.W1H_DIAGNOSTICS==='1')app.get('/MetaWorld/TerrainRepresentation/ChunkRepresentation.mjs',async(req,res)=>{
 let source=await fs.readFile(path.join(root,'ApplicationSystem/public/MetaWorld/TerrainRepresentation/ChunkRepresentation.mjs'),'utf8');
 source=source.replace('for(const old of manager.loaded.values()){',`for(const old of manager.loaded.values()){console.log('NV_TEST_PROGRESS','chunk-start',JSON.stringify({cell:old.cell,job,next,dirty:manager.invalidated.size,total,completed}));`)
 .replace('if(old.data&&!manager.invalidated',`console.log('NV_TEST_PROGRESS','chunk-finished',JSON.stringify(old.cell));if(old.data&&!manager.invalidated`)
 .replace('beforeCommit();',`console.log('NV_TEST_PROGRESS','publish-start',replacements.length);beforeCommit();`)
 .replace('replacements.length=0;active=next;',`console.log('NV_TEST_PROGRESS','publish-end');replacements.length=0;active=next;`);
 res.type('application/javascript').send(source);
});
app.use('/Notebook',express.static(notebookDir));app.use('/scripts',express.static(path.join(root,'scripts')));if(baselineRoot)app.use(express.static(path.join(baselineRoot,'ApplicationSystem/public')));app.use(express.static(path.join(root,'ApplicationSystem/public')));
console.log('NV_TEST_PROGRESS','W1 fixture ready to listen');
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
try{
 console.log('NV_TEST_PROGRESS','W1 launching browser',server.address().port);
 const child=spawn(process.execPath,[process.env.W1H_DIAGNOSTICS==='1'?'scripts/run-w1h1-browser.mjs':'scripts/run-w1h-browser.mjs',`http://127.0.0.1:${server.address().port}/`,'chromium',process.env.W1H_DEADLINE_MS||'600000',resultPath],{cwd:root,stdio:'inherit',env:{...process.env,NODEVISION_TEST_WEBGL:'1',NODEVISION_NATIVE_ARCHERY:mode==='teleporter'?'0':'1',NODEVISION_NATIVE_TELEPORTER:mode==='teleporter'?'1':'0'}});
 const exitCode=await new Promise(r=>child.once('exit',r));
 if(exitCode!==0&&mode==='browser'){
  const error=await fs.readFile(resultPath,'utf8').catch(()=> 'Browser exited without a fixture result');
  await fs.writeFile(path.join(root,'docs/WorldMapW1HBrowser.json'),JSON.stringify({passed:false,exitCode,error,variant:baselineRoot?'W1 baseline':'W1-H',runtimeSourceHashes,preserved},null,2));
 }
 assert.equal(exitCode,0,'Production W1 integration passes');
}finally{for(const [name,bytes] of captures){const file=path.join(root,'docs/ArcheryVisuals',name);if(bytes)await fs.writeFile(file,bytes);else await fs.rm(file,{force:true});}server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true});}
