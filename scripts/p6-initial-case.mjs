(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (check, label) => { for (let i = 0; i < 500; i++) { if (check()) return; await sleep(20); } throw Error('Timed out: ' + label); };
  const form = document.querySelector('#login-form');
  form.elements.username.value = 'admin';
  form.elements.password.value = 'admin';
  form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell').classList.contains('hidden'), 'login');
  await wait(() => document.querySelector('#global-toolbar .toolbar-main-button'), 'initial toolbar');
  await sleep(500);
  const toolbar = await import('/panels/createToolbar.mjs');
  const start = performance.now();
  await toolbar.createToolbar();
  const initialized = performance.now() - start;
  const root = document.querySelector('#global-toolbar');
  const menusBeforeOpen = root.querySelectorAll('.toolbar-dropdown-panel').length;
  const file = root.querySelector('[data-heading="File"]');
  if (!file) throw Error('File heading missing after toolbar initialization');
  const menuStart = performance.now();
  file.dispatchEvent(new MouseEvent('mouseenter'));
  const firstFileOpen = performance.now() - menuStart;
  const panel = file.querySelector(':scope > .toolbar-dropdown-panel');
  if (!panel || panel.style.display !== 'block') throw Error('File menu did not open after initialization');
  const nested = panel.querySelector('[data-heading="Import"]');
  if (!nested) throw Error('Import heading missing');
  nested.dispatchEvent(new MouseEvent('mouseenter'));
  if (!nested.querySelector(':scope > .toolbar-dropdown-panel')?.textContent.includes('From Phone')) throw Error('Nested menu did not open');
  const user = root.querySelector('[data-heading="User"]');
  if (!user) throw Error('Logical User heading is missing after identity decoration');
  user.dispatchEvent(new MouseEvent('mouseenter'));
  if (!user.querySelector(':scope > .toolbar-dropdown-panel')?.textContent.includes('Profile')) throw Error('Decorated User menu did not open');
  const opened = [];
  for (const anchor of root.querySelectorAll('.toolbar-button--main-item')) {
    const button = anchor.querySelector(':scope > .toolbar-main-button');
    if (button?.getAttribute('aria-haspopup') !== 'menu') continue;
    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    if (anchor.querySelector(':scope > .toolbar-dropdown-panel')?.style.display !== 'block') throw Error('Menu failed to open: ' + anchor.dataset.heading);
    opened.push(anchor.dataset.heading);
  }
  return { initialized, menusBeforeOpen, firstFileOpen, opened, mainButtons: root.querySelectorAll('.toolbar-main-button').length };
})()
