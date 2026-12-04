// Nodevision/ApplicationSystem/public/Commands/CommandShortcuts.test.mjs
// Verifies transform metadata, shared shortcut matching and text-input exclusion.
import assert from 'node:assert/strict';
import { getNodevisionCommandDefinition, registerNodevisionCommand } from './NodevisionCommandRegistry.mjs';
import { matchesCommandShortcut, isShortcutTextTarget, hasBlockingModal, editorOwnsActivePanel } from './CommandShortcuts.mjs';
import { mergeControlsRows } from '../Controls/ControlsMetadata.mjs';
const original=getNodevisionCommandDefinition('transform.rotate');
assert.equal(original.defaultShortcut,'R');
assert.equal(matchesCommandShortcut({key:'r'},'transform.rotate'),true);
for(const mod of ['ctrlKey','metaKey','altKey','shiftKey','repeat','isComposing']) assert.equal(matchesCommandShortcut({key:'r',[mod]:true},'transform.rotate'),false);
assert.equal(isShortcutTextTarget({closest:()=>({})}),true);
assert.equal(isShortcutTextTarget({closest:()=>null}),false);
assert.equal(hasBlockingModal({querySelectorAll:()=>[{getClientRects:()=>[]}]}),false);
assert.equal(hasBlockingModal({querySelectorAll:()=>[{getClientRects:()=>[{}]}]}),true);
const host={isConnected:true,contains:node=>node==='focused'}, panel={contains:node=>node===host};
assert.equal(editorOwnsActivePanel(host,panel,null),true);assert.equal(editorOwnsActivePanel(host,{contains:()=>false},null),false);
assert.equal(editorOwnsActivePanel(host,null,'focused'),true);assert.equal(editorOwnsActivePanel({...host,isConnected:false},panel,'focused'),false);
const row=mergeControlsRows().find(item=>item.id==='transform.rotate');
assert.deepEqual(row.shortcuts,['R']);assert.deepEqual(row.locations,['Draw > Transform']);assert.match(row.description,/rotation/i);
registerNodevisionCommand({...original,defaultShortcut:'T'});
assert.equal(matchesCommandShortcut({key:'r'},'transform.rotate'),false);
assert.equal(matchesCommandShortcut({key:'t'},'transform.rotate'),true);
registerNodevisionCommand(original);
