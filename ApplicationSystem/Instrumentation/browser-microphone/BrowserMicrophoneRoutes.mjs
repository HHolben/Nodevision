// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneRoutes.mjs
// This module exposes workspace-side proposal and released-result operations.

export function registerBrowserMicrophoneRoutes(app, sessions, { shell } = {}) {
  const base = '/api/instrumentation/browser-microphone/sessions';
  const guard = (req, res, next) => {
    const address = req.socket.remoteAddress, local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
    const host = req.get('host'), origin = req.get('origin'), site = req.get('sec-fetch-site');
    if (!req.identity || !req.cookies?.nodevision_session || !local || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i.test(host || '') || (origin && origin !== `${req.protocol}://${host}`) || (site && !['same-origin', 'none'].includes(site))) return res.status(403).json({ error: 'Local authenticated workspace required.' });
    res.set('Cache-Control', 'no-store'); next();
  };
  const route = action => async (req, res) => { try { res.json(await action(req, req.cookies.nodevision_session) ?? { ok: true }); } catch (error) { res.status(409).json({ error: String(error?.message || 'Microphone session unavailable.').slice(0, 256) }); } };
  app.post(base, guard, route((req, credential) => {
    if (!req.body?.embedded) return sessions.create(credential, req.body?.label);
    if (!shell?.port || !/^(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/i.test(req.get('host') || '')) throw Error('Trusted microphone shell unavailable.');
    const hostname = new URL(`${req.protocol}://${req.get('host')}`).hostname;
    return sessions.create(credential, req.body?.label, { frameAncestor: `http://${hostname}:${shell.port}` });
  }));
  app.get(`${base}/:session/status`, guard, route((req, credential) => sessions.status(req.params.session, credential)));
  app.post(`${base}/:session/close`, guard, route((req, credential) => sessions.close(req.params.session, credential)));
  app.post(`${base}/:session/requests`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'submit', req.body)));
  app.get(`${base}/:session/requests/:id`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'status', req.params.id)));
  app.post(`${base}/:session/requests/:id/cancel`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'cancel', req.params.id)));
  app.get(`${base}/:session/requests/:id/cleanup`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'cleanup', req.params.id)));
  app.post(`${base}/:session/requests/:id/stop`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'stop', req.params.id)));
  app.post(`${base}/:session/requests/:id/result`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'open', req.params.id)));
  app.get(`${base}/:session/requests/:id/result/:offset/:frames`, guard, route((req, credential) => sessions.request(req.params.session, credential, 'read', req.params.id, Number(req.params.offset), Number(req.params.frames))));
}
