// One source-policy adapter for composition, authoring, navigation and map previews.
// Missing resident data never becomes procedural fallback. Only explicit outside policy may do so.
export function withSourceValidity(base,definition){
 const raw=base.terrainSampler,d=base.dimensions;
 const sample=(x,z)=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||!d.infinite&&(x<0||z<0||x>=definition.size[0]||z>=definition.size[2]))return {covered:false,classification:'unsupported',elevation:null};
  let s;try{s=raw?.sample(x,z);}catch(error){return {covered:false,pending:true,classification:'temporarily-unloaded',elevation:null,diagnostic:error.message};}
  if(s?.pending)return {...s,covered:false,classification:'temporarily-unloaded'};
  if(s?.covered)return {...s,classification:definition.terrainSource==='geographic'?'geographic':['map','hybrid'].includes(definition.terrainSource)?'map':'procedural'};
  if(['map','hybrid'].includes(definition.terrainSource)&&definition.terrainMap?.outside==='procedural'){
   const vx=Math.floor(x/.25),vz=Math.floor(z/.25),height=base.getTerrainHeight(vx,vz);
   if(height)return {...s,covered:true,classification:'hybrid-fallback',elevation:(definition.heightLimits?.min||0)+height*.25,biome:base.getBiome(vx,vz),material:null};
  }
  return {...s,covered:false,classification:'nodata',elevation:null};
 };
 return {...base,terrainSampler:{...raw,sample,covers:(x,z)=>sample(x,z).covered}};
}
