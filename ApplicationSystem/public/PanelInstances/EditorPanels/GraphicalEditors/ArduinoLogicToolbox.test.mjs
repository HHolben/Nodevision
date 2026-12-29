import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arduinoLogicToolbox, arduinoLogicCategories } from './ArduinoLogicToolbox.mjs';

test('the category menu uses every registered toolbox item and preserves defaults',()=>{
  const categories=arduinoLogicCategories(3);
  assert.deepEqual(categories,arduinoLogicToolbox.contents);
  assert.deepEqual(categories.map(item=>item.name),['Program','Events','Variables','GPIO','Timing','Control','Values','Mathematics','Text','Serial','Wi-Fi']);
  assert.equal(categories.find(item=>item.name==='Timing').contents.find(item=>item.type==='nv_proc_delay').inputs.TIME.shadow.fields.NUM,500);
  categories[0].name='changed';assert.equal(arduinoLogicToolbox.contents[0].name,'Program');
});

test('recursive documents omit only the same unsupported legacy blocks',()=>{
  const excluded=new Set(['nv_toggle_boolean','nv_set_variable','nv_read_variable','nv_digital_write']);
  const legacy=arduinoLogicCategories(3),recursive=arduinoLogicCategories(4);
  assert.deepEqual(recursive,legacy.map(category=>({...category,contents:category.contents.filter(item=>!excluded.has(item.type))})));
});
