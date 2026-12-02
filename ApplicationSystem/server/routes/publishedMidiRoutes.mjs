// Nodevision/ApplicationSystem/server/routes/publishedMidiRoutes.mjs
// This file builds the local publication runtime from the same MIDI modules used by the editor and serves it only to authenticated clients.
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

export function registerPublishedMidiRoutes(app, ctx) {
  let pending;
  app.get('/api/published-midi-runtime', async (req, res) => {
    if (!req.identity) return res.status(401).json({ error: 'Authentication required' });
    try {
      pending ||= Promise.all([readFile(new URL('../../LICENSE.md', import.meta.url), 'utf8'), readFile(path.join(ctx.publicDir, 'lib/vexflow/LICENSE'), 'utf8')]).then(licenses => build({ entryPoints: [path.join(ctx.publicDir, 'PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/PublishedMidiEntry.mjs')],
        bundle: true, format: 'esm', platform: 'browser', write: false, minify: false,
        banner: { js: `/*\n${licenses.join('\n\n').replaceAll('*/', '* /')}\n*/` },
        plugins: [{ name: 'public-root', setup(builder) { builder.onResolve({ filter: /^\// }, args => args.kind === 'entry-point' ? null : ({ path: path.join(ctx.publicDir, args.path.slice(1)) })); } }] }));
      const result = await pending, text = result.outputFiles[0].text;
      res.setHeader('X-Nodevision-Published-Midi-SHA256', createHash('sha256').update(text).digest('hex'));
      res.type('text/javascript').send(text);
    } catch (error) { pending = null; res.status(500).json({ error: error.message }); }
  });
}
