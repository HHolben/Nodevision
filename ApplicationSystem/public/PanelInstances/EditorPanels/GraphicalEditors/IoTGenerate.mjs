// Deterministic GPIO-only Arduino generation with explicit generated-region conflict detection.
import { maskIoTPage } from './IoTPageSource.mjs';
import { maskArduinoStringLiterals } from './ArduinoWebResources.mjs';
import { logicDiagnostics, validateLogicShape } from './IoTLogic.mjs';
import { renderArduinoStatement } from './ArduinoStatements.mjs';
import { projectArduinoEvents } from './ArduinoProgram.mjs';
import { validateIoTDocument } from './IoTDocument.mjs';
import { generateRecursiveEventDispatcher } from './ArduinoEventGenerate.mjs';

const BEGIN = '// @nodevision-iot-generated-v1 begin ';
const END = '// @nodevision-iot-generated-v1 end';
const REGION = /^\/\/ @nodevision-iot-generated-v1 begin ([a-f0-9]{64})\r?\n([\s\S]*?)^\/\/ @nodevision-iot-generated-v1 end(?=\r?$)/gm;
const META = /^\/\/ @nodevision-iot-v[1234] [A-Za-z0-9+/=]+(?=\r?$)/gm;

export function generateIoTGpioCode(model) {
  if (model.version===4) {
    validateIoTDocument(model);
    const events=projectArduinoEvents(model);
    if (events.some(event=>event.type!=='variableChanged') || model.widgets.some(widget=>['button','display','numberInput','slider'].includes(widget.type))) throw Error('GPIO-only generation does not support webpage controls or button events.');
    const issues=logicDiagnostics(model); if (issues.length) throw Error(issues.join(' '));
    if (model.board!=='esp32-dev-module') throw Error('Select the ESP32 Dev Module target first.');
    if (model.variables.some(variable=>variable.name.startsWith('nv_fw_') || variable.name.startsWith('nodevision_iot_previous_'))) throw Error('A variable conflicts with an internal generated identifier.');
    function wifiExpression(node) {return Boolean(node && (['wifiStatus','wifiConstant'].includes(node.type) || wifiExpression(node.operand) || wifiExpression(node.left) || wifiExpression(node.right)));}
    function wifiBody(nodes) {return (nodes || []).some(node=>wifiExpression(node.expression) || wifiExpression(node.valueExpression) || wifiBody(node.body) || wifiBody(node.elseBody));}
    const lines=['// Generated GPIO-only sketch. Web hosting and bindings are not generated.','#include <Arduino.h>',...(events.some(event=>wifiBody(event.statements))?['#include <WiFi.h>']:[]),''];
    for (const variable of model.variables) lines.push(variable.type==='uint32'?`unsigned long ${variable.name} = ${variable.initial}UL;`:`bool ${variable.name} = ${variable.initial?'true':'false'};`);
    const watched=[...new Set(events.map(event=>event.variable))].map(id=>model.variables.find(variable=>variable.id===id));
    watched.forEach((variable,index)=>lines.push(`static ${variable.type==='uint32'?'unsigned long':'bool'} nodevision_iot_previous_${index} = ${variable.name};`));
    lines.push('',...generateRecursiveEventDispatcher(events,model.variables),'void setup() {');
    for (const pin of model.pins) {lines.push(`  pinMode(${pin.gpio}, ${pin.direction==='output'?'OUTPUT':'INPUT'});`);if(pin.direction==='output')lines.push(`  digitalWrite(${pin.gpio}, LOW);`);}
    lines.push('}', '', 'void loop() {');
    watched.forEach((variable,index)=>lines.push(`  bool nv_fw_changed_${index} = ${variable.name} != nodevision_iot_previous_${index};`, `  nodevision_iot_previous_${index} = ${variable.name};`));
    watched.forEach((variable,index)=>lines.push(`  if (nv_fw_changed_${index} && !nv_fw_dispatch_variable(${JSON.stringify(variable.id)})) return;`));
    watched.forEach((variable,index)=>lines.push(`  nodevision_iot_previous_${index} = ${variable.name};`));
    lines.push('}', ''); return lines.join('\n');
  }
  validateLogicShape(model);
  if (model.blocks.some(block => !['variableChanged', 'digitalWrite'].includes(block.type)) || model.widgets.some(widget => ['button', 'display', 'numberInput', 'slider'].includes(widget.type))) throw Error('GPIO-only generation does not support webpage controls or these logic blocks.');
  const issues = logicDiagnostics(model);
  if (issues.length) throw Error(issues.join(' '));
  if (model.board !== 'esp32-dev-module') throw Error('Select the ESP32 Dev Module target first.');
  const events = projectArduinoEvents(model).filter(entry => entry.type === 'variableChanged');
  const reserved = new Set(events.map((_, index) => `nodevision_iot_previous_${index}`));
  if (model.variables.some(variable => reserved.has(variable.name))) throw Error('A variable conflicts with an internal generated identifier.');
  const lines = ['// Generated GPIO-only sketch. Web hosting and bindings are not generated.', '#include <Arduino.h>', ''];
  for (const variable of model.variables) lines.push(variable.type==='uint32' ? `unsigned long ${variable.name} = ${variable.initial}UL;` : `bool ${variable.name} = ${variable.initial ? 'true' : 'false'};`);
  for (const [index, block] of events.entries()) {
    const variable = model.variables.find(item => item.id === block.variable);
    lines.push(`static bool nodevision_iot_previous_${index} = ${variable.name};`);
  }
  lines.push('', 'void setup() {');
  for (const pin of model.pins) {
    lines.push(`  pinMode(${pin.gpio}, ${pin.direction === 'output' ? 'OUTPUT' : 'INPUT'});`);
    if (pin.direction === 'output') lines.push(`  digitalWrite(${pin.gpio}, LOW);`);
  }
  lines.push('}', '', 'void loop() {');
  for (const [index, block] of events.entries()) {
    const variable = model.variables.find(item => item.id === block.variable), prior = `nodevision_iot_previous_${index}`;
    lines.push(`  if (${variable.name} != ${prior}) {`, `    ${prior} = ${variable.name};`);
    for (const statement of block.statements) lines.push(`    ${renderArduinoStatement(statement, {explicitLevels:true})}`);
    lines.push('  }');
  }
  lines.push('}', '');
  return lines.join('\n');
}

