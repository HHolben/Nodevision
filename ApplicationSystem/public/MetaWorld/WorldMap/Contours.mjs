// Bounded marching squares over exactly the tile's shared elevation lattice.
export function contourSegments(samples,columns,rows,interval,{maxSegments=1024}={}){
 if(!(interval>0))return [];const segments=[];
 for(let z=0;z<rows-1;z++)for(let x=0;x<columns-1;x++){
  const p=[[x,z],[x+1,z],[x+1,z+1],[x,z+1]],v=p.map(([a,b])=>samples[b*columns+a]);if(v.some(n=>!Number.isFinite(n)))continue;
  const lo=Math.ceil(Math.min(...v)/interval),hi=Math.floor(Math.max(...v)/interval);
  for(let level=lo;level<=hi&&level<lo+32;level++){
   const height=level*interval,hits=[];
   for(let e=0;e<4;e++){const next=(e+1)%4;if((v[e]<height)===(v[next]<height))continue;const t=(height-v[e])/(v[next]-v[e]);hits.push([p[e][0]+(p[next][0]-p[e][0])*t,p[e][1]+(p[next][1]-p[e][1])*t]);}
   // A saddle is split consistently; no unbounded topology reconstruction.
   for(let i=0;i+1<hits.length;i+=2){segments.push({height,major:level%5===0,a:hits[i],b:hits[i+1]});if(segments.length>=maxSegments)return segments;}
  }
 }
 return segments;
}
