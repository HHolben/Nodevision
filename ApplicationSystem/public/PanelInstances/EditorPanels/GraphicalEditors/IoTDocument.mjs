// Conservative, versioned source metadata for the IoT editor. All other source is opaque.
import { maskIoTGenerated } from './IoTGenerate.mjs';
import { validateLogicShape, validateIoTRegistry } from './IoTLogic.mjs';
import { validateArduinoEventDocument } from './ArduinoEventDocument.mjs';
const MARKER = '@nodevision-iot';
const LINE = /^\/\/ @nodevision-iot-v([1234]) ([A-Za-z0-9+/=]+)(?=\r?$)/gm;
const INPUT_PINS = new Set([5, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]);
const INPUT_ONLY = new Set([34, 35, 36, 39]);

export function emptyIoTDocument() {
  return { version: 1, board: null, pins: [] };
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function validateIoTDocument(model) {
  if (model?.version === 4) {
    validateIoTRegistry(model);
    validateArduinoEventDocument(model);
  } else if ([2,3].includes(model?.version)) validateLogicShape(model);
  else if (!exactKeys(model, ['version', 'board', 'pins']) || model.version !== 1) {
    throw Error('Unsupported or malformed IoT metadata. Edit the source to repair it.');
  }
  if (![null, 'esp32-dev-module'].includes(model.board) || !Array.isArray(model.pins) || model.pins.length > 16) throw Error('Invalid board or pin configuration.');
  const names = new Set(), numbers = new Set();
  for (const pin of model.pins) {
    if (!exactKeys(pin, ['name', 'gpio', 'direction']) || typeof pin.name !== 'string' ||
        !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(pin.name) || !Number.isInteger(pin.gpio) ||
        !['input', 'output'].includes(pin.direction)) throw Error('Invalid pin assignment.');
    if (model.board !== 'esp32-dev-module' || !INPUT_PINS.has(pin.gpio)) throw Error('GPIO is not available in the supported ESP32 Dev Module pin profile.');
    if (pin.direction === 'output' && INPUT_ONLY.has(pin.gpio)) throw Error(`GPIO ${pin.gpio} is input-only.`);
    if (names.has(pin.name) || numbers.has(pin.gpio)) throw Error('Pin names and GPIO assignments must be unique.');
    names.add(pin.name); numbers.add(pin.gpio);
  }
  return model;
}

function encode(model) {
  const bytes = new TextEncoder().encode(JSON.stringify(model));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
}

export function readIoTDocument(source) {
  if (typeof source !== 'string') throw Error('Source must be text.');
  const masked = maskIoTGenerated(source), matches = [...masked.matchAll(LINE)];
  // Refuse unknown versions, damaged markers and duplicates rather than overwrite them.
  if ((masked.match(/@nodevision-iot/g) || []).length !== matches.length || matches.length > 1) {
    throw Error('Malformed, duplicated, or unsupported IoT metadata. Source has not been changed.');
  }
  if (!matches.length) return { model: emptyIoTDocument(), present: false };
  const encoded = matches[0][2];
  if (encoded.length > 65536 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw Error('Invalid IoT metadata encoding.');
  try {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const model = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (model.version !== Number(matches[0][1])) throw Error('Metadata version does not match its marker.');
    validateIoTDocument(model);
    return { model, present: true };
  } catch (error) {
    throw Error(`Invalid IoT metadata: ${error.message}`);
  }
}

export function writeIoTDocument(source, model) {
  validateIoTDocument(model);
  const existing = readIoTDocument(source);
  if (existing.present && JSON.stringify(existing.model) === JSON.stringify(model)) return source;
  const encoded = encode(model);
  if (encoded.length > 65536) throw Error('IoT metadata exceeds its size limit.');
  const line = `// ${MARKER}-v${model.version} ${encoded}`;
  if (existing.present) {
    const match = [...maskIoTGenerated(source).matchAll(LINE)][0];
    return source.slice(0, match.index) + line + source.slice(match.index + match[0].length);
  }
  const newline = source.includes('\r\n') ? '\r\n' : source.includes('\r') && !source.includes('\n') ? '\r' : '\n';
  return source + (source && !/[\r\n]$/.test(source) ? newline : '') + line + newline;
}
