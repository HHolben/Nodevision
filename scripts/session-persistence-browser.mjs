// Exercise the real Session editor and persistence worker with disposable user data.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK', name); };
  const wait = async (fn, label) => { for (let i = 0; i < 400; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error('Timeout: ' + label); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const api = await import('/Sessions/SessionApi.mjs'), controller = await import('/Sessions/SessionController.mjs');
  const created = await api.createUserSession('Persistence test');
  const open = async () => {
    const panel = await controller.openSessionEditor('user', created.id);
    return {panel, input:await wait(() => panel.querySelector('.nv-session-source'), 'Session source'), save:panel.querySelector('.nv-session-toolbar button'), status:panel.querySelector('.nv-session-status')};
  };
  const edit = (owner, value) => { owner.input.value = value; owner.input.dispatchEvent(new Event('input', {bubbles:true})); };
  const disk = () => api.readSession('user', created.id);
  const first = await open(); check(first.input.value === created.source, 'Session editor loads the original source');
  edit(first, '// toolbar save\n'); first.save.click();
  await wait(() => first.status.textContent === 'Saved ' + created.id, 'Session save');
  check((await disk()).source === '// toolbar save\n', 'Session toolbar saves through the worker');
  edit(first, '// failed save\n'); const originalFetch = window.fetch;
  window.fetch = (url, options) => String(url) === '/api/sessions/save' ? Promise.resolve(new Response('{"error":"injected failure"}', {status:503})) : originalFetch(url, options);
  try { first.save.click(); await wait(() => first.status.textContent === 'injected failure', 'Session failure'); }
  finally { window.fetch = originalFetch; }
  check(first.input.value === '// failed save\n' && (await disk()).source === '// toolbar save\n', 'Session failure retains edits and disk');
  let release; window.fetch = (url, options) => String(url) === '/api/sessions/save' ? new Promise(resolve => { release = () => resolve(originalFetch(url, options)); }) : originalFetch(url, options);
  try { first.save.click(); await wait(() => release, 'held Session save'); edit(first, '// newer edit\n'); release(); await wait(() => first.status.textContent.includes('newer edits'), 'pending Session edit'); }
  finally { window.fetch = originalFetch; }
  check(first.input.value === '// newer edit\n' && (await disk()).source === '// failed save\n', 'Session pending save retains later changes');
  first.save.click(); await wait(() => first.status.textContent === 'Saved ' + created.id, 'Session second save');
  check((await disk()).source === '// newer edit\n', 'Session later edit saves with the advanced revision');
  const second = await open(); edit(first, '// first owner\n'); edit(second, '// second owner\n');
  second.save.click(); await wait(() => second.status.textContent === 'Saved ' + created.id, 'second Session save');
  first.save.click(); await wait(() => first.status.textContent.includes('changed on disk'), 'stale Session conflict');
  check(first.input.value === '// first owner\n' && (await disk()).source === '// second owner\n', 'stale Session owner retains edits and disk');
  const confirm = window.confirm; window.confirm = () => false;
  try { first.panel.querySelector('.panel-close-btn').click(); check(first.panel.isConnected && first.input.value.includes('first owner'), 'Session close cancellation preserves edits'); }
  finally { window.confirm = confirm; }
  first.panel.remove(); first.save.click(); await pause(100);
  check((await disk()).source === '// second owner\n', 'detached Session owner cannot start a save');
  second.panel.remove();
  const reopened = await open(); check(reopened.input.value === '// second owner\n', 'reopened Session reads the winning source'); reopened.panel.remove();
  const encoded = await api.createUserSession('Encoding test');
  await api.saveUserSession(encoded.id, '\ufeff// original\r\n', encoded.revision);
  const encodedPanel = await controller.openSessionEditor('user', encoded.id), encodedInput = encodedPanel.querySelector('.nv-session-source');
  const encodedSave = encodedPanel.querySelector('.nv-session-toolbar button'), encodedStatus = encodedPanel.querySelector('.nv-session-status');
  encodedInput.value = '// changed\n'; encodedInput.dispatchEvent(new Event('input', {bubbles:true})); encodedSave.click();
  await wait(() => encodedStatus.textContent === 'Saved ' + encoded.id, 'Session encoding save');
  const encodedDisk = await api.readSession('user', encoded.id);
  check(encodedDisk.textFormat.bom && encodedDisk.textFormat.newline === '\r\n' && encodedDisk.source === '// changed\r\n', 'Session save preserves UTF-8 BOM and CRLF');
  encodedPanel.remove();
  const invalidPanel = await controller.openSessionEditor('user', 'Invalid.NodevisionSession');
  const invalidInput = invalidPanel.querySelector('.nv-session-source'), invalidStatus = invalidPanel.querySelector('.nv-session-toolbar .nv-session-status');
  const invalidRevision = (await api.readSession('user', 'Invalid.NodevisionSession')).revision;
  invalidInput.value = '// local change\n'; invalidInput.dispatchEvent(new Event('input', {bubbles:true})); invalidPanel.querySelector('.nv-session-toolbar button').click();
  try { await wait(() => invalidStatus.textContent.includes('not valid UTF-8'), 'Session invalid encoding refusal'); }
  catch (error) { throw Error(`${error.message}: ${invalidStatus.textContent}`); }
  check((await api.readSession('user', 'Invalid.NodevisionSession')).revision === invalidRevision, 'Session invalid encoding refuses replacement'); invalidPanel.remove();
  return {checks};
})()
