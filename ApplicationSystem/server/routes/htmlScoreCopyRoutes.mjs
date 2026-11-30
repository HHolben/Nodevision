// Nodevision/ApplicationSystem/server/routes/htmlScoreCopyRoutes.mjs
// This module creates an explicitly requested HTML score document copy inside the same Notebook without overwriting an existing file. It validates source and destination containment and retains the ordinary graphical save safety checks.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { rejectIfLanWriteDenied } from '../../routes/api/lanCooperationRoutes.js';
import { validateGraphicalHtmlSave } from '../../public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlSaveSafety.mjs';

function checkedPath(value) {
  if (typeof value !== 'string' || !value || value !== value.trim() || /[\\\x00?#]/.test(value) || value.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(value) || value.split('/').some(part => !part || part === '.' || part === '..')) throw Error('Choose a valid Notebook-relative HTML path.');
  const result = value.replace(/^Notebook\//i, '');
  if (!/\.html?$/i.test(result)) throw Error('The source and destination must be HTML files.');
  return result;
}
function inside(root, target) { const relative = path.relative(root, target); return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative); }
export async function saveHtmlScoreCopy({ notebookRoot, sourcePath, targetPath, content }) {
  const source = checkedPath(sourcePath), target = checkedPath(targetPath);
  if (source === target || typeof content !== 'string') throw Error('Choose a different destination for the HTML copy.');
  const root = await fs.realpath(notebookRoot), sourceFile = await fs.realpath(path.join(root, source));
  const parent = await fs.realpath(path.dirname(path.join(root, target)));
  if (!inside(root, sourceFile) || !(parent === root || inside(root, parent))) throw Error('The source and destination must remain inside the Notebook.');
  const original = await fs.readFile(sourceFile, 'utf8');
  const validation = validateGraphicalHtmlSave({ path: target, content, originalContent: original });
  if (!validation.ok) throw Error(validation.error);
  const destination = path.join(parent, path.basename(target)), temporary = path.join(parent, `.nv-html-copy-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    await fs.link(temporary, destination);
  } finally { await fs.rm(temporary, { force: true }); }
  return target;
}
export function registerHtmlScoreCopyRoutes(app, ctx) {
  app.post('/api/html-score-copy', async (req, res) => {
    if (!req.identity) return res.status(401).json({ error: 'Authentication required.' });
    if (await rejectIfLanWriteDenied(req, res, ctx)) return;
    try { const target = await saveHtmlScoreCopy({ ...req.body, notebookRoot: ctx.notebookDir }); res.json({ success: true, path: target }); }
    catch (error) { res.status(error.code === 'EEXIST' ? 409 : 400).json({ error: error.code === 'EEXIST' ? 'The destination already exists.' : error.code === 'ENOENT' ? 'The source file or destination directory does not exist.' : error.message }); }
  });
}
