// The shell must not expose recording controls while a workspace activation remains live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('trusted recording transitions wait for activation and reject synthetic actions', async () => {
  const source = await readFile(new URL('./shell.js', import.meta.url), 'utf8');
  const events = new Map(), intervals = new Map(); let nextTimer = 0;
  function element() {
    const listeners = new Map(), classes = new Set();
    return { hidden:false, disabled:false, inert:false, contentWindow:{ sent:[], postMessage(value, origin) { this.sent.push({value, origin}); } },
      addEventListener(type, fn) { listeners.set(type, fn); }, fire(type, event) { listeners.get(type)?.(event); },
      classList:{ add:x=>classes.add(x), remove:x=>classes.delete(x), toggle(x, value) { if (value) classes.add(x); else classes.delete(x); } } };
  }
  const ids=['workspace','microphone','recorder','recording-bar','recording-bar-status','review-recording','edit-settings','activation-guard','activation-status','continue-microphone'];
  const elements=Object.fromEntries(ids.map(id=>[id,element()])), workspace=elements.workspace, recorder=elements.recorder;
  const activation={isActive:true}, sandbox={ document:{body:{dataset:{workspaceOrigin:'http://localhost:1111',shellOrigin:'http://localhost:2222',reloadPath:'/workspace/test'}},getElementById:id=>elements[id]}, navigator:{userActivation:activation}, history:{replaceState(){}}, URL,
    addEventListener(type, fn){events.set(type,fn);}, setInterval(fn){const id=++nextTimer;intervals.set(id,fn);return id;}, clearInterval(id){intervals.delete(id);} };
  vm.runInNewContext(source,sandbox);
  const send = (source,origin,data) => events.get('message')({source,origin,data});
  const launch='http://nodevision-microphone-'+'a'.repeat(32)+'.localhost:1234/launch/'+'b'.repeat(64);
  send({},'http://localhost:1111',{type:'nodevision-shell-open-microphone',nonce:'forged',url:launch});
  assert.equal(workspace.inert,false);
  send(workspace.contentWindow,'http://localhost:1111',{type:'nodevision-shell-open-microphone',nonce:'real',url:launch});
  assert.equal(workspace.inert,true);assert.equal(elements.microphone.hidden,true);assert.equal(elements['continue-microphone'].disabled,true);
  for (const tick of intervals.values()) tick();assert.equal(elements['continue-microphone'].disabled,true);
  activation.isActive=false;for (const tick of [...intervals.values()]) tick();assert.equal(elements['continue-microphone'].disabled,false);
  elements['continue-microphone'].fire('click',{isTrusted:false});assert.equal(elements.microphone.hidden,true);
  elements['continue-microphone'].fire('click',{isTrusted:true});assert.equal(elements.microphone.hidden,false);assert.equal(workspace.inert,true);
  send(workspace.contentWindow,'http://localhost:1111',{type:'nodevision-microphone-authorized'});assert.equal(workspace.inert,true);
  send(recorder.contentWindow,new URL(launch).origin,{type:'nodevision-microphone-authorized'});assert.equal(workspace.inert,false);assert.equal(elements.microphone.hidden,true);assert.equal(elements['recording-bar'].hidden,false);
  assert.match(elements['recording-bar-status'].textContent, /choose Review recording/);
  send(workspace.contentWindow,'http://localhost:1111',{type:'nodevision-shell-recording-draft',draft:null,reason:'Open the WAV editor.'});
  assert.equal(recorder.contentWindow.sent.at(-1).value.reason,'Open the WAV editor.');
  const unload = () => { const event={prevented:false,preventDefault(){this.prevented=true;}};events.get('beforeunload')(event);return event.prevented; };
  const owner='12345678-1234-4234-8234-123456789abc';assert.equal(unload(),false);
  send({},'http://localhost:1111',{type:'nodevision-shell-dirty-owner',id:owner,dirty:true});assert.equal(unload(),false);
  send(workspace.contentWindow,'http://localhost:1111',{type:'nodevision-shell-dirty-owner',id:owner,dirty:true});assert.equal(unload(),true);
  send(workspace.contentWindow,'http://localhost:1111',{type:'nodevision-shell-dirty-owner',id:owner,dirty:false});assert.equal(unload(),false);
  activation.isActive=true;elements['review-recording'].fire('click',{isTrusted:true});assert.equal(workspace.inert,true);assert.equal(elements['continue-microphone'].disabled,true);
});
