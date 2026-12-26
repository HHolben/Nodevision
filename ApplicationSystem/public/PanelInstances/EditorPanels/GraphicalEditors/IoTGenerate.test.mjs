import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateIoTGpioCode, prepareIoTGpioGeneration } from './IoTGenerate.mjs';
import { readIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { writeIoTPage } from './IoTPageSource.mjs';

const digest = async bytes => createHash('sha256').update(bytes).digest('hex');
const model = () => ({ version:2, board:'esp32-dev-module', pins:[{ name:'statusLED', gpio:18, direction:'output' }],
  variables:[{ id:'v1', name:'ledEnabled', initial:false, access:'readwrite' }], widgets:[],
  blocks:[{ id:'block-1', type:'variableChanged', x:1, y:2, variable:'v1', pin:null }, { id:'b2', type:'digitalWrite', x:3, y:4, variable:null, pin:'statusLED' }],
  connections:[{ from:'block-1', fromPort:'exec', to:'b2', toPort:'exec' }, { from:'block-1', fromPort:'value', to:'b2', toPort:'value' }] });

test('generated region is deterministic and detects manual changes', async () => {
  const document = model();
  const source = writeIoTPage(writeIoTDocument('', document), '<h1>Page</h1>');
  const first = await prepareIoTGpioGeneration(source, document, digest);
  assert.equal(first.conflict, false); assert.deepEqual(readIoTDocument(first.source).model, document);
  assert.equal((await prepareIoTGpioGeneration(first.source, document, digest)).source, first.source);
  const changed = first.source.replace('digitalWrite(18, LOW)', 'digitalWrite(18, HIGH)');
  assert.equal((await prepareIoTGpioGeneration(changed, document, digest)).conflict, true);
  await assert.rejects(() => prepareIoTGpioGeneration('// handwritten\n' + source, document, digest), /handwritten source/);
  await assert.rejects(() => prepareIoTGpioGeneration(source + '// @nodevision-iot-generated-v2 begin\n', document, digest), /Malformed/);
});

test('GPIO-only generated code compiles and follows a Boolean event in a host fixture', t => {
  if (spawnSync('g++', ['--version']).error?.code === 'ENOENT') return t.skip('g++ unavailable');
  const directory = mkdtempSync(join(tmpdir(), 'nv-iot-generated-'));
  try {
    writeFileSync(join(directory, 'Arduino.h'), '#pragma once\n#define OUTPUT 1\n#define INPUT 0\n#define HIGH 1\n#define LOW 0\nextern int pinValue;\ninline void pinMode(int,int) {}\ninline void digitalWrite(int,int value) { pinValue=value; }\n');
    writeFileSync(join(directory, 'test.cpp'), generateIoTGpioCode(model()) + '\nint pinValue=-1; int main(){ setup(); if(pinValue!=0)return 1; ledEnabled=true; loop(); if(pinValue!=1)return 2; ledEnabled=false; loop(); return pinValue; }\n');
    const build = spawnSync('g++', ['-std=c++11', '-I', directory, join(directory, 'test.cpp'), '-o', join(directory, 'test')], { encoding:'utf8' });
    assert.equal(build.status, 0, build.stderr || build.error?.message);
    assert.equal(spawnSync(join(directory, 'test')).status, 0);
  } finally { rmSync(directory, { recursive:true, force:true }); }
});

test('GPIO-only generator refuses unsupported webpage event blocks', () => {
  const document = model();
  document.blocks.push({ id:'buttonBlock', type:'buttonClicked', x:0, y:0, variable:null, pin:'button1' });
  document.widgets.push({ id:'button1', type:'button', label:'Toggle', variable:null });
  assert.throws(() => generateIoTGpioCode(document), /does not support webpage controls/);
});
