// Nodevision/ApplicationSystem/server/middleware/hardwareEndpointGuard.mjs
// This module guards legacy hardware endpoints against unauthenticated and cross-origin requests and disables the obsolete shell upload route.

export function requireHardwareEndpointIdentity(req, res, next) {
  if (!req.identity) return res.status(401).json({ error: 'Authentication required' });
  return next();
}

export function requireSameOriginRequest(req, res, next) {
  const origin = req.get('origin');
  const site = req.get('sec-fetch-site');
  const host = req.get('host');
  if (!host || /[\s\\/@,]/.test(host)) return res.status(403).json({ error: 'Invalid request host' });
  let expected;
  try { expected = new URL(`${req.protocol}://${host}`).origin; }
  catch { return res.status(403).json({ error: 'Invalid request host' }); }
  if ((site && site !== 'same-origin') || (origin && origin !== expected) || (!site && !origin)) {
    return res.status(403).json({ error: 'Same-origin browser request required' });
  }
  return next();
}

export function requireHardwareSameOrigin(req, res, next) {
  return requireSameOriginRequest(req, res, () => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.is('application/json')) {
      return res.status(415).json({ error: 'JSON content type required' });
    }
    return next();
  });
}

export function disableLegacyArduinoUpload(req, res) {
  return res.status(410).json({ error: 'Legacy Arduino upload is disabled; use the Arduino Flash workflow.' });
}

export function installHardwareEndpointGuards(app) {
  for (const route of ['/api/arduino-flash', '/api/send-serial-command', '/api/serial-status', '/api/upload-arduino']) {
    app.use(route, requireHardwareEndpointIdentity, requireHardwareSameOrigin);
  }
  app.use('/api/upload-arduino', disableLegacyArduinoUpload);
}
