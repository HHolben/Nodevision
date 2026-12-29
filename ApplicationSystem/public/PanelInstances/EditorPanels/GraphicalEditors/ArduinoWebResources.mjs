import { replaceLiteralRange, replaceLiteralFragmentsRange } from './ArduinoLiteralMapping.mjs';
// Conservative, non-executing C++ lexical analysis for static WebServer resources.
// This is deliberately a subset, not a C++ compiler: uncertain constructs are never rewritten.
function lex(source) {
  const tokens = [], warnings = [], warningRanges = [], comments = [], directives = [];
  const warn=(message,start,end)=>{warnings.push(message);warningRanges.push({message,start,end});};
  let i = 0, conditional = false;
  while (i < source.length) {
    const start = i, c = source[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '#' && !source.slice(source.lastIndexOf('\n', i - 1) + 1, i).trim()) {
      let end = i;
      do { end = source.indexOf('\n', end); if (end < 0) { end = source.length; break; } end++; } while (/\\\r?\n$/.test(source.slice(i, end)));
      if (/^\s*#\s*(?:if|ifdef|ifndef|elif|else|endif)\b/.test(source.slice(i, end))) conditional = true;
      directives.push(source.slice(i, end));
      i = end; continue;
    }
    if (source.startsWith('//', i)) { i = source.indexOf('\n', i); if (i < 0) i = source.length; continue; }
    if (source.startsWith('/*', i)) { const end = source.indexOf('*/', i + 2); if (end < 0) { warn('Unterminated comment.',start,source.length); comments.push(source.slice(i)); break; } i = end + 2; comments.push(source.slice(start, i)); continue; }
    const raw = source.slice(i).match(/^(?:u8|u|U|L)?R"([^\s()\\]{0,16})\(/);
    if (raw) {
      const close = ')' + raw[1] + '"', body = i + raw[0].length, end = source.indexOf(close, body);
      if (end < 0) { warn('Unterminated raw string.',start,source.length); break; }
      i = end + close.length; tokens.push({ type:'string', start, end:i, value:source.slice(body, end), raw:true, delimiter:raw[1], supported:raw[0].startsWith('R"') }); continue;
    }
    const prefix = source.slice(i).match(/^(?:u8|u|U|L)?["']/);
    if (prefix) {
      const quote = prefix[0].at(-1); i += prefix[0].length;
      let value = '', supported = prefix[0] === '"', closed = false;
      while (i < source.length) {
        const ch = source[i++];
        if (ch === quote) { closed = true; break; }
        if (ch === '\n' || ch === '\r') { supported = false; break; }
        if (ch !== '\\') { value += ch; continue; }
        const esc = source[i++], simple = { n:'\n', r:'\r', t:'\t', b:'\b', f:'\f', v:'\v', a:'\x07', '\\':'\\', '"':'"', "'":"'", '?':'?' };
        if (Object.hasOwn(simple, esc)) value += simple[esc];
        else if (esc === '\n') {} else if (esc === '\r' && source[i] === '\n') i++;
        else if (/[0-7]/.test(esc || '')) { let digits = esc; while (digits.length < 3 && /[0-7]/.test(source[i] || '')) digits += source[i++]; const n = parseInt(digits, 8); if (n > 127 || n === 0) supported = false; value += String.fromCharCode(n); }
        else if (esc === 'x') { let digits = ''; while (/[0-9a-fA-F]/.test(source[i] || '')) digits += source[i++]; const n = parseInt(digits, 16); if (!digits || n > 127 || n === 0) supported = false; value += String.fromCharCode(n || 0); }
        else supported = false;
      }
      if (!closed) warn('Unterminated string or character literal.',start,i);
      tokens.push({ type:quote === '"' ? 'string' : 'character', start, end:i, value, raw:false, supported:closed && supported }); continue;
    }
    const identifier = source.slice(i).match(/^[A-Za-z_][A-Za-z_0-9]*/);
    if (identifier) { i += identifier[0].length; tokens.push({ type:'id', value:identifier[0], start, end:i }); continue; }
    i++; tokens.push({ type:'punct', value:c, start, end:i });
  }
  const splice=/\\\r?\n/.exec(source);if(splice)warn('C++ line splicing is not analyzed; resource editing is disabled.',splice.index,splice.index+splice[0].length);
  return { tokens, warnings, warningRanges, conditional, comments, directives };
}
// Shared non-executing tokenization for source-backed Arduino projections.
export const lexArduinoSource = lex;
const val = (tokens, i) => ['id', 'punct'].includes(tokens[i]?.type) ? tokens[i].value : undefined;
function closing(tokens, start) {
  const pairs = { '(':')', '[':']', '{':'}' }, stack = [];
  for (let i = start; i < tokens.length; i++) {
    if (tokens[i].type !== 'punct') continue;
    const v = val(tokens, i);
    if (pairs[v]) stack.push(pairs[v]);
    else if (v === ')' || v === ']' || v === '}') { if (stack.pop() !== v) return -1; if (!stack.length) return i; }
  }
  return -1;
}
function args(tokens, begin, end) {
  const result = []; let from = begin;
  for (let i = begin; i < end; i++) {
    if (tokens[i].type === 'punct' && ['(', '[', '{'].includes(val(tokens, i))) { i = closing(tokens, i); if (i < 0 || i >= end) return []; }
    else if (tokens[i].type === 'punct' && val(tokens, i) === ',') { result.push(tokens.slice(from, i)); from = i + 1; }
  }
  result.push(tokens.slice(from, end)); return result;
}
function isHtml(text) { return /<!doctype\s+html\b|<html(?:\s|>)|<(?:body|head)(?:\s|>)/i.test(text); }

export function hasLegacyArduinoBlocks(source) {
  return lex(source).comments.some(comment => /^\/\*\s*@nodevision-arduino-blocks\b/.test(comment));
}

// Used by the metadata parser so marker-like text inside C++ literals stays inert.
export function maskArduinoStringLiterals(source) {
  const { tokens } = lex(source); let result = '', offset = 0;
  for (const token of tokens) if (token.type === 'string' || token.type === 'character') {
    result += source.slice(offset, token.start) + source.slice(token.start, token.end).replace(/[^\r\n]/g, ' '); offset = token.end;
  }
  return result + source.slice(offset);
}

export function recognizeArduinoWebpages(source) {
  if (typeof source !== 'string') throw Error('Firmware source must be text.');
  const { tokens:t, warnings, conditional } = lex(source), resources = [], servers = new Set(), handlers = new Map();
  const depths = []; let nesting = 0;
  for (let i = 0; i < t.length; i++) {
    depths[i] = nesting;
    if (t[i].type === 'punct' && t[i].value === '{') nesting++;
    if (t[i].type === 'punct' && t[i].value === '}') { nesting--; if (nesting < 0) warnings.push('Unbalanced C++ braces.'); }
  }
  if (nesting !== 0) warnings.push('Unbalanced C++ braces.');
  // Recognize static char arrays or pointers with only a sequence of string literals as initializer.
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i].type === 'punct' && val(t, i) === '{') { depth++; continue; }
    if (t[i].type === 'punct' && val(t, i) === '}') { depth--; continue; }
    if (depth !== 0) continue;
    if (val(t, i) === 'WebServer' && t[i + 1]?.type === 'id') servers.add(val(t, i + 1));
    if (val(t, i) !== 'char') continue;
    let j = i + 1; while (['*', 'const'].includes(val(t, j))) j++;
    if (t[j]?.type !== 'id') continue;
    const name = val(t, j++);
    if (val(t, j) === '[') { j = closing(t, j); if (j < 0) continue; j++; }
    while (['PROGMEM', 'const'].includes(val(t, j))) j++;
    if (val(t, j++) !== '=') continue;
    const literals = []; while (t[j]?.type === 'string') literals.push(t[j++]);
    if (!literals.length || val(t, j) !== ';') continue;
    const html = literals.map(item => item.value).join(''); if (!isHtml(html)) continue;
    resources.push({ name, html, ranges:literals.map(({start,end}) => ({start,end})), literals, routes:[], editable:!conditional && !warnings.length && literals.every(item => item.supported) });
  }
  // Index simple named function definitions. Calls in their body can be tied to routes using that function name.
  for (let i = 0; i < t.length - 3; i++) {
    if (depths[i] !== 0 || val(t, i) !== 'void' || t[i + 1]?.type !== 'id' || val(t, i + 2) !== '(') continue;
    const end = closing(t, i + 2); if (end < 0 || val(t, end + 1) !== '{') continue;
    const bodyEnd = closing(t, end + 1), name = val(t, i + 1);
    if (bodyEnd >= 0) handlers.set(name, handlers.has(name) ? null : [end + 2, bodyEnd]);
  }
  function sends(begin, end, server) {
    const found = [];
    for (let i = begin; i < end - 3; i++) {
      if (val(t, i) !== server || val(t, i + 1) !== '.' || !['send', 'send_P'].includes(val(t, i + 2)) || val(t, i + 3) !== '(') continue;
      const stop = closing(t, i + 3); if (stop < 0 || stop > end) continue;
      const parts = args(t, i + 4, stop), mime = parts[1], data = parts[2];
      if (mime?.length !== 1 || mime[0].type !== 'string' || mime[0].value.toLowerCase() !== 'text/html') continue;
      if (data?.length === 1 && data[0].type === 'id') found.push(data[0].value);
      else warnings.push(`Dynamic or unsupported HTML response on ${server}.`);
    }
    return found;
  }
  for (let i = 0; i < t.length - 3; i++) {
    const server = val(t, i);
    if (!servers.has(server) || val(t, i + 1) !== '.' || val(t, i + 2) !== 'on' || val(t, i + 3) !== '(') continue;
    const end = closing(t, i + 3); if (end < 0) continue;
    const parts = args(t, i + 4, end), route = parts[0]?.length === 1 && parts[0][0].type === 'string' ? parts[0][0].value : null;
    const handler = parts.at(-1) || []; let names = [], handlerName = null;
    if (handler.length === 1 && handler[0].type === 'id') {
      handlerName = handler[0].value; const range = handlers.get(handlerName); if (range) names = sends(range[0], range[1], server);
    } else if (handler[0]?.value === '[') {
      handlerName = 'lambda'; const from = t.indexOf(handler[0]); names = sends(from, from + handler.length, server);
    }
    if (!names.length) warnings.push(`Route ${route ?? '(dynamic)'} has no statically recognized HTML resource.`);
    for (const name of names) {
      const matches = resources.filter(item => item.name === name);
      if (matches.length === 1) matches[0].routes.push({ route, server, handler:handlerName });
      else warnings.push(`HTML resource ${name} is missing or ambiguous.`);
    }
    i = end;
  }
  if (conditional) warnings.push('Conditional preprocessing may change the sketch; resource editing is disabled.');
  for (const resource of resources) if (resources.filter(other => other.name === resource.name).length !== 1) resource.editable = false;
  return { resources, warnings };
}

function quote(text) {
  let result = '"';
  for (const ch of text) {
    const n = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') result += '\\' + ch;
    else if (ch === '\n') result += '\\n'; else if (ch === '\r') result += '\\r'; else if (ch === '\t') result += '\\t';
    else if (n < 32 || n === 127) result += '\\' + n.toString(8).padStart(3, '0'); else result += ch;
  }
  return result + '"';
}
export function writeArduinoWebpage(source, name, html) {
  if (typeof html !== 'string' || html.length > 262144 || html.includes('\0')) throw Error('Webpage source must be text without NUL characters and at most 262144 characters.');
  const page = recognizeArduinoWebpages(source).resources.find(item => item.name === name);
  if (!page || !page.editable) throw Error('The resource is missing, ambiguous or unsafe to edit.');
  if (page.html === html) return source;
  const first = page.literals[0]; let replacement = quote(html);
  if (first.raw) {
    let delimiter = first.delimiter;
    if (html.includes(')' + delimiter + '"')) {
      let n = 0; do { delimiter = 'NV' + n++; } while (html.includes(')' + delimiter + '"') && n < 100000);
      if (html.includes(')' + delimiter + '"')) throw Error('Unable to find a safe raw-string delimiter.');
    }
    replacement = `R"${delimiter}(${html})${delimiter}"`;
  }
  let result = source;
  for (let i = page.literals.length - 1; i >= 0; i--) {
    const token = page.literals[i]; result = result.slice(0, token.start) + (i ? '""' : replacement) + result.slice(token.end);
  }
  return result;
}

// A mapped edit must fit entirely within one literal. This keeps adjacent
// literals, comments, escapes and surrounding firmware byte-for-byte intact.
export function replaceStaticArduinoRange(source, name, start, end, previous, next, anchor = '') {
  const matches = recognizeArduinoWebpages(source).resources.filter(item => item.name === name);
  const page = matches.length === 1 ? matches[0] : null;
  if (!page?.editable) throw Error('The resource is missing, ambiguous or unsafe to edit.');
  if (typeof next !== 'string' || next.length > 262144 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(next)) throw Error('The replacement contains unsupported characters or is too long.');
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || page.html.slice(start, end) !== previous) throw Error('The webpage changed; select the source element again.');
  if (start === end && (!anchor || !page.html.startsWith(anchor, start))) throw Error('The insertion point changed; select the page again.');
  if (start !== end) {
    let virtualStart = 0;
    const fragments = page.literals.map(token => {
      const fragment = { ...token, text:token.value, rawString:token.raw, raw:source.slice(token.start,token.end), virtualStart, virtualEnd:virtualStart+token.value.length };
      virtualStart = fragment.virtualEnd; return fragment;
    });
    return replaceLiteralFragmentsRange(source, fragments, start, end, next);
  }
  let offset = 0;
  for (const token of page.literals) {
    const limit = offset + token.value.length;
    if (start >= offset && end <= limit && (start !== end || start < limit)) {
      return replaceLiteralRange(source, { ...token, text:token.value, rawString:token.raw, raw:source.slice(token.start, token.end) }, start-offset, end-offset, next);
    }
    offset = limit;
  }
  throw Error('The selected HTML crosses string literals and cannot be edited safely.');
}

