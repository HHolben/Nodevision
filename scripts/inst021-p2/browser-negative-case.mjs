// Nodevision/scripts/inst021-p2/browser-negative-case.mjs
// Exercise a single negative case through the ordinary production WAV editor.
(async () => {
  const scenario = globalThis.__nvP2NegativeScenario;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, label) => { for (let i = 0; i < 14400; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); };
  const name = `p2-negative-${scenario}-${Date.now()}.wav`;
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  await (await import('/panels/createToolbar.mjs')).createToolbar();
  await (await import('/TemplateSystem/TemplateApi.mjs')).createBlankFile('', name, { sampleRate: 48000, channels: 2 });
  const workspace = await import('/panels/workspace.mjs'), manager = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
  const file = await wait(() => [...manager.querySelectorAll('#file-list a.file')].find(item => item.dataset.fullPath?.endsWith(name)), 'WAV file'); file.click();
  await wait(() => String(window.NodevisionState?.selectedFile || '').endsWith(name), 'WAV selection');
  const menu = async (parent, heading) => { document.querySelector(`#global-toolbar [data-heading="${parent}"] > button`).click(); await pause(40); (await wait(() => document.querySelector(`[data-heading="${heading}"] > button`), heading)).click(); };
  await menu('Edit', 'Graphical Editing'); const cell = await wait(() => [...document.querySelectorAll('.panel-cell')].find(item => item.querySelector('[data-nv-wav-editor]')), 'WAV editor');
  await wait(() => cell.textContent.includes('Recording inputs available'), 'WAV loaded'); await menu('Edit', 'Record Signal');
  const controls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'recording controls');
  const field = key => controls.querySelector(`[data-wav-field="${key}"]`), action = key => controls.querySelector(`[data-wav-action="${key}"]`);
  const status = () => controls.querySelector('[data-wav-recording="status"]')?.textContent || '';
  const audio = () => cell.querySelector('audio').src;
  const initial = new Uint8Array(await (await fetch(audio())).arrayBuffer());
  let expectedDisk = initial;
  const equal = (bytes, expected = initial) => bytes.length === expected.length && bytes.every((value, index) => value === expected[index]);
  const disk = async () => new Uint8Array(await (await fetch(`/Notebook/${name}?p2-negative=${Date.now()}`, { cache: 'no-store' })).arrayBuffer());
  let switchedDocument;
  if (['instrumentation-disabled', 'incorrect-audio-configuration', 'missing-synthetic-microphone'].includes(scenario)) {
    const state = await (await fetch('/api/instrumentation/handoff/status', { cache: 'no-store' })).json();
    const expected = scenario === 'instrumentation-disabled' ? 'not-configured' : 'waiting-for-companion';
    check(state.state === expected && state.available === false, 'The workspace must be unavailable for the expected reason.');
    check(![...field('source').options].some(option => option.value === 'protected-microphone'), 'Protected microphone is unavailable');
  } else {
    await wait(() => [...field('source').options].some(option => option.value === 'protected-microphone'), 'protected microphone');
    field('source').value = 'protected-microphone'; field('source').dispatchEvent(new Event('change', { bubbles: true }));
    field('inputChannel').value = '0,1'; field('inputChannel').dispatchEvent(new Event('change', { bubbles: true }));
    field('rate').value = '48000'; field('duration').value = ['lock-during-acquisition', 'switch-during-acquisition', 'cancel-during-acquisition', 'native-interruption', 'companion-interruption', 'companion-reconnection', 'workspace-interruption'].includes(scenario) ? '20' : '5'; field('mode').value = 'append'; action('start').click();
    await wait(() => status().includes('Switch to the protected desktop and unlock it'), 'passive wait');
    check(action('apply').disabled, 'Apply must be disabled while waiting');
    if (scenario === 'cancel-before-activation') {
      action('cancel').click();
      await wait(() => !action('start').disabled && action('apply').disabled, 'cancel cleanup');
    } else if (scenario === 'concurrent-acquisition') {
      const payload = await wait(() => globalThis.__nvP2ConcurrentProposal, 'observed production proposal');
      const duplicate = await fetch('/api/instrumentation/handoff/requests', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: payload });
      check(duplicate.status === 409, 'A concurrent acquisition proposal must be rejected');
      action('cancel').click();
      await wait(() => !action('start').disabled && action('apply').disabled, 'cancel cleanup');
    } else if (scenario === 'cancel-during-acquisition') {
      await wait(() => status().includes('Protected acquisition in progress'), 'requested cancellation phase');
      action('cancel').click(); await wait(() => !action('start').disabled && action('apply').disabled, 'cancel cleanup');
    } else if (scenario === 'cancel-during-transfer') {
      await wait(() => globalThis.__nvP2TransferCancelled === true, 'result-transfer cancellation');
      await wait(() => !action('start').disabled && action('apply').disabled, 'cancel cleanup');
    } else if (scenario === 'editor-closure') {
      await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
      await wait(() => !cell.isConnected, 'editor closure');
    } else if (scenario === 'document-switch') {
      const secondName = `p2-switch-${Date.now()}.wav`;
      await (await import('/TemplateSystem/TemplateApi.mjs')).createBlankFile('', secondName, { sampleRate: 48000, channels: 2 });
      const readSecond = async () => new Uint8Array(await (await fetch(`/Notebook/${secondName}?switch=${Date.now()}`, { cache: 'no-store' })).arrayBuffer());
      const before = await readSecond();
      const replacement = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: secondName });
      await wait(() => !cell.isConnected && replacement.textContent.includes('Recording inputs available'), 'document switch');
      const after = await readSecond();
      check(before.length === after.length && before.every((value, index) => value === after[index]), 'Destination WAV changed during document switch');
      switchedDocument = secondName;
    } else if (scenario === 'stale-disk-revision') {
      // A separate authorized writer changes this disposable WAV after the editor loaded it.
      check(initial.length === 44, 'Expected a blank PCM WAV before the competing edit');
      const changed = new Uint8Array(48); changed.set(initial); const view = new DataView(changed.buffer);
      view.setUint32(4, 40, true); view.setUint32(40, 4, true); changed[44] = 1;
      const { documentRevision, saveDocumentRevision } = await import('/utils/documentRevision.mjs');
      const written = await saveDocumentRevision({ path: name, content: btoa(String.fromCharCode(...changed)), encoding: 'base64', mimeType: 'audio/wav' }, await documentRevision(initial.buffer));
      check(written.success === true, 'Competing revision was not saved'); expectedDisk = changed;
      await wait(() => !action('apply').disabled, 'released recording after competing edit');
      action('apply').click();
      await wait(async () => (await (await fetch(audio())).arrayBuffer()).byteLength === 960044, 'recording applied in the open editor');
      const { default: save } = await import('/ToolbarCallbacks/file/saveFile.mjs');
      window.activeCell = cell; window.NodevisionState.activeEditorFilePath = name;
      check(await save({ path: name, graphicalEditor: true }) === false, 'Stale editor save must fail');
      check(cell.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.isDirty(), 'Conflicting edit must remain open');
    } else if (scenario === 'workspace-interruption') {
      await wait(() => status().includes('Protected acquisition in progress'), 'acquisition before workspace interruption');
      check(typeof globalThis.__nvP2Checkpoint === 'function', 'Workspace checkpoint binding is unavailable');
      globalThis.__nvP2Checkpoint(JSON.stringify({ file: name }));
      const expectedHash = await wait(() => globalThis.__nvP2CheckpointReady, 'workspace checkpoint');
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', initial))].map(value => value.toString(16).padStart(2, '0')).join('');
      check(hash === expectedHash, 'Open and stored WAV differ before interruption');
      await wait(() => status().includes('Failed to fetch') || status().includes('Workspace handoff request timed out.'), 'workspace interruption');
      check(action('apply').disabled, 'Interrupted acquisition must not be applicable');
      check(equal(new Uint8Array(await (await fetch(audio())).arrayBuffer())), 'Open WAV changed during workspace interruption');
      return { scenario, file: name, checks: ['expected interruption', 'open WAV unchanged'] };
    } else {
      if (['lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release'].includes(scenario)) {
        const phase = scenario === 'switch-during-release' ? 'Waiting for protected result release' : 'Protected acquisition in progress';
        await wait(() => status().includes(phase), 'requested protected phase');
        check(typeof globalThis.__nvP2SessionPhase === 'function', 'Session phase binding is unavailable');
        globalThis.__nvP2SessionPhase(phase);
        await wait(() => { if (globalThis.__nvP2SessionPhaseFailure) throw Error('Session transition observation failed.'); return globalThis.__nvP2SessionPhaseArmed === true; }, 'session transition observation');
      }
      const expected = { 'enrollment-denial': 'No protected microphone was selected or enrollment failed.',
        'acquisition-denial': 'Protected acquisition was denied or failed.',
        'release-denial': 'Protected result release was denied or failed.',
        'lock-during-approval': 'Protected acquisition was denied or failed.',
        'corrupted-result': 'Released recording failed its transfer integrity check.',
        'partial-result': 'Released recording transfer is incomplete or malformed.',
        'lock-during-acquisition': 'Protected acquisition was denied or failed.',
        'switch-during-acquisition': 'Protected acquisition was denied or failed.',
        'switch-during-release': 'Protected result release was denied or failed.',
        'native-interruption': 'Protected acquisition was denied or failed.',
        'companion-interruption': 'Protected companion disconnected.',
        'companion-reconnection': 'Protected companion disconnected.' }[scenario];
      check(Boolean(expected), 'Unsupported negative scenario');
      await wait(() => status().includes(expected), 'protected rejection');
      check(action('apply').disabled, 'Rejected recording must not be applicable');
      if (scenario === 'companion-reconnection') await wait(async () => (await (await fetch('/api/instrumentation/handoff/status', { cache: 'no-store' })).json()).available === true, 'companion reconnection');
    }
  }
  check(equal(await disk(), expectedDisk), 'Stored WAV changed beyond the expected competing edit');
  if (cell.isConnected && scenario !== 'stale-disk-revision') check(equal(new Uint8Array(await (await fetch(audio())).arrayBuffer())), 'Open WAV changed during a rejected or cancelled operation');
  return { scenario, file: name, ...(switchedDocument ? { switchedDocument } : {}), checks: ['expected rejection or cancellation', 'stored WAV preserved', ...(scenario === 'stale-disk-revision' ? ['stale save rejected and edit retained'] : cell.isConnected ? ['open WAV unchanged'] : ['editor closed']), ...(switchedDocument ? ['destination WAV unchanged'] : [])] };
})()
