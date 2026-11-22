// Main-thread incremental tiles; no live world references cross a worker boundary.
export function createMapTiles({schedule=fn=>requestAnimationFrame(fn),cancel=id=>cancelAnimationFrame(id),clock=()=>performance.now(),changed=()=>{},budgetMs=3,capacity=192,profile=false}={}){
 const cache=new Map();let pending=[],handle=null,disposed=false;const stats={tiles:0,samples:0,cpuMs:0,maxSliceMs:0,cancelled:0,lookupMs:0,compositeMs:0,maxJobMs:0};
 function pump(){handle=null;if(disposed)return;const start=clock();let count=0;while(pending.length&&(count===0||clock()-start<budgetMs)){const job=pending.shift();if(!cache.has(job.key)){const jobStart=clock(),tile=job.render(job);stats.maxJobMs=Math.max(stats.maxJobMs,clock()-jobStart);cache.set(job.key,{...job,tile});while(cache.size>capacity)cache.delete(cache.keys().next().value);stats.tiles++;stats.samples+=81;}count++;}const elapsed=clock()-start;stats.cpuMs+=elapsed;stats.maxSliceMs=Math.max(stats.maxSliceMs,elapsed);changed();if(pending.length&&handle===null)handle=schedule(pump);}
 function draw(context,view,identity,render,revisionFor=()=>0){
  const span=64*view.metresPerPixel,minX=view.x-view.width*view.metresPerPixel/2,minZ=view.z-view.height*view.metresPerPixel/2,requests=[];
  // Replace stale viewport work. Already completed reusable tiles remain cached.
  for(let z=Math.floor(minZ/span);z<=Math.floor((minZ+view.height*view.metresPerPixel)/span);z++)for(let x=Math.floor(minX/span);x<=Math.floor((minX+view.width*view.metresPerPixel)/span);x++){
   const bounds={minX:x*span,minZ:z*span,maxX:(x+1)*span,maxZ:(z+1)*span},key=[identity,view.metresPerPixel,x,z,revisionFor(bounds)].join('|'),job={key,bounds,render},lookupStart=profile?clock():0,row=cache.get(key),px=(bounds.minX-minX)/view.metresPerPixel,pz=(bounds.minZ-minZ)/view.metresPerPixel;
   if(profile)stats.lookupMs+=clock()-lookupStart;const compositeStart=profile?clock():0;
   if(row){context.drawImage(row.tile,px,pz);cache.delete(key);cache.set(key,row);}else{context.fillStyle='#252b32';context.fillRect(px,pz,64,64);requests.push(job);}if(profile)stats.compositeMs+=clock()-compositeStart;
  }
  stats.cancelled+=pending.filter(j=>!requests.some(r=>r.key===j.key)).length;pending=requests;if(pending.length&&handle===null)handle=schedule(pump);
 }
 return {draw,stats,invalidate(bounds){for(const [key,row] of cache)if(!bounds||row.bounds.minX<=bounds.maxX&&row.bounds.maxX>=bounds.minX&&row.bounds.minZ<=bounds.maxZ&&row.bounds.maxZ>=bounds.minZ)cache.delete(key);pending=[];},get pending(){return pending.length;},get size(){return cache.size;},get diagnostics(){return {disposed,scheduled:handle!==null&&!disposed,pending:pending.length,cached:cache.size};},dispose(){disposed=true;if(handle!==null)cancel(handle);cache.clear();pending=[];}};
}
