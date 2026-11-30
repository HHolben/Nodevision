// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreSource.test.mjs
// This file checks linked score resolution and rejection of references that escape the Notebook or target remote sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHtmlMidiScoreSource } from './HtmlMidiScoreSource.mjs';

test('score paths resolve relative to the HTML document and stay in the Notebook', () => {
  assert.equal(resolveHtmlMidiScoreSource('Christmas/Carols.html', 'Music/Caf%C3%A9%20song.mid'), 'Christmas/Music/Café song.mid');
  assert.equal(resolveHtmlMidiScoreSource('Christmas/Carols.html', '../Music/song.midi'), 'Music/song.midi');
  for (const path of ['../../secret.mid', '%2e%2e/%2e%2e/secret.mid', 'https://example.com/a.mid', '/etc/test.mid', 'song.mid?x=1', 'song.txt']) {
    assert.throws(() => resolveHtmlMidiScoreSource('Christmas/Carols.html', path));
  }
});
