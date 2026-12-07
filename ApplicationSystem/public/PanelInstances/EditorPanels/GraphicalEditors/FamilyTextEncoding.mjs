// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextEncoding.mjs
// Preserve supported UTF-8 byte-order marks and line endings, and reject edits that cannot be serialized safely.
export function inspectFamilyTextBytes(bytes) {
  if (bytes === null) return { bom:false, newline:'\n', error:null };
  const data = new Uint8Array(bytes);
  const bom = data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf;
  let text;
  try { text = new TextDecoder('utf-8', { fatal:true }).decode(data); }
  catch { return { bom, newline:'\n', error:'The document is not valid UTF-8.' }; }
  if (text.includes('\0')) return { bom, newline:'\n', error:'The document contains binary NUL bytes.' };
  const declaration = text.match(/^<\?xml\b[^>]*\bencoding\s*=\s*(['"])([^'"]+)\1/i);
  if (declaration && !/^utf-?8$/i.test(declaration[2])) return { bom, newline:'\n', error:'The XML declaration specifies a non-UTF-8 encoding.' };
  const withoutCrLf = text.replace(/\r\n/g, '');
  const endings = [text.includes('\r\n') && '\r\n', withoutCrLf.includes('\r') && '\r', withoutCrLf.includes('\n') && '\n'].filter(Boolean);
  if (endings.length > 1) return { bom, newline:'\n', error:'The document has mixed line endings.' };
  return { bom, newline:endings[0] || '\n', error:null };
}

export function encodeFamilyText(text, format) {
  if (format.error) throw Error(`${format.error} Use an encoding-aware editor or a replacement upload to preserve its bytes.`);
  const content = text.replace(/\n/g, format.newline), body = new TextEncoder().encode(content);
  if (!format.bom) return { content, bytes:body, bom:false };
  const bytes = new Uint8Array(body.length + 3); bytes.set([0xef,0xbb,0xbf]); bytes.set(body, 3);
  return { content, bytes, bom:true };
}
