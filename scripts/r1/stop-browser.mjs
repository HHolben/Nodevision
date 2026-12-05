// Nodevision/scripts/r1/stop-browser.mjs
// Wait for a test-owned browser to exit before removing its disposable profile.
export async function stopBrowser(browser) {
  if (!browser || browser.exitCode !== null || browser.signalCode !== null) return;
  await new Promise((resolve, reject) => {
    let timer;
    const done = () => { clearTimeout(timer); resolve(); };
    browser.once('exit', done);
    if (!browser.kill('SIGTERM')) { browser.removeListener('exit', done); resolve(); return; }
    timer = setTimeout(() => {
      if (!browser.kill('SIGKILL')) { browser.removeListener('exit', done); reject(Error('Unable to stop test browser')); }
    }, 5000);
  });
}
