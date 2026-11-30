// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/payload.mjs
// This module converts supported text and binary save payloads into bytes before any persistence side effects. It preserves the existing encoding and byte order mark conventions.
export function encodePayload({ content, encoding = 'utf8', bom = false }) {
  const enc = String(encoding || 'utf8').toLowerCase();
  if (enc === 'base64') return Buffer.from(content, 'base64');
  if (enc === 'binary') return Buffer.from(content, 'binary');
  if (enc === 'latin1' || enc === 'iso-8859-1') return Buffer.from(content, 'latin1');
  if (enc === 'utf8' || enc === 'utf-8') {
    const data = Buffer.from(content, 'utf8');
    return bom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), data]) : data;
  }
  if (['utf16le', 'utf-16le', 'utf16be', 'utf-16be'].includes(enc)) {
    const data = Buffer.from(content, 'utf16le');
    const bigEndian = enc.includes('be');
    if (bigEndian) data.swap16();
    return bom ? Buffer.concat([Buffer.from(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]), data]) : data;
  }
  throw Object.assign(new Error(`Unsupported encoding: ${encoding}`), { code: 'UNSUPPORTED_ENCODING' });
}
