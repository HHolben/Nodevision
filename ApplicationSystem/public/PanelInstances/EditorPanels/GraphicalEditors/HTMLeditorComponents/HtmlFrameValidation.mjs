// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameValidation.mjs
// This module preserves the empty-save guard while authorizing an explicitly validated structural deletion.

import { validateGraphicalHtmlSave } from './HtmlSaveSafety.mjs';

export function createHtmlFrameValidation({ path, content, originalContent }) {
  let explicitDeletion = false, approvedEmpty = false;
  const check = value => validateGraphicalHtmlSave({ path, content: value, originalContent: originalContent() });
  function validate(value) {
    const result = check(value);
    if (!result.ok && !(result.code === 'HTML_WYSIWYG_EMPTY_PAYLOAD' && (explicitDeletion || approvedEmpty))) throw new Error(result.error);
  }
  function update(deletion = false) {
    const result = check(content());
    if (result.code !== 'HTML_WYSIWYG_EMPTY_PAYLOAD') approvedEmpty = false;
    else if (deletion) approvedEmpty = true;
  }
  function withOperation(operation, apply) {
    explicitDeletion = operation.type === 'detach';
    try { const changed = apply(); if (changed) update(explicitDeletion); return changed; }
    finally { explicitDeletion = false; }
  }
  return { validate, update, withOperation };
}
