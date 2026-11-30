// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.test.mjs
// These tests verify that an explicit score document copy accepts portable HTML paths and rejects unsafe or ambiguous destination paths before writing.
import assert from 'node:assert/strict';
import { validateHtmlCopyPath } from './HtmlScoreSaveCopy.mjs';
assert.equal(validateHtmlCopyPath('Notebook/My Scores/Copy.html'),'My Scores/Copy.html');
for (const value of ['../escape.html','/absolute.html','dir/../escape.html','C:/escape.html','https://example.com/x.html','a\\b.html','a.html?x','bad.mid','dir//copy.html']) assert.throws(()=>validateHtmlCopyPath(value));
