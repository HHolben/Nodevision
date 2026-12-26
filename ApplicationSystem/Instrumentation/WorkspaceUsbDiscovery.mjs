// Read-only, local workspace inventory. No path, serial number, device handle,
// enrollment or acquisition capability is exposed by this route.
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { createUsbTmcDiscoveryProvider } from './native/UsbTmcDiscoveryProvider.mjs';
import { createUsbIdentificationSessions } from './UsbIdentificationSessions.mjs';
import { createUsbWaveformSessions } from './UsbWaveformSessions.mjs';
import { createSimulatedAfgOutputSessions } from './SimulatedAfgOutputSessions.mjs';
import { createUsbAfgOutputSessions } from './UsbAfgOutputSessions.mjs';

export function registerWorkspaceUsbDiscoveryRoutes(app, { platform = process.platform, discovery, identificationOptions = {}, waveformOptions = {} } = {}) {
  const backend = platform === 'linux' ? (discovery || createLinuxUsbTmcDiscovery()) : null;
  const provider = backend ? createUsbTmcDiscoveryProvider({ discovery: backend }) : null;
  const activeDevices = new Set();
  const identification = backend ? createUsbIdentificationSessions({ ...identificationOptions, activeDevices, discovery: backend }) : null;
  const afgInspection = backend ? createUsbIdentificationSessions({ timeoutMs:30000, ...identificationOptions, activeDevices, discovery: backend, operation:'afg-inspection' }) : null;
  const waveform = backend ? createUsbWaveformSessions({ ...waveformOptions, activeDevices, discovery: backend }) : null;
  const afgSimulation = createSimulatedAfgOutputSessions();
  const afgOutput = backend ? createUsbAfgOutputSessions({ discovery:backend, identification, activeDevices }) : null;
  let pending = null;
  async function inventory() {
    if (!provider) throw Error('USB discovery is available on Linux only.');
    if (!pending) pending = (async () => {
      const observed = await provider.refresh();
      if (observed.length > 256) throw Error('USB instrument inventory is too large.');
      // The private host uses its candidate marker during duplicate identity
      // checks; workspace discovery does not assert an acquisition adapter.
      const devices = observed.map(item => ({ ...item, adapterImplemented: false }));
      let status = '';
      try {
        const { unbound } = await backend.diagnostics();
        if (unbound) status = `${unbound} USBTMC interface${unbound === 1 ? ' is' : 's are'} not bound to a driver; check the USBTMC driver.`;
      } catch { status = 'USB interface driver status could not be checked.'; }
      return { devices, status };
    })().finally(() => { pending = null; });
    return pending;
  }
  const guard = (req, res, next) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    const host = req.get('host'), origin = req.get('origin'), site = req.get('sec-fetch-site');
    if (!req.identity || !req.cookies?.nodevision_session || !local || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i.test(host || '') || (origin && origin !== `${req.protocol}://${host}`) || (site && !['same-origin', 'none'].includes(site))) return res.status(403).json({ error: 'Local authenticated workspace required.' });
    res.set('Cache-Control', 'no-store'); return next();
  };
  app.get('/api/instrumentation/usb-discovery', guard, async (req, res) => {
    try { return res.json(await inventory()); }
    catch { return res.status(503).json({ error: provider ? 'USB discovery is unavailable. Check the Linux USB device service.' : 'USB discovery is available on Linux only.' }); }
  });
  const base = '/api/instrumentation/usb-identification';
  app.post(base, guard, async (req, res) => {
    try {
      if (!identification || !req.is('application/json') || !req.body || Object.keys(req.body).sort().join(',') !== 'id,instanceId') throw Error('Invalid request.');
      res.json(await identification.create(req.cookies.nodevision_session, req.body.id, req.body.instanceId));
    } catch { res.status(409).json({ error: 'Instrument selection is unavailable. Refresh the device list and select the instrument again.' }); }
  });
  app.get(`${base}/:id`, guard, (req, res) => {
    try { res.json(identification.status(req.params.id, req.cookies.nodevision_session)); }
    catch { res.status(404).json({ error: 'Identification session unavailable.' }); }
  });
  app.post(`${base}/:id/cancel`, guard, (req, res) => {
    try { identification.cancel(req.params.id, req.cookies.nodevision_session); res.json({ ok: true }); }
    catch { res.status(404).json({ error: 'Identification session unavailable.' }); }
  });
  const inspectionBase = '/api/instrumentation/usb-afg-inspection';
  app.post(inspectionBase, guard, async (req, res) => {
    try {
      if (!afgInspection || !req.is('application/json') || !req.body || Object.keys(req.body).sort().join(',') !== 'id,instanceId') throw Error('Invalid request.');
      res.json(await afgInspection.create(req.cookies.nodevision_session, req.body.id, req.body.instanceId));
    } catch { res.status(409).json({ error:'Instrument selection is unavailable. Refresh the device list and select the instrument again.' }); }
  });
  app.get(`${inspectionBase}/:id`, guard, (req, res) => {
    try { res.json(afgInspection.status(req.params.id, req.cookies.nodevision_session)); }
    catch { res.status(404).json({ error:'Inspection session unavailable.' }); }
  });
  app.post(`${inspectionBase}/:id/cancel`, guard, (req, res) => {
    try { afgInspection.cancel(req.params.id, req.cookies.nodevision_session); res.json({ ok:true }); }
    catch { res.status(404).json({ error:'Inspection session unavailable.' }); }
  });
  const simulationBase = '/api/instrumentation/afg-simulation';
  app.post(simulationBase, guard, async (req, res) => {
    try { if (!req.is('application/json')) throw Error('Invalid request.'); res.json(await afgSimulation.create(req.cookies.nodevision_session,req.body)); }
    catch (error) { res.status(409).json({ error:String(error?.message || 'Simulated output unavailable.').slice(0,300) }); }
  });
  app.get(`${simulationBase}/:id`, guard, (req, res) => {
    try { res.json(afgSimulation.status(req.params.id,req.cookies.nodevision_session)); }
    catch { res.status(404).json({ error:'Simulated output session unavailable.' }); }
  });
  app.post(`${simulationBase}/:id/cancel`, guard, async (req, res) => {
    try { res.json({ ok:true, ...await afgSimulation.cancel(req.params.id,req.cookies.nodevision_session) }); }
    catch { res.status(404).json({ error:'Simulated output session unavailable.' }); }
  });
  const outputBase = '/api/instrumentation/usb-afg-output';
  app.post(outputBase, guard, async (req, res) => {
    try { if(!afgOutput || !req.is('application/json'))throw Error('Physical AFG output service unavailable.');res.json(await afgOutput.create(req.cookies.nodevision_session,req.body)); }
    catch(error){res.status(409).json({error:String(error?.message || 'AFG output proposal unavailable.').slice(0,300)});}
  });
  app.get(`${outputBase}/:id`,guard,(req,res)=>{
    try{res.json(afgOutput.status(req.params.id,req.cookies.nodevision_session));}catch{res.status(404).json({error:'AFG output session unavailable.'});}
  });
  app.post(`${outputBase}/:id/heartbeat`,guard,(req,res)=>{
    try{if(!req.is('application/json'))throw Error('Invalid request.');res.json(afgOutput.heartbeat(req.params.id,req.cookies.nodevision_session,req.body));}catch{res.status(409).json({error:'The source document connection expired; output shutdown was requested.'});}
  });
  app.post(`${outputBase}/:id/cancel`,guard,async(req,res)=>{
    try{res.json({ok:true,...await afgOutput.cancel(req.params.id,req.cookies.nodevision_session)});}catch{res.status(404).json({error:'AFG output session unavailable.'});}
  });
  const waveformBase = '/api/instrumentation/usb-waveform';
  app.post(waveformBase, guard, async (req, res) => {
    try { if (!waveform || !req.is('application/json')) throw Error('Invalid request.'); res.json(await waveform.create(req.cookies.nodevision_session, req.body)); }
    catch (error) { res.status(409).json({ error: String(error?.message || 'Waveform operation unavailable.').slice(0, 300) }); }
  });
  app.get(`${waveformBase}/:id`, guard, (req, res) => {
    try { res.json(waveform.status(req.params.id, req.cookies.nodevision_session)); }
    catch { res.status(404).json({ error: 'Waveform session unavailable.' }); }
  });
  app.post(`${waveformBase}/:id/cancel`, guard, (req, res) => {
    try { waveform.cancel(req.params.id, req.cookies.nodevision_session); res.json({ ok: true }); }
    catch { res.status(404).json({ error: 'Waveform session unavailable.' }); }
  });
  return Object.freeze({ async dispose() { await afgOutput?.dispose(); await Promise.all([identification?.dispose(), afgInspection?.dispose(), waveform?.dispose(), afgSimulation.dispose()]); provider?.dispose(); } });
}
