// Nodevision/scripts/inst-021-p2a-real-browser-case.mjs
// Inspect real passive browser inputs in a disposable ordinary WAV editor.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, label) => { for (let i = 0; i < 600; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  await (await import('/panels/createToolbar.mjs')).createToolbar();
  const media = navigator.mediaDevices, original = media?.getUserMedia; let captureAttempts = 0;
  if (media && original) media.getUserMedia = () => { captureAttempts++; throw Error('Capture is prohibited in this acceptance check.'); };
  try {
    const raw = media?.enumerateDevices ? await media.enumerateDevices() : [];
    const audio = raw.filter(item => item.kind === 'audioinput');
    const { createBrowserMicrophoneRecordingCatalog } = await import('/DeviceManagement/BrowserMicrophoneRecordingCatalog.mjs');
    const catalog = createBrowserMicrophoneRecordingCatalog();
    let inventory;
    try { await catalog.refresh(); inventory = catalog.catalog.list().map(item => ({ name: item.name, availability: item.availability })); }
    finally { catalog.dispose(); }
    await (await import('/TemplateSystem/TemplateApi.mjs')).createBlankFile('', 'p2a-discovery.wav', { sampleRate: 48000, channels: 1 });
    const workspace = await import('/panels/workspace.mjs'), manager = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
    (await wait(() => [...manager.querySelectorAll('#file-list a.file')].find(item => item.dataset.fullPath?.endsWith('p2a-discovery.wav')), 'WAV file')).click();
    await wait(() => String(window.NodevisionState?.selectedFile || '').endsWith('p2a-discovery.wav'), 'WAV selection');
    const menu = async heading => { document.querySelector('#global-toolbar [data-heading="Edit"] > button').click(); await pause(40); (await wait(() => document.querySelector(`[data-heading="${heading}"] > button`), heading)).click(); };
    await menu('Graphical Editing'); const cell = await wait(() => [...document.querySelectorAll('.panel-cell')].find(item => item.querySelector('[data-nv-wav-editor]')), 'WAV editor');
    await wait(() => cell.textContent.includes('Recording inputs available'), 'WAV ready'); await menu('Record Signal');
    const controls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'recording controls');
    const refresh = controls.querySelector('[data-wav-action="refresh-usb"]'), select = controls.querySelector('[data-wav-field="source"]'), start = controls.querySelector('[data-wav-action="start"]');
    await wait(() => !refresh.disabled, 'initial discovery');
    const handoff = await (await fetch('/api/instrumentation/handoff/status', { cache: 'no-store' })).json();
    const options = [...select.querySelectorAll('option[data-discovery-only="true"]')];
    let selection = false, preserved = false, controllerSelection = false;
    if (options.length) {
      const id = options[0].value; select.value = id; select.dispatchEvent(new Event('change', { bubbles: true }));
      selection = select.value === id && start.disabled && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty();
      refresh.click(); await wait(() => !refresh.disabled, 'manual refresh'); preserved = select.value === id && start.disabled;
      document.querySelector('#global-toolbar [data-heading="View"] > button').click(); await pause(40);
      (await wait(() => document.querySelector('[data-heading="View Layers"] > button'), 'View Layers')).click();
      const radio = await wait(() => [...document.querySelectorAll('[data-wav-source]')].find(item => item.value === id), 'recording selection in Layers');
      controllerSelection = radio.checked && !radio.disabled;
    }
    if (captureAttempts) throw Error('A microphone capture was attempted.');
    if (inventory.length && (!options.length || !selection || !preserved || !controllerSelection)) throw Error('The editor did not retain the browser input selection.');
    return { browserAudioInputs: audio.map(item => ({ name: item.label || null })), catalogInputs: inventory,
      dropdownInputs: options.map(item => item.textContent), selectedWithoutCapture: selection, selectionPreserved: preserved, controllerSelection,
      captureAttempts, secureContext: isSecureContext, protectedHandoffState: handoff.state };
  } finally { if (media && original) media.getUserMedia = original; }
})()
