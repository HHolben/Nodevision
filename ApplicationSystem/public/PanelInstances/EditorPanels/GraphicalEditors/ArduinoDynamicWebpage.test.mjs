import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recognizeDynamicArduinoPages,renderDynamicArduinoPage,replaceDynamicArduinoText,replaceDynamicArduinoRange} from './ArduinoDynamicWebpage.mjs';
import {dynamicStyles,safeDynamicCssValue} from './ArduinoDynamicStyles.mjs';

const source=readFileSync('scripts/fixtures/arduino-acceptance/DynamicStatus/DynamicStatus.ino','utf8');
test('assembles conditional source fragments with independent simulated values',()=>{
  const [page]=recognizeDynamicArduinoPages(source);assert.equal(page.name,'page');assert.equal(page.complete,true);
  const first=renderDynamicArduinoPage(page,{firstOnline:true,secondOnline:false,caption:'<test>'});
  assert.match(first.html,/First device online/);assert.match(first.html,/Second device offline/);assert.doesNotMatch(first.html,/Both devices online/);assert.match(first.html,/&lt;test&gt;/);
  const second=renderDynamicArduinoPage(page,{firstOnline:true,secondOnline:true});assert.match(second.html,/Both devices online/);
  assert.deepEqual(first.variables.map(item=>item.name).sort(),['caption','firstOnline','secondOnline']);
  const fragment=first.fragments.find(item=>item.text.includes('First device online'));
  assert.deepEqual(fragment.conditions,[{name:'firstOnline',value:true}]);
  assert.equal(source.slice(fragment.start,fragment.end),fragment.raw);
});
test('maps a unique text edit into its original literal and preserves other source',()=>{
  const page=recognizeDynamicArduinoPages(source)[0];
  const output=replaceDynamicArduinoText(source,page.id,{},'Device status','System & devices');
  assert.equal(output,source.replace('Device status','System &amp; devices'));
  assert.equal(recognizeDynamicArduinoPages(output)[0].complete,true);
  assert.throws(()=>replaceDynamicArduinoText(source,page.id,{},'device','changed'),/missing or ambiguous/);
});
test('preserves surrounding escapes and rejects unsupported mutations or literal encodings',()=>{
  const sketch='String make(){String page = "<html><p>One</p>\\n<p>Two</p></html>";return page;}';
  const page=recognizeDynamicArduinoPages(sketch)[0];
  assert.equal(replaceDynamicArduinoText(sketch,page.id,{},'One','A "quote"'),sketch.replace('One','A &quot;quote&quot;'.replaceAll('&quot;','\\"')));
  const invalid='String make(){String page="<html><p>One</p></html>"; page.replace("One", "Two"); return page;}';
  const unsafe=recognizeDynamicArduinoPages(invalid)[0];assert.equal(unsafe.complete,false);
  assert.throws(()=>replaceDynamicArduinoText(invalid,unsafe.id,{},'One','Changed'),/cannot be edited safely/);
  const early='String make(){String page="<html>"; if (flag) { return page; } page += "</html>"; return page;}';
  assert.equal(recognizeDynamicArduinoPages(early)[0].complete,false);
});
test('projects a safe stylesheet subset and maps an exact CSS value back to source',()=>{
  const page=recognizeDynamicArduinoPages(source)[0],view=renderDynamicArduinoPage(page,{}),styles=dynamicStyles(view.html);
  const font=styles.declarations.find(item=>item.selector==='h1'&&item.name==='font-size');
  assert.equal(font.value,'24px');assert.match(styles.css,/font-size:24px/);
  const output=replaceDynamicArduinoRange(source,page.id,{},font.start,font.end,font.value,'30px');
  assert.equal(output,source.replace('font-size: 24px','font-size: 30px'));
  assert.equal(safeDynamicCssValue('background','url(https://example.test/x)'),false);
  assert.equal(safeDynamicCssValue('font-size','2px; background:url(x)'),false);
  const unsafe=dynamicStyles('<style>body { background: url(https://example.test/x); color: red; } @import "https://example.test/x";</style><p>x</p>');
  assert.equal(unsafe.css,'body{color:red}');
});
test('assembles bounded repeated fragments without pretending individual copies are independently editable',()=>{
  const source='String make(){String page="<html>"; for (int i=0; i<2; i++) { page += "<p>Repeated</p>"; } page = page + "</html>"; return page;}';
  const page=recognizeDynamicArduinoPages(source)[0],view=renderDynamicArduinoPage(page,{});assert.equal(page.complete,true);
  assert.equal(view.html,'<html><p>Repeated</p><p>Repeated</p></html>');
  const start=view.html.indexOf('Repeated');
  assert.throws(()=>replaceDynamicArduinoRange(source,page.id,{},start,start+8,'Repeated','Change'),/fragment is repeated/);
  const unknown=source.replace('i<2','i<amount');assert.equal(recognizeDynamicArduinoPages(unknown)[0].complete,false);
});
test('insertion at a conditional-fragment boundary belongs to the closing body literal',()=>{
  const source='String make(){String page="<html><body>"; if (flag) {page += "<p>On</p>";} page += "</body></html>"; return page;}';
  const page=recognizeDynamicArduinoPages(source)[0],values={flag:true},view=renderDynamicArduinoPage(page,values),at=view.html.indexOf('</body>');
  const result=replaceDynamicArduinoRange(source,page.id,values,at,at,'','<p>Added</p>','</body>');
  assert.equal(result,source.replace('"</body></html>"','"<p>Added</p></body></html>"'));
});
