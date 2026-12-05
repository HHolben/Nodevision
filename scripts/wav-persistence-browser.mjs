// Nodevision/scripts/wav-persistence-browser.mjs
// Exercise a WAV editor in an authenticated production application with disposable audio.
(async () => {
  const wait = async (predicate, label) => { for (let i = 0; i < 400; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  const checks = [];
  const form = document.querySelector('#login-form'); form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { renderEditor } = await import('/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs');
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:400px'; document.body.append(host);
  if (window.__nvWavVisualCapture) host.style.cssText += ';position:fixed;top:90px;left:10px;z-index:9999;background:white';
  let cleanup = await renderEditor('probe.wav', host);
  const action = name => host.querySelector(`[data-wav-action="${name}"]`), field = name => host.querySelector(`[data-wav-field="${name}"]`);
  await wait(() => host.textContent.includes('Simulated recording available') && [...host.querySelectorAll('button')].some(button => button.textContent === 'Record' && !button.disabled), 'WAV editor ready');
  if (window.__nvWavVisualCapture) { window.__nvWavVisualReady = true; await new Promise(resolve => { window.__nvWavVisualResume = resolve; }); }
  const before = new Uint8Array(await fetch('/Notebook/probe.wav?before', { cache:'no-store' }).then(r => r.arrayBuffer()));
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
  field('start').value = '0.02'; field('duration').value = '0.04'; action('start').click();
  await wait(() => host.textContent.includes('Simulated acquisition'), 'capture started');
  await new Promise(resolve => setTimeout(resolve, 20)); action('stop').click();
  await wait(() => !action('apply').disabled, 'capture review'); action('apply').click();
  const api = host.querySelector('[data-nv-wav-editor]').__nvWavApi;
  check(api.isDirty(), 'recording marks the owning editor dirty');
  const unsaved = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  const offset = 44 + 960 * 4;
  check(unsaved.slice(0, offset).every((v, i) => v === before[i]), 'overwrite retains preceding PCM');
  check(unsaved.some((v, i) => i >= offset && (i - 44) % 4 < 2 && v !== before[i]), 'recording changes destination PCM');
  check(unsaved.every((v, i) => i < 44 || (i - 44) % 4 < 2 || v === before[i]), 'unmapped stereo channel is unchanged');
  const originalFetch = window.fetch;
  window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response(JSON.stringify({ code:'PERSISTENCE_METADATA_UNAVAILABLE', error:'Metadata cannot be preserved.' }), { status:409, headers:{'Content-Type':'application/json'} })) : originalFetch(url, options);
  let rejected = false; try { await api.save(); } catch { rejected = true; } finally { window.fetch = originalFetch; }
  check(rejected && api.isDirty(), 'failed save retains dirty recording');
  check((new Uint8Array(await fetch('/Notebook/probe.wav?failed', { cache:'no-store' }).then(r => r.arrayBuffer()))).every((v,i) => v === before[i]), 'failed save preserves original bytes');
  check(await api.save(), 'production persistence saves recording');
  let saved = new Uint8Array(await fetch('/Notebook/probe.wav?saved', { cache:'no-store' }).then(r => r.arrayBuffer()));
  check(saved.length === unsaved.length && saved.every((v,i) => v === unsaved[i]), 'production persisted PCM matches editor snapshot');
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
  field('start').value = '0.04'; field('duration').value = '0.04'; action('start').click();
  await wait(() => host.textContent.includes('Simulated acquisition'), 'second capture started');
  await new Promise(resolve => setTimeout(resolve, 20)); action('stop').click();
  await wait(() => !action('apply').disabled, 'second capture review'); action('apply').click();
  const local = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  let encoded = ''; for (const byte of before) encoded += String.fromCharCode(byte);
  const external = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:'probe.wav', content:btoa(encoded), encoding:'base64', mimeType:'audio/wav' }) });
  check(external.ok, 'independent writer replaces WAV');
  const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false;
  try {
    let conflict = false; try { await api.save(); } catch { conflict = true; }
    const current = new Uint8Array(await fetch('/Notebook/probe.wav?external', { cache:'no-store' }).then(r => r.arrayBuffer()));
    check(conflict && api.isDirty() && current.every((byte, index) => byte === before[index]), 'stale WAV save retains the external bytes and local edit');
    window.confirm = () => true; window.prompt = () => 'wav-conflict-copy.wav';
    let copied = false; try { await api.save(); } catch { copied = true; }
    const copy = new Uint8Array(await fetch('/Notebook/wav-conflict-copy.wav', { cache:'no-store' }).then(r => r.arrayBuffer()));
    check(copied && api.isDirty() && copy.length === local.length && copy.every((byte, index) => byte === local[index]), 'WAV conflict copy persists local samples without replacing the source');
    let choices = [false, true]; window.confirm = () => choices.shift() ?? false;
    check(await api.save() && !api.isDirty(), 'explicit WAV overwrite resolves the real conflict');
  } finally { window.confirm = confirm; window.prompt = prompt; }
  saved = new Uint8Array(await fetch('/Notebook/probe.wav?resolved', { cache:'no-store' }).then(r => r.arrayBuffer()));
  check(saved.length === local.length && saved.every((byte, index) => byte === local[index]), 'resolved WAV contains the captured samples');
  cleanup(); host.innerHTML = ''; cleanup = await renderEditor('probe.wav', host);
  await wait(() => host.textContent.includes('Simulated recording available'), 'WAV reopen');
  check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === saved[i]), 'WAV editor reopens saved bytes');
  cleanup(); host.remove();
  return { checks, byteLength: saved.length };
})()
