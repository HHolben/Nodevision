// Nodevision/ApplicationSystem/Instrumentation/deployment/HandoffReplayProtocol.mjs
// Verify one valid handoff frame followed by rejection of its repeated sequence.
export async function verifyHandoffReplay(socket) {
  const body = Buffer.from(JSON.stringify({ sequence: 1, operation: 'ping', args: {} }));
  const frame = Buffer.alloc(body.length + 4); frame.writeUInt32BE(body.length); body.copy(frame, 4);
  const first = new Promise((resolve, reject) => {
    let data = Buffer.alloc(0);
    const timer = setTimeout(() => finish(Error('Handoff reply timed out.')), 5000);
    const finish = error => { clearTimeout(timer); socket.removeListener('data', receive); socket.removeListener('close', closed); error ? reject(error) : resolve(data); };
    const closed = () => finish(Error('Handoff closed before its first reply.'));
    const receive = chunk => {
      data = Buffer.concat([data, chunk]);
      if (data.length > 4096) return finish(Error('Handoff reply exceeded its limit.'));
      if (data.length >= 4 && data.length >= data.readUInt32BE(0) + 4) finish();
    };
    socket.on('data', receive); socket.once('close', closed);
  });
  socket.resume(); socket.write(frame);
  const bytes = await first;
  if (bytes.length !== bytes.readUInt32BE(0) + 4) throw Error('Handoff reply framing was invalid.');
  const reply = JSON.parse(bytes.subarray(4).toString('utf8'));
  if (reply.sequence !== 1 || reply.result?.ready !== true || Object.keys(reply).length !== 2 || Object.keys(reply.result).length !== 1) throw Error('The original handoff ping failed.');
  const closed = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Repeated handoff sequence was not rejected.')), 5000);
    socket.once('data', () => { clearTimeout(timer); reject(Error('Repeated handoff sequence produced a response.')); });
    socket.once('close', () => { clearTimeout(timer); resolve(); });
  });
  socket.write(frame); await closed;
}
