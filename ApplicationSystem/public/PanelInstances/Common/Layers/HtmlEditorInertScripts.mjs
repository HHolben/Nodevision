// Nodevision/ApplicationSystem/public/PanelInstances/Common/Layers/HtmlEditorInertScripts.mjs
// Keep newly authored handler scripts inert in the editor and restore their ordinary script type in detached save output.

export const inertHandlerAttribute = 'data-nv-editor-inert-handler';
export const inertHandlerType = 'application/x-nodevision-inert-handler';

export function restoreEditorHandlerScripts(root) {
  for (const script of root.querySelectorAll(`script[${inertHandlerAttribute}]`)) {
    if (script.getAttribute('type') !== inertHandlerType) throw new Error('An editor handler script has an unexpected type.');
    script.removeAttribute(inertHandlerAttribute);
    script.removeAttribute('type');
  }
}
