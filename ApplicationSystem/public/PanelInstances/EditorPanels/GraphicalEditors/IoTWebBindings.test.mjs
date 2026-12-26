import test from 'node:test';
import assert from 'node:assert/strict';
import { iotWebBindingDiagnostics } from './IoTWebBindings.mjs';
import { writeIoTPage } from './IoTPageSource.mjs';
const model = { widgets:[{ id:'button1', type:'button', label:'Toggle', variable:null }, { id:'display1', type:'display', label:'Status', variable:'v1' }] };
test('bound webpage elements must exist exactly once with the expected type', () => {
  const page = '<html><body><button data-nv-iot-widget="button1">Toggle</button><span data-nv-iot-widget="display1">OFF</span></body></html>';
  assert.deepEqual(iotWebBindingDiagnostics(writeIoTPage('', page), model), []);
  assert.match(iotWebBindingDiagnostics(writeIoTPage('', page.replace('button1', 'gone')), model).join(' '), /missing/);
  assert.match(iotWebBindingDiagnostics(writeIoTPage('', page.replace('</body>', '<button data-nv-iot-widget="button1">Again</button></body>')), model).join(' '), /duplicated/);
  assert.match(iotWebBindingDiagnostics(writeIoTPage('', page.replace('<button', '<span').replace('</button>', '</span>')), model).join(' '), /wrong type/);
});
