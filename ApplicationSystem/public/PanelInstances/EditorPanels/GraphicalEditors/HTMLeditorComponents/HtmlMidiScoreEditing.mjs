// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreEditing.mjs
// This file connects score properties to the owning HTML editor transaction and explicitly upgrades an older publication bootstrap when configuration requires a newer runtime.
import { installPublishedMidi, verifyPublishedMidi } from '/ToolbarJSONfiles/installPublishedMidi.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';

export function createScoreConfigEditor(scope) {
  return async (element, value) => {
    const root = scope.htmlSession.wysiwyg, hidden = scope.htmlSession.hidden;
    const records = [...hidden.children].filter(record => record.dataset.script?.includes('nodevision-published-midi'));
    if (records.length > 1) throw Error('Multiple score runtimes require manual resolution before configuring this document.');
    if (records.length) await verifyPublishedMidi(records, scope.filePath);
    const runtime = await installPublishedMidi(scope.filePath);
    const script = `/* nodevision-published-midi */ import(${JSON.stringify('./' + runtime)});`;
    if (!root.contains(element) || !root.__nvHtmlTransactions) throw Error('This score is no longer in the active editor.');
    const previousScript = records[0]?.dataset.script;
    if (records.length && previousScript !== script && !await confirmWorkspace('Score configuration requires updating this document to the current score runtime. Its previous runtime file will be retained. Continue?', { title: 'Update score runtime', confirmText: 'Continue' })) return false;
    if (root.isConnected === false || !root.contains(element) || !root.__nvHtmlTransactions || (records.length && (!hidden.contains(records[0]) || records[0].dataset.script !== previousScript))) throw Error('This score changed while awaiting confirmation.');
    root.__nvHtmlTransactions.run('Score properties', () => element.setAttribute('data-nv-midi-config', value));
    if (!records.length || records[0].dataset.script !== script) {
      const record = records[0] || document.createElement('div');
      record.dataset.scriptKey = 'nodevision-published-midi'; record.dataset.script = script;
      if (!records.length) hidden.append(record);
      scope.htmlSession.ownedTools?.markDirty?.();
    }
    return true;
  };
}