export async function prepareIoTGpioGeneration(source, model, digest) {
  const masked = maskIoTPage(source), matches = [...masked.matchAll(REGION)];
  if (matches.length > 1) throw Error('Multiple generated regions require manual repair.');
  const match = matches[0], outside = match ? masked.slice(0, match.index) + masked.slice(match.index + match[0].length) : masked;
  if (outside.includes('@nodevision-iot-generated')) throw Error('Malformed generated region; repair it in source before generation.');
  if (outside.replace(META, '').trim()) throw Error('GPIO generation currently requires no handwritten source outside the webpage and metadata regions.');
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const code = generateIoTGpioCode(model).replaceAll('\n', newline);
  const hash = await digest(new TextEncoder().encode(code));
  const conflict = Boolean(match && await digest(new TextEncoder().encode(match[2])) !== match[1]);
  const region = `${BEGIN}${hash}${newline}${code}${END}`;
  const next = match ? source.slice(0, match.index) + region + source.slice(match.index + match[0].length) : source + (source && !/[\r\n]$/.test(source) ? newline : '') + region + newline;
  return { source:next, conflict };
}

export function maskIoTGenerated(source) {
  const masked = maskArduinoStringLiterals(maskIoTPage(source)), matches = [...masked.matchAll(REGION)];
  if (matches.length > 1) throw Error('Multiple generated regions require manual repair.');
  const match = matches[0], outside = match ? masked.slice(0, match.index) + masked.slice(match.index + match[0].length) : masked;
  if (maskArduinoStringLiterals(outside).includes('@nodevision-iot-generated')) throw Error('Malformed generated region; repair it in source before graphical edits.');
  return maskArduinoStringLiterals(match ? masked.slice(0, match.index) + match[0].replace(/[^\r\n]/g, ' ') + masked.slice(match.index + match[0].length) : masked);
}
