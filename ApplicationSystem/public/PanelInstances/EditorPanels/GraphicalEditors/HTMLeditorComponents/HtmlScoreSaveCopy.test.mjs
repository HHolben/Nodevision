// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.test.mjs
// These tests verify that an explicit score document copy accepts portable HTML paths and rejects unsafe or ambiguous destination paths before writing.
import assert from 'node:assert/strict';
import { rebaseHtmlScoreCopy, validateHtmlCopyPath } from './HtmlScoreSaveCopy.mjs';
assert.equal(validateHtmlCopyPath('Notebook/My Scores/Copy.html'),'My Scores/Copy.html');
for (const value of ['../escape.html','/absolute.html','dir/../escape.html','C:/escape.html','https://example.com/x.html','a\\b.html','a.html?x','bad.mid','dir//copy.html']) assert.throws(()=>validateHtmlCopyPath(value));

const digest = 'a'.repeat(64), runtime = `../NodevisionDependencies/score-${digest}.mjs`;
const html = `<!doctype html><html><body><img src="images/picture.png"><div data-nv-midi-score="../music.mid"></div><script>/* nodevision-published-midi */ import("${runtime}");</script></body></html>`;
const copied = rebaseHtmlScoreCopy(html, 'notes/page.html', 'copies/copy.html');
assert.deepEqual(copied.assets, ['music.mid']);
assert.match(copied.content, /src="\.\.\/notes\/images\/picture\.png"/);
assert.match(copied.content, /data-nv-midi-score="\.\.\/music\.mid"/);
assert.ok(copied.content.includes(`score-${digest}.mjs`));
assert.throws(() => rebaseHtmlScoreCopy('<style>p { background:url(image.png) }</style>', 'notes/page.html', 'copies/copy.html'), /CSS URLs/);
assert.throws(() => rebaseHtmlScoreCopy('<template><img src="image.png"></template>', 'notes/page.html', 'copies/copy.html'), /template/);
const sameDirectory = '<!doctype html>\n<p>Keep &amp; text</p><script>window.example = 1;</script>';
assert.equal(rebaseHtmlScoreCopy(sameDirectory, 'notes/a.html', 'notes/b.html').content, sameDirectory);
