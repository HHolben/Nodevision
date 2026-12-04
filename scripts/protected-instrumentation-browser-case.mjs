// Nodevision/scripts/protected-instrumentation-browser-case.mjs
// This browser expression exercises the protected simulation-only recorder without accessing hardware.
(async () => {
  const checks = [], check = (value, message) => { if (!value) throw Error(message); checks.push(message); };
  const wait = async (predicate, label) => { for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error(label); };
  const click = id => document.getElementById(id).click(), info = () => document.getElementById('document-info').textContent;
  const status = () => document.getElementById('status').textContent;
  check(isSecureContext && window.opener === null && location.hostname === '127.0.0.1', 'fresh protected top-level loopback context');
  const policy = document.permissionsPolicy || document.featurePolicy;
  check(policy && policy.allowsFeature('microphone') === false, 'microphone permission policy is disabled');
  let blocked = false; try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { blocked = true; }
  check(blocked, 'browser microphone acquisition is denied');
  await wait(() => info().includes('0 frames'), 'protected recorder did not initialize');
  check(info().includes('0 frames'), 'new in-memory WAV is empty');
  click('discover'); await wait(() => status().startsWith('Discovery:'), 'discovery did not finish');
  check(status().includes('Physical acquisition remains disabled'), 'passive device discovery does not authorize acquisition');
  click('export'); await wait(() => status().includes('direct user action'), 'synthetic export was not rejected');
  check(status().includes('direct user action'), 'synthetic export cannot release recording');
  const previous = info(); window.postMessage({ operation: 'readSamples', approve: true }, '*');
  await new Promise(resolve => setTimeout(resolve, 100)); check(info() === previous, 'untrusted message cannot invoke recorder operations');
  let networkDenied = false; try { await fetch('/api/recording'); } catch { networkDenied = true; }
  check(networkDenied, 'protected document cannot connect to a persistence API');
  return { checks, status: status(), frames: info() };
})()
