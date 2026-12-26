import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeArduinoWebpages, writeArduinoWebpage, hasLegacyArduinoBlocks } from './ArduinoWebResources.mjs';

const sketch = `#include <WebServer.h>
WebServer server(80);
// const char fake[] = "<html>comment</html>";
const char homePage[] PROGMEM = R"HTML(<!DOCTYPE html><html><body>Home</body></html>)HTML";
const char settingsPage[] = "<html>" /* keep */ "<body>Settings\\n</body></html>";
void home() { server.send_P(200, "text/html", homePage); }
void setup() {
 server.on("/", HTTP_GET, home);
 server.on("/also", [](){ server.send(200, "text/html", homePage); });
 server.on("/settings", HTTP_GET, [](){ server.send(200, "text/html", settingsPage); });
 server.on("/dynamic", [](){ server.send(200, "text/html", String("<html>") + value); });
}`;

test('recognizes static resources, named and lambda handlers and shared routes', () => {
  const { resources, warnings } = recognizeArduinoWebpages(sketch);
  assert.deepEqual(resources.map(p => p.name), ['homePage', 'settingsPage']);
  assert.deepEqual(resources[0].routes.map(r => [r.route, r.server, r.handler]), [['/', 'server', 'home'], ['/also', 'server', 'lambda']]);
  assert.equal(resources[1].routes[0].route, '/settings');
  assert.equal(resources[1].html, '<html><body>Settings\n</body></html>');
  assert.ok(warnings.some(w => w.includes('Dynamic')));
});

test('writes only string tokens and retains comments, source and raw delimiter unless unsafe', () => {
  const html = '<html><body>Changed )HTML"</body></html>';
  const changed = writeArduinoWebpage(sketch, 'homePage', html);
  assert.equal(recognizeArduinoWebpages(changed).resources[0].html, html);
  assert.match(changed, /R"NV0\(/);
  const old = recognizeArduinoWebpages(sketch).resources[0].ranges[0];
  const next = recognizeArduinoWebpages(changed).resources[0].ranges[0];
  assert.equal(changed.slice(0, next.start), sketch.slice(0, old.start));
  assert.equal(changed.slice(next.end), sketch.slice(old.end));
  const settings = writeArduinoWebpage(sketch, 'settingsPage', '<html>"\\\nNew</html>');
  assert.match(settings, /\/\* keep \*\//);
  assert.equal(recognizeArduinoWebpages(settings).resources[1].html, '<html>"\\\nNew</html>');
});

test('does not execute preprocessor or edit ambiguous or unsupported resources', () => {
  const conditional = '#if FEATURE\n' + sketch + '\n#endif';
  assert.equal(recognizeArduinoWebpages(conditional).resources[0].editable, false);
  assert.throws(() => writeArduinoWebpage(conditional, 'homePage', '<html>x</html>'));
  const duplicate = sketch + '\nconst char homePage[] = "<html>other</html>";';
  assert.throws(() => writeArduinoWebpage(duplicate, 'homePage', '<html>x</html>'));
  assert.equal(recognizeArduinoWebpages('// server.on("/", []{}); <html>\nconst char *s = "not html";').resources.length, 0);
});

test('ignores local lookalikes and refuses editing when C++ line splicing changes lexical meaning', () => {
  const local = `WebServer server(80); void f() { const char fake[] = "<html>local</html>"; }`;
  assert.equal(recognizeArduinoWebpages(local).resources.length, 0);
  const spliced = sketch + '\n// continued \\\nconst char misleading[] = "<html>hidden</html>";';
  assert.ok(recognizeArduinoWebpages(spliced).resources.every(page => !page.editable));
  assert.throws(() => writeArduinoWebpage(spliced, 'homePage', '<html>next</html>'));
});

test('marker-looking literal text does not impersonate IoT metadata', async () => {
  const { readIoTDocument } = await import('./IoTDocument.mjs');
  const { readIoTPage } = await import('./IoTPageSource.mjs');
  const source = 'const char webpage[] = R"HTML(<html>\n// @nodevision-iot-v1 e30=\n// @nodevision-iot-page main\n</html>)HTML";';
  assert.equal(readIoTDocument(source).present, false);
  assert.equal(readIoTPage(source).present, false);
});


test('legacy Blockly markers are recognized only in block comments', () => {
  assert.equal(hasLegacyArduinoBlocks('/* @nodevision-arduino-blocks abc */'), true);
  assert.equal(hasLegacyArduinoBlocks('const char page[] = R"( /* @nodevision-arduino-blocks abc */ )";'), false);
  assert.equal(hasLegacyArduinoBlocks('// /* @nodevision-arduino-blocks abc */'), false);
});

test('GPIO 5 can be declared as the requested digital output', async () => {
  const { validateIoTDocument } = await import('./IoTDocument.mjs');
  const model = { version:1, board:'esp32-dev-module', pins:[{ name:'LED', gpio:5, direction:'output' }] };
  assert.equal(validateIoTDocument(model), model);
});
