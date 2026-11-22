import {pointInPolygon,operationBounds} from './Definition.mjs';
export function nearestWaterFootprint(op,x,z){
 const points=op.polygon?[...op.points,op.points[0]]:op.points;let best=Infinity,point=null;
 if(op.polygon&&pointInPolygon(x,z,op.points))return {distance:0,point:[x,z]};
 if(op.shape==='square'){for(const [px,pz] of op.points){const dx=Math.max(Math.abs(x-px)-op.radius,0),dz=Math.max(Math.abs(z-pz)-op.radius,0),distance=Math.hypot(dx,dz);if(distance<best){best=distance;const r=Math.max(0,op.radius-.126);point=[Math.max(px-r,Math.min(px+r,x)),Math.max(pz-r,Math.min(pz+r,z))];}}return {distance:best,point};}
 for(let i=0;i<points.length;i++){
  const a=points[Math.max(0,i-1)],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))),px=a[0]+t*dx,pz=a[1]+t*dz,dist=Math.hypot(x-px,z-pz),distance=Math.max(0,dist-op.radius);
  if(distance<best){best=distance;const toward=Math.min(dist,Math.max(0,op.radius-.126));point=[px+(x-px)*toward/(dist||1),pz+(z-pz)*toward/(dist||1)];}
 }
 return {distance:best,point};
}
// Authored geometry gives bank candidates, then authoritative occupancy rejects buried/overridden water.
// Natural source water retains a bounded probe fallback, explicitly classified as approximate.
export function waterDistance(operations,sample,x,z,limit){
 const wet=(x,z)=>{const s=sample(x,z);return s.valid&&s.water>s.height;};if(wet(x,z))return {distance:0,inWater:true,kind:'occupancy'};
 let distance=Infinity,kind='unknown';
 for(const op of operations){if(!['lake','pond','river','stream'].includes(op.tool))continue;const b=operationBounds(op);if(x<b.minX-limit||x>b.maxX+limit||z<b.minZ-limit||z>b.maxZ+limit)continue;const candidate=nearestWaterFootprint(op,x,z);if(candidate.distance<=limit&&candidate.distance<distance&&wet(...candidate.point)){distance=candidate.distance;kind='authored-bank';}}
 if(distance===Infinity)for(const scale of [.25,.5,.75,1])for(let i=0;i<16;i++){const d=limit*scale,a=i*Math.PI/8;if(wet(x+Math.cos(a)*d,z+Math.sin(a)*d)){distance=Math.min(distance,d);kind='sampled-source';}}
 return {distance,inWater:false,kind};
}
