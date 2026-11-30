// Nodevision/ApplicationSystem/server/routes/htmlScoreCopyRoutes.test.mjs
// These filesystem tests verify explicit HTML score copies do not overwrite files or escape the Notebook and reject unsafe graphical serialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { saveHtmlScoreCopy } from './htmlScoreCopyRoutes.mjs';
test('HTML score copies are exclusive and remain inside the Notebook', async () => {
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'nv-score-copy-')),root=path.join(temp,'Notebook');
 try {
  await fs.mkdir(path.join(root,'New Folder'),{recursive:true});await fs.writeFile(path.join(root,'source.html'),'<!doctype html><html><body>original</body></html>');
  const args={notebookRoot:root,sourcePath:'source.html',targetPath:'New Folder/copy.html',content:'<!doctype html><html><body>copy</body></html>'};
  assert.equal(await saveHtmlScoreCopy(args),args.targetPath);assert.match(await fs.readFile(path.join(root,args.targetPath),'utf8'),/copy/);assert.match(await fs.readFile(path.join(root,'source.html'),'utf8'),/original/);
  await assert.rejects(saveHtmlScoreCopy(args),error=>error.code==='EEXIST');
  await assert.rejects(saveHtmlScoreCopy({...args,targetPath:'../outside.html'}),/Notebook-relative/);
  await assert.rejects(saveHtmlScoreCopy({...args,targetPath:'New Folder/invalid.html',content:'not html'}),/invalid document source/);
  await fs.symlink(temp,path.join(root,'escape'));await assert.rejects(saveHtmlScoreCopy({...args,targetPath:'escape/escape.html'}),/inside the Notebook/);
  assert.equal((await fs.readdir(path.join(root,'New Folder'))).some(name=>name.endsWith('.tmp')),false);
 } finally { await fs.rm(temp,{recursive:true,force:true}); }
});