// Insert a static page only when the surrounding Arduino integration can be
// established without guessing at macros, overloads, routes or server setup.
export function insertArduinoWebpage(source, { name = 'devicePage', route = '/', title = 'Device', port = 80, server = 'server', network = 'existing' } = {}) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(server) || name === server) throw Error('Page and server names must be distinct C++ identifiers.');
  const reserved = /^(?:alignas|alignof|asm|auto|bool|break|case|catch|char|class|const|constexpr|continue|default|delete|do|double|else|enum|explicit|extern|false|float|for|friend|goto|if|inline|int|long|namespace|new|operator|private|protected|public|return|short|signed|sizeof|static|struct|switch|template|this|throw|true|try|typedef|typename|union|unsigned|using|virtual|void|volatile|while|__.*|_[A-Z].*)$/;
  if (reserved.test(name) || reserved.test(server)) throw Error('Use non-reserved C++ identifiers for the page and server.');
  if (!/^\/[A-Za-z0-9_./~-]*$/.test(route) || route.includes('..')) throw Error('Use a simple absolute HTTP route.');
  port = Number(port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Server port must be between 1 and 65535.');
  if (!['existing', 'wokwi'].includes(network)) throw Error('Choose an existing network configuration or explicit Wokwi development networking.');
  if (!String(title).trim() || String(title).length > 200 || /[\x00-\x1f]/.test(title)) throw Error('Page title must be a short, single-line text.');
  const parsed = lex(source), t = parsed.tokens;
  if (parsed.conditional || parsed.warnings.length || parsed.directives.some(line => /^\s*#\s*(?!include\b|pragma\b)\w+/.test(line))) throw Error('Conditional preprocessing, macros or malformed source prevent safe automatic integration.');
  if (parsed.directives.some(line => /^\s*#\s*include\b/.test(line) && !/^\s*#\s*include\s*(?:<[^>\n]+>|"[^"\n]+")\s*(?:\/\/[^\n]*)?(?:\r?\n)?$/.test(line))) throw Error('A non-literal include prevents safe automatic integration.');
  let depth = 0; const functions = new Map(), declarations = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i].type === 'punct' && val(t, i) === '{') depth++;
    else if (t[i].type === 'punct' && val(t, i) === '}') { depth--; if (depth < 0) throw Error('Unbalanced source braces.'); }
    if (depth === 0 && val(t, i) === 'void' && ['setup', 'loop'].includes(val(t, i + 1)) && val(t, i + 2) === '(' && val(t, i + 3) === ')' && val(t, i + 4) === '{') {
      const end = closing(t, i + 4), key = val(t, i + 1);
      if (end < 0 || functions.has(key)) throw Error(`Cannot safely identify a single ${key} function.`);
      functions.set(key, { start:t[i].start, open:t[i + 4].end, close:t[end].start });
    }
    if (depth === 0 && val(t, i) === 'WebServer') {
      const end = closing(t, i + 2);
      if (t[i + 1]?.type !== 'id' || val(t, i + 2) !== '(' || end < 0 || val(t, end + 1) !== ';') throw Error('Unsupported WebServer declaration; integrate the page manually.');
      const declarationPort = source.slice(t[i + 2].end, t[end].start).trim();
      if (!/^\d+$/.test(declarationPort)) throw Error('The existing server port is not a literal; integrate the page manually.');
      declarations.push({ name:val(t, i + 1), port:Number(declarationPort), start:t[i].start });
    }
  }
  if (depth !== 0 || !functions.has('setup') || !functions.has('loop')) throw Error('A single ordinary void setup() and void loop() are required.');
  if (t.some(token => token.type === 'id' && token.value === name)) throw Error('The webpage name is already used in this sketch.');
  if (declarations.length > 1) throw Error('Multiple web servers require manual integration.');
  const existing = declarations[0];
  if (existing && (existing.name !== server || existing.port !== port)) throw Error('The selected server name or port does not match the existing WebServer declaration.');
  if (!existing && t.some(token => token.type === 'id' && token.value === server)) throw Error('The selected server identifier is already in use.');
  const calls = (object, method) => t.flatMap((token, i) => val(t, i) === object && val(t, i + 1) === '.' && val(t, i + 2) === method && val(t, i + 3) === '(' ? [i] : []);
  const wifi = calls('WiFi', 'begin');
  if (!wifi.length && network === 'existing') throw Error('No existing WiFi.begin call was recognized. Configure networking first or explicitly select Wokwi development networking.');
  if (wifi.length && network === 'wokwi') throw Error('Wi-Fi initialization already exists; choose the existing network configuration.');
  const setup = functions.get('setup'), loop = functions.get('loop');
  if (existing && existing.start > Math.min(setup.start,loop.start)) throw Error('The existing web server is declared after an Arduino entry point; integrate the page manually.');
  if (t.some(token => token.type === 'id' && token.value === 'return' && token.start >= setup.open && token.start < setup.close)) throw Error('A return in setup may bypass server initialization; integrate the page manually.');
  function topLevelIn(fn, index) {
    const position = t[index].start;
    if (position < fn.open || position > fn.close) return false;
    let nesting = 0;
    for (const token of t) {
      if (token.start < fn.open) continue;
      if (token.start >= position) break;
      if (token.type === 'punct' && token.value === '{') nesting++;
      if (token.type === 'punct' && token.value === '}') nesting--;
    }
    // Exclude brace-free conditionals such as `if (ready) server.begin()`.
    return nesting === 0 && ['{', '}', ';'].includes(val(t, index - 1));
  }
  if (wifi.length && (wifi.length !== 1 || !topLevelIn(setup, wifi[0]))) throw Error('Cannot safely identify unconditional Wi-Fi initialization in setup.');
  for (const i of calls(server, 'on')) {
    const arg = t[i + 4];
    if (arg?.type !== 'string' || !arg.supported || ![',', ')'].includes(val(t, i + 5))) throw Error('An existing route is dynamic or unsupported; check route conflicts manually.');
    if (arg.value === route) throw Error('The requested HTTP route already exists.');
  }
  const existingCall = (method, fn) => {
    const matches = calls(server, method);
    if (matches.length > 1 || matches.some(i => !topLevelIn(fn, i) || val(t, i + 4) !== ')' || val(t, i + 5) !== ';')) throw Error(`Cannot safely determine where ${server}.${method} runs.`);
    return matches.length > 0;
  };
  const beginExists = existingCall('begin', setup), handleExists = existingCall('handleClient', loop);
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pageTitle = escapeHtml(title);
  const html = `<!doctype html>${nl}<html><head><meta charset="utf-8"><title>${pageTitle}</title></head><body><h1>${pageTitle}</h1></body></html>${nl}`;
  const hasHeader = header => parsed.directives.some(line => new RegExp(`^\\s*#\\s*include\\s*[<"]${header}\\.h[>"]`).test(line));
  const headers = (!hasHeader('WebServer') ? `#include <WebServer.h>${nl}` : '') + (!wifi.length && !hasHeader('WiFi') ? `#include <WiFi.h>${nl}` : '');
  const globals = `${existing ? '' : `WebServer ${server}(${port});${nl}`}const char ${name}[] = R"NV_PAGE(${html})NV_PAGE";${nl}${nl}`;
  const setupText = `${nl}${!wifi.length ? `  WiFi.begin("Wokwi-GUEST", "", 6);${nl}` : ''}  ${server}.on("${route}", []() { ${server}.send(200, "text/html", ${name}); });${nl}${beginExists ? '' : `  ${server}.begin();${nl}`}`;
  const loopText = handleExists ? '' : `${nl}  ${server}.handleClient();${nl}`;
  const registrationAt = beginExists ? t[calls(server, 'begin')[0]].start : setup.close;
  const edits = [{ at:0, text:headers, order:1 }, { at:Math.min(setup.start,loop.start), text:globals, order:0 }, { at:registrationAt, text:setupText, order:0 }, { at:loop.close, text:loopText, order:0 }].sort((a, b) => b.at - a.at || a.order - b.order);
  let result = source;
  for (const edit of edits) result = result.slice(0, edit.at) + edit.text + result.slice(edit.at);
  return result;
}

// Identify only direct, literal GPIO calls and simple setup/server integration.
// Ambiguous calls are rejected rather than guessed at or silently rewritten.
export function inspectArduinoWebController(source, model, server, procedural = {references:[],writes:[]}) {
  const parsed = lex(source), t = parsed.tokens;
  if (parsed.conditional || parsed.warnings.length || parsed.directives.some(line => /^\s*#\s*(?!include\b|pragma\b)\w+/.test(line))) throw Error('Conditional compilation, macros or malformed source prevent safe firmware integration.');
  const functions = new Map(); let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (depth === 0 && val(t, i) === 'void' && ['setup','loop'].includes(val(t, i + 1)) && val(t, i + 2) === '(' && val(t, i + 3) === ')' && val(t, i + 4) === '{') {
      const end = closing(t, i + 4), name = val(t, i + 1);
      if (end < 0 || functions.has(name)) throw Error(`Cannot identify a unique ${name} function.`);
      functions.set(name, { start:t[i].start, open:t[i + 4].end, close:t[end].start });
    }
    if (val(t, i) === '{') depth++;
    if (val(t, i) === '}') depth--;
    if (depth < 0) throw Error('Unbalanced source braces.');
  }
  if (depth !== 0 || !functions.has('setup') || !functions.has('loop')) throw Error('A single ordinary void setup() and void loop() are required.');
  const setup = functions.get('setup'), loop = functions.get('loop');
  if (t.some(token => token.type === 'id' && token.value === 'return' && token.start >= setup.open && token.start < setup.close)) throw Error('A return in setup may bypass the generated controller.');
  const declarations = t.filter((token, i) => token.type === 'id' && token.value === 'WebServer' && val(t, i + 1) === server);
  if (declarations.length !== 1 || declarations[0].start > Math.min(setup.start,loop.start)) throw Error('A single compatible WebServer declaration before the Arduino entry points is required.');
  if (t.some(token => token.type === 'id' && token.value.startsWith('nv_fw_'))) throw Error('The sketch already uses a reserved nv_fw_ identifier.');
  for (const variable of model.variables) if (t.some(token => token.type === 'id' && token.value === variable.name && !procedural.references.some(ref=>ref.id===variable.id && ref.start===token.start && ref.end===token.end))) throw Error(`The firmware variable ${variable.name} conflicts with handwritten source.`);
  const outputPins = new Set(model.pins.filter(pin => pin.direction === 'output').map(pin => pin.gpio));
  const graphOutputPins = new Set((model.blocks || []).filter(block=>block.type==='digitalWrite').map(block=>model.pins.find(pin=>pin.name===block.pin)?.gpio));
  function collectEventWrites(nodes) {
    for (const node of nodes || []) {
      if (node.type==='digitalWrite') graphOutputPins.add(Number(node.args[0].text));
      collectEventWrites(node.body); collectEventWrites(node.elseBody);
    }
  }
  if (model.version===4) for (const event of model.entryPoints) collectEventWrites(event.body);
  const conflicts = [], configured = new Set(), serverCalls = { begin:[], handleClient:[] };
  const directIn = (fn, index) => {
    const position = t[index].start;
    if (position < fn.open || position > fn.close || !['{','}',';'].includes(val(t, index - 1))) return false;
    let nesting = 0;
    for (const token of t) {
      if (token.start < fn.open) continue;
      if (token.start >= position) break;
      if (val([token], 0) === '{') nesting++;
      if (val([token], 0) === '}') nesting--;
    }
    return nesting === 0;
  };
  for (let i = 0; i < t.length; i++) {
    const name = val(t, i);
    if (name === server && val(t, i + 1) === '.' && val(t, i + 3) === '(') {
      const method = val(t, i + 2), end = closing(t, i + 3);
      if (Object.hasOwn(serverCalls, method)) serverCalls[method].push(i);
      if (method === 'collectHeaders') throw Error('Existing collectHeaders calls require manual integration.');
      if (method === 'on') {
        if (end < 0) throw Error('Malformed web route.');
        const routeArgs = args(t, i + 4, end), first = routeArgs[0];
        if (first?.length !== 1 || first[0].type !== 'string' || !first[0].supported) throw Error('A dynamic web route prevents safe endpoint integration.');
        if (['/__nodevision/state','/__nodevision/action'].includes(first[0].value)) throw Error('A generated endpoint route is already in use.');
      }
    }
    if (!['digitalWrite','pinMode'].includes(name) || val(t, i + 1) !== '(') continue;
    const end = closing(t, i + 1), parts = end < 0 ? [] : args(t, i + 2, end);
    const pinText = parts[0]?.map(token => source.slice(token.start, token.end)).join('');
    if (!/^\d+$/.test(pinText || '')) throw Error(`A dynamic ${name} pin prevents safe controller integration.`);
    const pin = Number(pinText);
    if (!outputPins.has(pin)) continue;
    const value = parts[1]?.length === 1 ? val(parts[1], 0) : null;
    if (name === 'pinMode') {
      if (value !== 'OUTPUT' || !directIn(setup, i) || configured.has(pin)) throw Error(`GPIO ${pin} has an incompatible pinMode declaration.`);
      configured.add(pin);
    } else {
      const simple = ['HIGH','LOW'].includes(value) && val(t, end + 1) === ';' && ['{','}',';'].includes(val(t, i - 1));
      const finish=t[end + 1]?.end || t[end]?.end;
      const supported=!graphOutputPins.has(pin) && procedural.writes.some(write=>write.pin===pin && write.start===t[i].start && write.end===finish);
      if (!supported) conflicts.push({ pin, start:t[i].start, end:finish, text:source.slice(t[i].start,finish), removable:simple });
    }
  }
  for (const [method, fn] of [['begin', setup], ['handleClient', loop]]) {
    const calls = serverCalls[method];
    if (calls.length !== 1 || !directIn(fn, calls[0]) || val(t, calls[0] + 4) !== ')' || val(t, calls[0] + 5) !== ';') throw Error(`A single unconditional ${server}.${method}() call is required in ${method === 'begin' ? 'setup' : 'loop'}.`);
  }
  return { setup, loop, conflicts, configured:[...configured] };
}
