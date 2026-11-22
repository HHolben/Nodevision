export function pixelToWorld(view,x,y){return [view.x+(x-view.width/2)*view.metresPerPixel,view.z+(y-view.height/2)*view.metresPerPixel];}
export function worldToPixel(view,x,z){return [(x-view.x)/view.metresPerPixel+view.width/2,(z-view.z)/view.metresPerPixel+view.height/2];}
export function zoomAt(view,factor,x,y){const before=pixelToWorld(view,x,y);view.metresPerPixel=Math.max(.05,Math.min(256,view.metresPerPixel*factor));const after=pixelToWorld(view,x,y);view.x+=before[0]-after[0];view.z+=before[1]-after[1];}
