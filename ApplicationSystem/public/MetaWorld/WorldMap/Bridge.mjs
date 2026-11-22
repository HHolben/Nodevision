import {validateWorldMap,operationBounds} from './Definition.mjs';
import {worldAuthoringAllowed} from '../WorldAuthoringPermissions.mjs';
// The history record owns only changed sparse records and their ordering, never a world/DEM snapshot.
function deltaBetween(before,after){
 const delta={};
 for(const field of ['operations','biomes','wildlife']){
  const old=new Map(before[field].map((value,index)=>[value.id,{value,index}])),next=new Map(after[field].map((value,index)=>[value.id,{value,index}])),ids=new Set();
  for(const [id,row] of old)if(row.index!==next.get(id)?.index||JSON.stringify(row.value)!==JSON.stringify(next.get(id)?.value))ids.add(id);
  for(const [id,row] of next)if(!old.has(id))ids.add(id);
  delta[field]={ids:[...ids],before:before[field].flatMap((value,index)=>ids.has(value.id)?[{index,value:structuredClone(value)}]:[]),after:after[field].flatMap((value,index)=>ids.has(value.id)?[{index,value:structuredClone(value)}]:[])};
 }
 return delta;
}
function transaction(delta,read,apply){function restore(side){const c=read();for(const [field,d] of Object.entries(delta)){c[field]=c[field].filter(v=>!d.ids.includes(v.id));for(const row of d[side])c[field].splice(Math.min(row.index,c[field].length),0,structuredClone(row.value));}apply(c);}return {kind:'session',undo:()=>restore('before'),redo:()=>restore('after')};}
export function installWorldMapAuthoring(bridge,{layerEntries,changed}){
 bridge.updateWorldMap=(id,next)=>{
  if(!worldAuthoringAllowed(globalThis.window?.VRWorldContext?.movementState))return false;
  const entry=layerEntries.find(e=>e.def.id===id),runtime=entry?.object3d?.userData.terrainRuntime;if(!runtime?.setWorldMap)throw Error('Select supported streamed terrain');
  const before=validateWorldMap(entry.def.worldMap),after=validateWorldMap(next,entry.def),delta=deltaBetween(before,after),painted=delta.biomes.ids.length?[...before.operations,...after.operations].filter(o=>o.tool==='biome'):[],edits=[...delta.operations.before,...delta.operations.after].map(r=>r.value).concat(painted),compositionChanged=edits.length>0,bounds=edits.length?edits.map(operationBounds).reduce((a,b)=>({minX:Math.min(a.minX,b.minX),maxX:Math.max(a.maxX,b.maxX),minZ:Math.min(a.minZ,b.minZ),maxZ:Math.max(a.maxZ,b.maxZ)})):null;
  if(Object.values(delta).every(d=>d.ids.length===0))return before;
  const read=()=>validateWorldMap(layerEntries.find(e=>e.def.id===id)?.def.worldMap);
  function apply(value){const active=layerEntries.find(e=>e.def.id===id);if(!active?.object3d?.userData.terrainRuntime)return;active.object3d.userData.terrainRuntime.setWorldMap(value,bounds,compositionChanged);active.def.worldMap=structuredClone(value);const ctx=globalThis.window?.VRWorldContext;if(compositionChanged&&ctx)for(const o of ctx.objects){const r=o.userData.mobRuntime;if(!r)continue;const p=r.position,x=p[0]-active.object3d.position.x,z=p[2]-active.object3d.position.z;if(r.supportInvalid||!bounds||x>=bounds.minX-4&&x<=bounds.maxX+4&&z>=bounds.minZ-4&&z<=bounds.maxZ+4)r.resampleTerrainSupport?.(ctx);}changed(id);}
  apply(after);bridge.recordSessionTransaction(transaction(delta,read,apply));return after;
 };
}
