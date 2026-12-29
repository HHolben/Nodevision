// Monaco projection of the revision-aware Arduino session. The session is the
// only source and undo history; the textarea is the existing view adapter.
import { detectLanguage, configureFoldingMarkers } from '../CodeEditorParts/DetectLanguage.mjs';
import { toggleEditorWordWrap } from '../CodeEditorParts/RegisterCodeEditorLiveProvider.mjs';

export function mountArduinoMonaco({ filePath, source, session, body, status, revealLogic = () => {}, revealWeb = () => {}, initialView = null }) {
  const container = document.createElement('div');
  container.className = 'monaco-editor-container';
  container.setAttribute('aria-label', 'Arduino source editor');
  container.style.cssText = 'flex:1;min-height:250px;width:100%;position:relative';
  body.append(container);
  let editor, model, disposed = false, applying = false, changeListener;

  function reflectSource() {
    if (!model || applying || model.getValue() === source.value) return;
    const previous = model.getValue(), next = source.value;
    let start = 0, end = previous.length, nextEnd = next.length;
    while (start < end && start < nextEnd && previous[start] === next[start]) start++;
    while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) { end--; nextEnd--; }
    const map = offset => offset <= start ? offset : offset >= end ? offset + nextEnd - end : nextEnd;
    const selections = (editor.getSelections() || []).map(selection => ({
      anchor:map(model.getOffsetAt(selection.getSelectionStart())),
      active:map(model.getOffsetAt(selection.getPosition())),
    }));
    const top = editor.getScrollTop(), left = editor.getScrollLeft();
    const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end));
    applying = true;
    try {
      // applyEdits avoids adding graphical changes to Monaco's private undo stack.
      model.applyEdits([{ range, text:next.slice(start, nextEnd) }]);
      editor.setSelections(selections.map(({ anchor, active }) => {
        const a = model.getPositionAt(anchor), b = model.getPositionAt(active);
        return new monaco.Selection(a.lineNumber, a.column, b.lineNumber, b.column);
      }));
      editor.setScrollPosition({ scrollTop:top, scrollLeft:left });
    } finally { applying = false; }
  }
  source.addEventListener('input', reflectSource);
  if (typeof require !== 'function' || !require.config) {
    status.textContent = 'Monaco could not be loaded. Reopen this view after restoring the editor assets.';
    source.hidden = false;
  } else {
    require.config({ paths:{ vs:'/lib/monaco/vs' } });
    window.MonacoEnvironment = window.MonacoEnvironment || {
      getWorker(_moduleId, label) {
        const base = window.location.origin + '/lib/monaco/vs/';
        const paths = { json:'language/json/json.worker.js', css:'language/css/css.worker.js', html:'language/html/html.worker.js', typescript:'language/typescript/ts.worker.js', javascript:'language/typescript/ts.worker.js' };
        return new Worker(base + (paths[label] || 'editor/editor.worker.js'), { type:'module' });
      },
    };
    require(['vs/editor/editor.main'], () => {
      if (disposed || !container.isConnected) return;
      editor = monaco.editor.create(container, {
        value:source.value, language:detectLanguage(filePath), theme:'vs-dark', automaticLayout:true,
        folding:true, foldingHighlight:true, wordWrap:'off', readOnly:Boolean(session.formatError()),
      });
      model = editor.getModel();
      container.__nvArduinoMonaco = editor;
      configureFoldingMarkers();
      editor.addAction({ id:'nv.arduinoRevealLogic', label:'Reveal in Logic Editor', contextMenuGroupId:'navigation', run:() => revealLogic(model.getOffsetAt(editor.getPosition())) });
      editor.addAction({ id:'nv.arduinoRevealWeb', label:'Reveal in Webpage Editor', contextMenuGroupId:'navigation', run:() => revealWeb(model.getOffsetAt(editor.getPosition())) });
      editor.addAction({ id:'nv.arduinoWordWrap', label:'Toggle Word Wrap', keybindings:[monaco.KeyMod.Alt | monaco.KeyCode.KeyZ], run:() => toggleEditorWordWrap(editor) });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyZ, () => session.undo());
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyZ, () => session.redo());
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY, () => session.redo());
      changeListener = editor.onDidChangeModelContent(event => {
        if (applying || disposed) return;
        // Monaco's context menu and command palette can invoke its built-in
        // history without using the keybindings above. Translate those actions
        // to the shared history and restore the projection even at its ends.
        if (event.isUndoing || event.isRedoing) {
          event.isUndoing ? session.undo() : session.redo();
          reflectSource();
          return;
        }
        source.value = model.getValue();
        source.dispatchEvent(new Event('input', { bubbles:true }));
      });
      reflectSource();
      if(initialView && initialView.filePath===filePath) {
        editor.setSelection(new monaco.Selection(initialView.anchorLine,initialView.anchorColumn,initialView.activeLine,initialView.activeColumn));
        editor.setScrollPosition({scrollTop:initialView.scrollTop,scrollLeft:initialView.scrollLeft});
      }
    }, error => { if (!disposed) { source.hidden = false; status.textContent = `Monaco could not be loaded: ${error?.message || error}`; } });
  }
  return { destroy() {
    disposed = true;
    source.removeEventListener('input', reflectSource);
    changeListener?.dispose();
    delete container.__nvArduinoMonaco;
    editor?.dispose();
    model?.dispose();
  } };
}
