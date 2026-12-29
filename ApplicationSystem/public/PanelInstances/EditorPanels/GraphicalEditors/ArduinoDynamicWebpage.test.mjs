import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recognizeDynamicArduinoPages,renderDynamicArduinoPage,replaceDynamicArduinoText,replaceDynamicArduinoRange} from './ArduinoDynamicWebpage.mjs';
import {dynamicStyles,safeDynamicCssValue,patchArduinoInlineStyle} from './ArduinoDynamicStyles.mjs';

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
  assert.throws(()=>replaceDynamicArduinoText(invalid,unsafe.id,{},'One','Changed'),/ambiguous source mutation/);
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
test('maps adjacent literal edits without changing statements, interpolation or comments',()=>{
  const sketch='String make(){String page="<html><p>Hel"; /* keep */ page += "lo</p><p>" + caption + "</p></html>"; return page;}';
  const page=recognizeDynamicArduinoPages(sketch)[0],view=renderDynamicArduinoPage(page,{caption:'world'}),at=view.html.indexOf('Hello');
  const changed=replaceDynamicArduinoRange(sketch,page.id,{caption:'world'},at,at+5,'Hello','Greetings');
  assert.equal(changed,sketch.replace('Hel"','Greetings"').replace('"lo</p>','"</p>'));
  assert.ok(changed.includes('/* keep */') && changed.includes('+ caption +'));
  const gap=view.html.indexOf('world');
  assert.throws(()=>replaceDynamicArduinoRange(sketch,page.id,{caption:'world'},gap-1,gap+5,view.html.slice(gap-1,gap+5),'x'),/dynamic fragment/);
});

test('updates one inline CSS value while preserving neighboring declarations and priority',()=>{
  const style='/* keep */ color: red !important; padding: 2px;';
  assert.equal(patchArduinoInlineStyle(style,'color','blue'),'/* keep */ color: blue !important; padding: 2px;');
  assert.equal(patchArduinoInlineStyle(style,'display','flex'),style+'display:flex;');
  assert.throws(()=>patchArduinoInlineStyle('color:red;color:blue','color','green'),/ambiguous/);
  assert.throws(()=>patchArduinoInlineStyle(style,'display','url(x)'),/supported/);
});

test('recognizes output fragments without a server or route and maps safe text',()=>{
  const sketch=`void present(){
    unrelatedUnsupportedCall();
    output.print("<!doctype html><html><head><style>h1 {");
    output.print("color: red;}</style></head><body><h1>Welcome</h1><p>");
    output.print(caption);
    if (ready) { output.print("Online"); } else { output.print("Offline"); }
    output.println("</p><input type=\\"number\\"></body></html>");
  }`;
  const page=recognizeDynamicArduinoPages(sketch)[0]; assert.ok(page); assert.equal(page.complete,true);
  const view=renderDynamicArduinoPage(page,{caption:'<user>',ready:true});
  assert.match(view.html,/Welcome/); assert.match(view.html,/&lt;user&gt;Online/); assert.match(view.html,/type="number"/);
  assert.match(view.html,/color: red/); assert.ok(!view.html.includes('Offline'));
  assert.equal(replaceDynamicArduinoText(sketch,page.id,{caption:'',ready:true},'Welcome','Hello'),sketch.replace('Welcome','Hello'));
});

test('edits a mapped heading while protecting an unsupported expression',()=>{
  const sketch='void show(){ out.print("<html><h1>Heading</h1><p>"); out.print(computeValue(1)); out.print("</p><p>Later</p></html>"); }';
  const page=recognizeDynamicArduinoPages(sketch)[0];assert.ok(page);assert.equal(page.complete,false);
  const view=renderDynamicArduinoPage(page);assert.match(view.html,/<h1>Heading<\/h1>/);assert.match(view.html,/{{unsupported expression}}/);assert.match(view.html,/<p>Later<\/p>/);
  assert.equal(replaceDynamicArduinoText(sketch,page.id,{},'Heading','Other'),sketch.replace('Heading','Other'));
  const marker=view.html.indexOf('{{unsupported expression}}');
  assert.throws(()=>replaceDynamicArduinoRange(sketch,page.id,{},marker,marker+26,'{{unsupported expression}}','other'),/dynamic fragment/);
});

