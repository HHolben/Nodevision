// Repeat the complete geographic Editor → Viewer → procedural Editor workflow.
window.W1H1_MANUAL_RUN=true;
const {runWorldMapWorkflow}=await import('/scripts/w1h-browser.mjs');
const trials=[],original=await fetch('/Notebook/world.html').then(r=>r.text());
try{for(let i=0;i<2;i++){if(i)await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'world.html',content:original})});console.log('NV_TEST_PROGRESS','W1-H.1 complete workflow trial',i+1);const result=await runWorldMapWorkflow();trials.push(result);if(!result.passed)throw Error(result.error);if(window.__nodevisionGameLoopState.active!==0)throw Error('Render loop survived closed workflow');}
 await fetch('/test/metrics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({passed:true,trials})});document.getElementById('result').textContent='PASS: W1-H.1 complete production workflow twice, real geometry, edit, settle, save/reopen and disposal';
}catch(error){await fetch('/test/metrics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({passed:false,trials,error:error.stack})});document.getElementById('result').textContent='FAIL: '+error.stack;}
