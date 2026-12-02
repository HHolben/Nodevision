// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterTransformGeometry.mjs
// Computes affine handle adjustments in image pixels while keeping the opposite edge or corner anchored.
export function transformBasis(f) {
  const angle=f.rotation*Math.PI/180, cos=Math.cos(angle), sin=Math.sin(angle), a=f.flipX?-1:1, d=f.flipY?-1:1;
  const b=Math.tan(f.skewY*Math.PI/180), c=Math.tan(f.skewX*Math.PI/180);
  return { cos,sin,a,b,c,d,det:a*d-b*c };
}
export function resizeFloating(f, handle, dx, dy, proportional = false) {
  const {cos,sin,a,b,c,d,det}=transformBasis(f);if(Math.abs(det)<1e-6)return null;
  const rx=dx*cos+dy*sin,ry=-dx*sin+dy*cos,x=(d*rx-c*ry)/det,y=(-b*rx+a*ry)/det;
  let left=-f.width/2,top=-f.height/2,right=f.width/2,bottom=f.height/2;
  if(handle.includes('w'))left=Math.min(right-1,left+x);if(handle.includes('e'))right=Math.max(left+1,right+x);
  if(handle.includes('n'))top=Math.min(bottom-1,top+y);if(handle.includes('s'))bottom=Math.max(top+1,bottom+y);
  if(proportional && handle.length===2){const factor=Math.max((right-left)/f.width,(bottom-top)/f.height),w=f.width*factor,h=f.height*factor;
    if(handle.includes('w'))left=right-w;else right=left+w;if(handle.includes('n'))top=bottom-h;else bottom=top+h;}
  const sx=(left+right)/2,sy=(top+bottom)/2,wx=a*sx+c*sy,wy=b*sx+d*sy,width=right-left,height=bottom-top;
  const centerX=f.x+f.width/2+wx*cos-wy*sin,centerY=f.y+f.height/2+wx*sin+wy*cos;
  return {x:centerX-width/2,y:centerY-height/2,width,height};
}
