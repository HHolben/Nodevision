// Nodevision/ApplicationSystem/public/Resources/ReadBoundedResource.mjs
// Read a complete resource under an explicit byte budget, cancelling oversized streams.

export async function readBoundedResource(response, limit) {
  if (!Number.isSafeInteger(limit) || limit<1) throw Error('Invalid resource limit.');
  const length=Number(response.headers?.get?.('content-length') || 0);
  if (length>limit) throw Error('Resource exceeds the permitted size.');
  if (!response.body?.getReader) {const buffer=await response.arrayBuffer();if(buffer.byteLength>limit)throw Error('Resource exceeds the permitted size.');return buffer;}
  const reader=response.body.getReader(), chunks=[];let total=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error('Resource exceeds the permitted size.');}chunks.push(value);}
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes.buffer;
}
