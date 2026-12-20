import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveExtension } from './LoadModuleMap.mjs';
import { parseModuleMapCsv } from '../../ModuleMapLoader.mjs';
import { iotFileType } from '../../IoTFileType.mjs';

test('compound IoT extensions resolve before conventional C++ and Arduino files', async () => {
  const map = parseModuleMapCsv(await readFile(new URL('../../ModuleMap.csv', import.meta.url), 'utf8'));
  for (const [path, ext, editor] of [
    ['LED.nodevision.iot.ino', 'nodevision.iot.ino', 'IoTFirmwareEditor.mjs'],
    ['LED.NODEVISION.IOT.CPP', 'nodevision.iot.cpp', 'IoTFirmwareEditor.mjs'],
    ['LED.ino', 'ino', 'ArduinoBlocksEditor.mjs'],
    ['LED.cpp', 'cpp', 'TextFamilyEditor.mjs'],
  ]) {
    assert.equal(resolveExtension(path), ext);
    assert.equal(map[ext].editor, editor);
    assert.equal(Boolean(iotFileType(path)), ext.startsWith('nodevision.iot.'));
  }
});