test('offers alternative previews for a condition that cannot be analyzed',()=>{
  const sketch='void show(){ out.print("<html><body>"); if (getState() > 1) { out.print("<p>Yes</p>"); } else { out.print("<p>No</p>"); } out.print("</body></html>"); }';
  const page=recognizeDynamicArduinoPages(sketch)[0];assert.equal(page.complete,false);
  const initial=renderDynamicArduinoPage(page),condition=initial.variables[0].name;
  assert.match(initial.html,/<p>No<\/p>/); assert.match(renderDynamicArduinoPage(page,{[condition]:true}).html,/<p>Yes<\/p>/);
  const changed=sketch.replace('<html><body>','<html><body><h1>Longer heading</h1>');
  assert.equal(renderDynamicArduinoPage(recognizeDynamicArduinoPages(changed)[0]).variables[0].name,condition,'literal edits keep the simulated condition identity');
});

test('retains static HTML surrounding an unsupported subexpression',()=>{
  const sketch='void show(){ out.print("<html><h1>Heading</h1><p>" + String(readValue()) + "</p></html>"); }';
  const page=recognizeDynamicArduinoPages(sketch)[0]; assert.equal(page.complete,false);
  assert.equal(renderDynamicArduinoPage(page).html,'<html><h1>Heading</h1><p>{{unsupported expression}}</p></html>');
});

test('recognizes an initially empty String and retains supported pieces of partial String assembly',()=>{
  const sketch='String make(){ String page; page += "<html><h1>Title</h1><p>"; page += String(value()) + "</p></html>"; return page; }';
  const page=recognizeDynamicArduinoPages(sketch)[0];assert.equal(page.complete,false);
  assert.equal(renderDynamicArduinoPage(page).html,'<html><h1>Title</h1><p>{{unsupported expression}}</p></html>');
  const simple=sketch.replace('String(value())','value');assert.equal(recognizeDynamicArduinoPages(simple)[0].complete,true);
});


test('partial branches and CSS change only their mapped source literals',()=>{
  const sketch='void show(){ out.print("<html><style>h1{color:red}</style><h1>Title</h1><p>"); out.print(reading()); out.print("</p>"); if (test()) { out.print("<p>Yes</p>"); } else { out.print("<p>No</p>"); } out.print("</html>"); }';
  const page=recognizeDynamicArduinoPages(sketch)[0],first=renderDynamicArduinoPage(page),key=first.variables[0].name;
  assert.equal(page.complete,false);assert.equal(page.mappingSafe,true);
  const css=dynamicStyles(first.html).declarations[0];
  assert.equal(replaceDynamicArduinoRange(sketch,page.id,{},css.start,css.end,css.value,'blue'),sketch.replace('color:red','color:blue'));
  assert.equal(replaceDynamicArduinoText(sketch,page.id,{[key]:true},'Yes','Ready'),sketch.replace('>Yes<','>Ready<'));
  assert.equal(replaceDynamicArduinoText(sketch,page.id,{[key]:false},'No','Waiting'),sketch.replace('>No<','>Waiting<'));
});

test('protects partial String assembly with an unrecognized mutation or preprocessing',()=>{
  for(const tail of ['page.replace("A","B");','page = another;','page += mutate(page);']) {
    const sketch='String make(){String page="<html><p>Title</p></html>";'+tail+'return page;}';
    const page=recognizeDynamicArduinoPages(sketch)[0];assert.equal(page.mappingSafe,false);
    assert.throws(()=>replaceDynamicArduinoText(sketch,page.id,{},'Title','Changed'),/ambiguous source mutation/);
  }
});

test('edits literal text around interpolation without changing the binding',()=>{
  const sketch='String make(){String page="<html><p>Before " + caption + " after</p></html>";return page;}';
  const page=recognizeDynamicArduinoPages(sketch)[0],values={caption:'sample'};
  assert.equal(replaceDynamicArduinoText(sketch,page.id,values,'Before sample after','Earlier sample after'),sketch.replace('Before','Earlier'));
  assert.equal(replaceDynamicArduinoText(sketch,page.id,values,'Before sample after','Before sample later'),sketch.replace(' after',' later'));
  assert.throws(()=>replaceDynamicArduinoText(sketch,page.id,values,'Before sample after','Before changed after'),/dynamic fragment/);
});
