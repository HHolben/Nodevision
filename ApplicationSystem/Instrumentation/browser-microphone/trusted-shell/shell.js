// This fixed script is the only code that can position the microphone surface.
(() => {
  'use strict';
  const workspaceOrigin = document.body.dataset.workspaceOrigin, shellOrigin = document.body.dataset.shellOrigin;
  history.replaceState(null, '', document.body.dataset.reloadPath);
  const workspace = document.getElementById('workspace'), surface = document.getElementById('microphone'), recorder = document.getElementById('recorder');
  const bar = document.getElementById('recording-bar'), barStatus = document.getElementById('recording-bar-status'), review = document.getElementById('review-recording'), edit = document.getElementById('edit-settings');
  const guard = document.getElementById('activation-guard'), status = document.getElementById('activation-status'), proceed = document.getElementById('continue-microphone');
  const launchPattern = /^http:\/\/nodevision-microphone-[a-f0-9]{32}\.localhost:[0-9]+\/launch\/[a-f0-9]{64}$/;
  let recorderOrigin = '', mayOpen = true, authorized = false, guardTimer;
  const dirtyOwners = new Set(); let dirtyOverflow = false;
  addEventListener('beforeunload', event => {
    if (dirtyOverflow || dirtyOwners.size) { event.preventDefault(); event.returnValue = ''; }
  });
  function editWorkspace(offerReview, released = false) {
    clearInterval(guardTimer); guard.hidden = true; surface.hidden = true; workspace.inert = false;
    workspace.classList.remove('docked'); workspace.classList.toggle('recording-options', offerReview); bar.hidden = !offerReview; edit.disabled = false;
    barStatus.textContent = released ? 'Recording sent to the WAV editor. Choose Apply recording or Discard recording.' : 'Microphone authorized. Set the WAV options, then choose Review recording.';
  }
  function protectWorkspace() {
    // Inertness prevents new input, not script execution. The top-level
    // browser activation state also covers prior activations in descendants.
    workspace.inert = true; workspace.classList.remove('recording-options'); bar.hidden = true; surface.hidden = true; guard.hidden = false; proceed.disabled = true;
    status.textContent = 'Preparing the microphone panel. Please wait for Continue to microphone.';
    clearInterval(guardTimer);
    const check = () => {
      if (navigator.userActivation && !navigator.userActivation.isActive) {
        clearInterval(guardTimer); status.textContent = authorized ? 'Continue to the microphone panel to check recording readiness.' : 'Continue to the microphone panel to select and authorize your input.'; proceed.disabled = false;
      }
    };
    guardTimer = setInterval(check, 100); check();
  }
  proceed.addEventListener('click', event => {
    if (!event.isTrusted || proceed.disabled || guard.hidden) return;
    guard.hidden = true; surface.hidden = false;
    surface.classList.toggle('docked', authorized); workspace.classList.toggle('docked', authorized); edit.hidden = !authorized;
    if (authorized) workspace.contentWindow.postMessage({ type: 'nodevision-microphone-draft-needed' }, workspaceOrigin);
  });
  review.addEventListener('click', event => { if (event.isTrusted && authorized) protectWorkspace(); });
  edit.addEventListener('click', event => {
    if (!event.isTrusted || !authorized || !recorderOrigin || edit.disabled) return;
    edit.disabled = true; recorder.contentWindow.postMessage({ type: 'nodevision-microphone-edit-request' }, recorderOrigin);
  });
  addEventListener('message', event => {
    if (event.source === workspace.contentWindow && event.origin === workspaceOrigin && event.data && typeof event.data === 'object') {
      if (event.data.type === 'nodevision-shell-hello') workspace.contentWindow.postMessage({ type: 'nodevision-shell-ready' }, workspaceOrigin);
      if (event.data.type === 'nodevision-shell-dirty-owner' && typeof event.data.id === 'string' && /^[a-f0-9-]{36}$/.test(event.data.id) && typeof event.data.dirty === 'boolean') {
        if (event.data.dirty) { if (dirtyOwners.size < 256 || dirtyOwners.has(event.data.id)) dirtyOwners.add(event.data.id); else dirtyOverflow = true; }
        else dirtyOwners.delete(event.data.id);
      }
      if (event.data.type === 'nodevision-shell-open-microphone' && typeof event.data.nonce === 'string' && typeof event.data.url === 'string' && launchPattern.test(event.data.url)) {
        const accepted = mayOpen;
        if (accepted) { const url = new URL(event.data.url); mayOpen = false; authorized = false; recorderOrigin = url.origin; recorder.src = url.href; surface.classList.remove('docked'); workspace.classList.remove('docked'); protectWorkspace(); }
        workspace.contentWindow.postMessage({ type: 'nodevision-shell-open-result', nonce: event.data.nonce, accepted }, workspaceOrigin);
      }
      if (event.data.type === 'nodevision-shell-recording-draft' && recorderOrigin) recorder.contentWindow.postMessage({ type: 'nodevision-microphone-draft', draft: event.data.draft, reason: typeof event.data.reason === 'string' ? event.data.reason : '' }, recorderOrigin);
    } else if (event.source === recorder.contentWindow && event.origin === recorderOrigin) {
      if (event.data?.type === 'nodevision-microphone-authorized') { authorized = true; editWorkspace(true); workspace.contentWindow.postMessage({ type: 'nodevision-microphone-draft-needed' }, workspaceOrigin); }
      if (event.data?.type === 'nodevision-microphone-invalidated') { mayOpen = true; authorized = false; editWorkspace(false); }
      if (event.data?.type === 'nodevision-microphone-released') editWorkspace(true, true);
      if (event.data?.type === 'nodevision-microphone-edit-ready') editWorkspace(authorized);
      if (event.data?.type === 'nodevision-microphone-record-request') workspace.contentWindow.postMessage({ type: 'nodevision-microphone-record-request' }, workspaceOrigin);
      if (event.data?.type === 'nodevision-microphone-draft-needed') workspace.contentWindow.postMessage({ type: 'nodevision-microphone-draft-needed' }, workspaceOrigin);
      if (event.data?.type === 'nodevision-microphone-dismiss') { mayOpen = true; authorized = false; editWorkspace(false); surface.classList.remove('docked'); }
    }
  });
  workspace.src = `${workspaceOrigin}/index.html?nodevisionShell=${encodeURIComponent(shellOrigin)}`;
})();
