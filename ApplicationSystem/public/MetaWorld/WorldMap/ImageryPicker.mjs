// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryPicker.mjs
// This module reuses the Notebook picker for imagery sources and owns its asynchronous initialization and disposal.

export function createImageryPicker({host, onSelect, onError, loadPicker = () => import('../../PanelInstances/Common/ImageMap/ImageMapNotebookPicker.mjs')}) {
  let root = null, picker = null, generation = 0, disposed = false;
  function close() {
    generation++;
    picker?.destroy();
    picker = null;
    root?.remove();
    root = null;
  }
  async function open() {
    close();
    if (disposed) return;
    const current = generation, container = document.createElement('div');
    root = container;
    host.append(container);
    try {
      const {mountImageMapNotebookPicker} = await loadPicker();
      if (disposed || current !== generation || root !== container || !container.isConnected) return;
      picker = mountImageMapNotebookPicker(container, {
        onDone: ({path, isDirectory}) => {
          if (disposed || current !== generation || isDirectory) return;
          onSelect('/Notebook/' + path.split('/').map(encodeURIComponent).join('/'));
          close();
        },
        onCancel: () => { if (current === generation) close(); }
      });
    } catch (error) {
      if (!disposed && current === generation) { close(); onError(error.message); }
    }
  }
  return {open, dispose() { disposed = true; close(); }};
}
