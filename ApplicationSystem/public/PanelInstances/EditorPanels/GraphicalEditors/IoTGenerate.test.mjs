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
import { assertIoTFirmwareCurrent } from './IoTFirmwareConsistency.mjs';
import { migrateLegacyArduinoEvents } from './ArduinoProgram.mjs';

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

test('GPIO-only saves reject stale or manually modified generated firmware', async () => {
  const document=model(), source=writeIoTPage(writeIoTDocument('',document),'<h1>Page</h1>');
  const generated=(await prepareIoTGpioGeneration(source,document,digest)).source;
  await assertIoTFirmwareCurrent(generated,digest);
  const changed=structuredClone(document);changed.variables[0].initial=true;
  await assert.rejects(()=>assertIoTFirmwareCurrent(writeIoTDocument(generated,changed),digest),/changed since firmware generation/);
  await assert.rejects(()=>assertIoTFirmwareCurrent(generated.replace('digitalWrite(18, LOW)','digitalWrite(18, HIGH)'),digest),/edited by hand/);
  await assert.rejects(()=>assertIoTFirmwareCurrent(generated.replace('// @nodevision-iot-generated-v1 end','// removed'),digest),/markers are incomplete/);
  await assertIoTFirmwareCurrent('const char *s = "@nodevision-iot-generated";\n',digest);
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

test('recursive GPIO firmware uses v4 events without graph arrays and retains save protection', async t => {
  if (spawnSync('g++',['--version']).error?.code==='ENOENT') return t.skip('g++ unavailable');
  const program=migrateLegacyArduinoEvents(model()), provenance={kind:'generated'};
  const write=program.entryPoints[0].body[0];
  program.entryPoints[0].body=[{id:'condition',type:'if',provenance,
    expression:{type:'variable',valueType:'Boolean',id:'v1',name:'ledEnabled'},body:[write],elseBody:[{...write,id:'off',provenance,valueExpression:{type:'boolean',valueType:'Boolean',value:false}}]}];
  assert.equal('blocks' in program,false);assert.equal('connections' in program,false);
  const generated=await prepareIoTGpioGeneration(writeIoTDocument('',program),program,digest);
  assert.equal(generated.conflict,false);await assertIoTFirmwareCurrent(generated.source,digest);
  assert.equal((await prepareIoTGpioGeneration(generated.source,program,digest)).source,generated.source);
  await assert.rejects(()=>assertIoTFirmwareCurrent(generated.source.replace('digitalWrite(18, LOW)','digitalWrite(18, HIGH)'),digest),/edited by hand/);
  const directory=mkdtempSync(join(tmpdir(),'nv-v4-gpio-'));
  try {
    writeFileSync(join(directory,'Arduino.h'),`#pragma once\n#include <string>\n#include <cstdint>\n#define OUTPUT 1\n#define INPUT 0\n#define HIGH 1\n#define LOW 0\nstruct String:std::string{using std::string::string;};\nextern int pinValue; inline void pinMode(int,int){} inline void digitalWrite(int,int value){pinValue=value;}\n`);
    writeFileSync(join(directory,'test.cpp'),generateIoTGpioCode(program)+'\nint pinValue=-1; int main(){setup(); if(pinValue!=0)return 1; ledEnabled=true;loop();if(pinValue!=1)return 2;ledEnabled=false;loop();return pinValue;}\n');
    const build=spawnSync('g++',['-std=c++17','-I',directory,join(directory,'test.cpp'),'-o',join(directory,'test')],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);assert.equal(spawnSync(join(directory,'test')).status,0);
  } finally {rmSync(directory,{recursive:true,force:true});}
});
