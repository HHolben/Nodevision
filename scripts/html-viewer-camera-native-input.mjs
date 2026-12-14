// Exercise a trusted Chromium click on the transformed iframe's actual link.
export async function runHtmlCameraInput(send, sessionId) {
  const wait = async expression => (await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression},sessionId)).result?.value;
  const point=await wait(`new Promise(resolve=>{const poll=()=>window.__htmlCameraNative?resolve(window.__htmlCameraNative):setTimeout(poll,20);poll()})`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y},sessionId);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1},sessionId);
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1},sessionId);
  await wait(`new Promise(resolve=>{const deadline=Date.now()+5000;const poll=()=>{if(window.selectedFilePath||Date.now()>deadline){window.__htmlCameraNativeDone();resolve(true)}else setTimeout(poll,20)};poll()})`);
}
