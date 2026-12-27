import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { insertArduinoWebpage, recognizeArduinoWebpages } from './ArduinoWebResources.mjs';

const sketch = `#include <WiFi.h>\nvoid setup() {\n  // Retain this comment.\n  WiFi.begin("Wokwi-GUEST", "", 6);\n}\nvoid loop() {\n  delay(100);\n}\n`;

test('inserts a recognized page without changing existing Wi-Fi or handwritten logic', () => {
  const out = insertArduinoWebpage(sketch, { name:'controlPage', route:'/control', title:'LED & status', server:'server', port:80, network:'existing' });
  assert.equal((out.match(/WiFi\.begin/g) || []).length, 1);
  assert.match(out, /\/\/ Retain this comment\./);
  assert.match(out, /delay\(100\);/);
  assert.match(out, /LED &amp; status/);
  assert.match(out, /WebServer server\(80\);/);
  assert.match(out, /server\.begin\(\);/);
  assert.match(out, /server\.handleClient\(\);/);
  const pages = recognizeArduinoWebpages(out);
  assert.equal(pages.resources.find(page => page.name === 'controlPage')?.routes[0]?.route, '/control');
});

test('reuses a compatible server and rejects conflicting or ambiguous source', () => {
  const withServer = `#include <WebServer.h>\nWebServer server(80);\n${sketch.replace('}', 'server.begin();\n}').replace('delay(100);', 'server.handleClient();')}`;
  const out = insertArduinoWebpage(withServer, { network:'existing' });
  assert.equal((out.match(/WebServer server\(80\)/g) || []).length, 1);
  assert.equal((out.match(/server\.begin\(\)/g) || []).length, 1);
  assert.equal((out.match(/server\.handleClient\(\)/g) || []).length, 1);
  assert.ok(out.indexOf('server.on(') < out.indexOf('server.begin()'));
  assert.throws(() => insertArduinoWebpage(out, { name:'other', network:'existing' }), /route already exists/);
  assert.throws(() => insertArduinoWebpage(withServer, { port:81 }), /does not match/);
  assert.throws(() => insertArduinoWebpage('#if BOARD\n' + sketch + '#endif\n'), /Conditional/);
  assert.throws(() => insertArduinoWebpage(sketch.replace('void loop()', 'void loop(int n)')), /void loop/);
  assert.throws(() => insertArduinoWebpage(sketch.replace('WiFi.begin("Wokwi-GUEST", "", 6);', '')), /No existing WiFi/);
});

test('Wokwi networking is opt-in and inserted after headers on a bare sketch', () => {
  const out = insertArduinoWebpage('void setup() {}\nvoid loop() {}\n', { network:'wokwi' });
  assert.ok(out.indexOf('#include <WebServer.h>') < out.indexOf('WebServer server'));
  assert.match(out, /WiFi\.begin\("Wokwi-GUEST", "", 6\);/);
  assert.equal(recognizeArduinoWebpages(out).resources.length, 1);
  assert.throws(() => insertArduinoWebpage(sketch, { network:'wokwi' }), /already exists/);
});

test('server declarations precede loop even when loop comes before setup', () => {
  const out=insertArduinoWebpage('void loop() {}\nvoid setup() {}\n',{network:'wokwi'});
  assert.ok(out.indexOf('WebServer server(80);')<out.indexOf('void loop()'));
  assert.ok(out.indexOf('const char devicePage')<out.indexOf('void loop()'));
});

test('the handwritten Wi-Fi acceptance sketch acquires a page without replacing its statements', () => {
  const input = readFileSync(new URL('../../../../../scripts/fixtures/arduino-acceptance/WiFiConnection/WiFiConnection.ino', import.meta.url), 'utf8');
  const out = insertArduinoWebpage(input, { name:'ledPage', route:'/led', title:'LED Control' });
  for (const line of input.split('\n').map(line => line.trim()).filter(line => line && line !== '}' && line !== 'void setup() {' && line !== 'void loop() {')) {
    assert.ok(out.includes(line), `retains ${line}`);
  }
  assert.equal((out.match(/WiFi\.begin/g) || []).length, 1);
  assert.equal(recognizeArduinoWebpages(out).resources[0].routes[0].route, '/led');
});
