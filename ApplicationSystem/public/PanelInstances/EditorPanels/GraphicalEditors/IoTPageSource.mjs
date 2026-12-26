import { maskArduinoStringLiterals } from './ArduinoWebResources.mjs';

// One explicitly authored webpage resource in ordinary C++ source. No source outside its region is rewritten.
const START = '// @nodevision-iot-page main';
const END = '// @nodevision-iot-page-end main';
const REGION = /^\/\/ @nodevision-iot-page main\r?\nstatic const char nodevision_iot_page_main\[\] = R"([A-Za-z0-9_]{1,16})\(([\s\S]*?)\)\1";\r?\n\/\/ @nodevision-iot-page-end main(?=\r?$)/gm;
export const DEFAULT_IOT_PAGE = '<!doctype html>\n<html><head><meta charset="utf-8"><title>Device</title></head><body><h1>Device</h1></body></html>\n';

function regionOf(source) {
  if (typeof source !== 'string') throw Error('Firmware source must be text.');
  const matches = [...source.matchAll(REGION)];
  if (matches.length > 1) throw Error('Duplicate webpage source regions. Edit the source to resolve them.');
  const match = matches[0];
  const outside = match ? source.slice(0, match.index) + source.slice(match.index + match[0].length) : source;
  const code = maskArduinoStringLiterals(outside);
  if (code.includes(START) || code.includes(END)) throw Error('Malformed or unsupported webpage source region. Edit the source to repair it.');
  return match || null;
}

export function readIoTPage(source) {
  const match = regionOf(source);
  return match ? { present:true, html:match[2] } : { present:false, html:'' };
}

// Mask the page while preserving source offsets, so authored HTML cannot impersonate metadata.
export function maskIoTPage(source) {
  const match = regionOf(source);
  if (!match) return source;
  return source.slice(0, match.index) + match[0].replace(/[^\r\n]/g, ' ') + source.slice(match.index + match[0].length);
}

export function writeIoTPage(source, html) {
  if (typeof html !== 'string' || html.length > 262144 || html.includes('\0')) throw Error('Webpage source must be text without NUL characters and at most 262144 characters.');
  const current = readIoTPage(source);
  if (current.present && current.html === html) return source;
  let delimiter;
  for (let index = 0; index < 100000; index++) {
    const candidate = 'NV' + index;
    if (!html.includes(`)${candidate}"`)) { delimiter = candidate; break; }
  }
  if (!delimiter) throw Error('Unable to find a safe C++ raw-string delimiter for this webpage.');
  const newline = source.includes('\r\n') ? '\r\n' : source.includes('\r') && !source.includes('\n') ? '\r' : '\n';
  const region = `${START}${newline}static const char nodevision_iot_page_main[] = R"${delimiter}(${html})${delimiter}";${newline}${END}`;
  if (current.present) return source.replace(REGION, () => region);
  return source + (source && !/[\r\n]$/.test(source) ? newline : '') + region + newline;
}
