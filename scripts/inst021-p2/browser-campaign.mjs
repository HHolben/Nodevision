// Nodevision/scripts/inst021-p2/browser-campaign.mjs
// Drive the ordinary editor against a separately started production workspace.
import { spawn, spawnSync } from 'node:child_process';
import { access, lstat, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { readRootControlledFile } from '../../ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.mjs';
import { readQualificationAudio } from '../../ApplicationSystem/Instrumentation/deployment/PhysicalQualificationAudio.mjs';
import { parsePhysicalDeploymentPolicy } from '../../ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs';
import { mutateReleasedChunk } from './mutate-result.mjs';
import { observeProtectedSession } from './session-observer.mjs';
import { assertDisposableWorkspace, readInterruptedWav } from './workspace-safety.mjs';

const runtime = process.env.NV_P2_RUNTIME_ROOT, rawUrl = process.env.NV_P2_WORKSPACE_URL;
const scenario = process.argv[2] || 'success';
const scenarios = new Set(['success', 'instrumentation-disabled', 'incorrect-audio-configuration', 'missing-synthetic-microphone', 'cancel-before-activation', 'concurrent-acquisition', 'cancel-during-acquisition', 'cancel-during-transfer', 'editor-closure', 'document-switch', 'stale-disk-revision', 'enrollment-denial', 'acquisition-denial', 'release-denial', 'corrupted-result', 'partial-result', 'lock-during-approval', 'lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release', 'native-interruption', 'companion-interruption', 'companion-reconnection', 'workspace-interruption']);
// The shared reviewing state cannot identify the acquisition-approval dialog.
// Keep that draft unavailable until its exact phase can be observed.
scenarios.delete('lock-during-approval');
if (process.argv.length > 3 || !scenarios.has(scenario)) throw Error(`Choose one campaign case: ${[...scenarios].join(', ')}.`);
if (!runtime || !rawUrl || typeof WebSocket !== 'function') throw Error('Set NV_P2_RUNTIME_ROOT to a disposable /tmp/nv-p2-workspace-* root and NV_P2_WORKSPACE_URL to its loopback URL; Node WebSocket is required.');
await assertDisposableWorkspace(runtime);
const url = new URL(rawUrl);
if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('A plain loopback workspace URL is required.');
const virt = spawnSync('/usr/bin/systemd-detect-virt', ['--vm'], { encoding: 'utf8' });
if (virt.status !== 0 || !['qemu', 'kvm'].includes(virt.stdout.trim())) throw Error('Run only in the disposable QEMU/KVM guest.');
if ((await readRootControlledFile('/etc/nodevision-instrumentation/p2-disposable-guest', 128)).toString('utf8') !== 'inst021-p2-disposable-guest-v1\n') throw Error('The disposable guest marker is missing or invalid.');
try { await lstat('/dev/snd'); throw Error('A sound-device directory is present; disconnect all physical and emulated sound devices.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
try { await lstat('/dev/dsp'); throw Error('An OSS audio device is present.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
let qualificationAudio, expectedFault = false;
try { qualificationAudio = await readQualificationAudio(); }
catch (error) {
  const wrongConfig = scenario === 'incorrect-audio-configuration' && error.message === 'Clocked qualification audio files differ from their reviewed policy.';
  const missingPlugin = scenario === 'missing-synthetic-microphone' && error.code === 'ENOENT' && error.path === '/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so';
  if (!wrongConfig && !missingPlugin) throw error;
  expectedFault = true;
}
if (!qualificationAudio && !expectedFault) throw Error('The root-controlled clocked qualification endpoint is not configured.');
if (['incorrect-audio-configuration', 'missing-synthetic-microphone'].includes(scenario) && !expectedFault) throw Error('The expected qualification audio fault is absent.');
if (scenario !== 'instrumentation-disabled') {
  const policy = parsePhysicalDeploymentPolicy(await readRootControlledFile('/etc/nodevision-instrumentation/microphone-policy.json', 16384));
  if (process.getuid?.() !== policy.ordinaryUid) throw Error('Run the browser campaign as the configured ordinary workspace identity.');
}
const filename = `p2-qualified-${Date.now()}-${process.pid}.wav`, wav = join(runtime, 'Notebook', filename);
try { await access(wav); throw Error('The output WAV already exists.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const temp = await mkdtemp('/tmp/nv-p2-chromium-'); let browser, ws, sessionObserver, sentinelInfo;
const sentinelName = `p2-workspace-check-${randomBytes(16).toString('hex')}.txt`, sentinel = join(runtime, 'Notebook', sentinelName);
const sentinelValue = randomBytes(32).toString('hex');
try {
  await writeFile(sentinel, sentinelValue, { flag: 'wx', mode: 0o600 }); sentinelInfo = await lstat(sentinel, { bigint: true });
  if (['lock-during-approval', 'lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release'].includes(scenario)) sessionObserver = await observeProtectedSession();
  browser = spawn('/usr/bin/chromium', ['--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${temp}`, url.href], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium startup timed out.')), 30000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.once('exit', () => reject(Error('Chromium exited.'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0, intercept, intercepted = false, interceptionError, proposalCaptured = false, proposalCaptureError, checkpoint, checkpointError, phaseSeen = false, phaseError; const pending = new Map(), requestIds = new Set();
  const failPending = () => { for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error('Chromium debugging connection closed.')); } pending.clear(); };
  ws.onclose = failPending; ws.onerror = failPending;
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Network.requestWillBeSent') {
      const request = message.params?.request;
      if (scenario === 'concurrent-acquisition' && !proposalCaptured && request?.method === 'POST' && /\/api\/instrumentation\/handoff\/requests$/.test(request.url || '') && typeof request.postData === 'string' && request.postData.length <= 8192) {
        proposalCaptured = true;
        void call('Runtime.evaluate', { expression: `globalThis.__nvP2ConcurrentProposal=${JSON.stringify(request.postData)}` }, message.sessionId).catch(error => { proposalCaptureError = error; });
      }
      const match = /\/api\/instrumentation\/handoff\/requests\/([a-f0-9]{48})(?:\/|$)/.exec(message.params?.request?.url || '');
      if (match) requestIds.add(match[1]);
    }
    if (message.method === 'Fetch.requestPaused' && intercept) void intercept(message.params).catch(error => { interceptionError = error; });
    if (scenario === 'workspace-interruption' && message.method === 'Runtime.bindingCalled' && message.params?.name === '__nvP2Checkpoint') {
      void (async () => {
        if (checkpoint) throw Error('Duplicate workspace interruption checkpoint.');
        const value = JSON.parse(message.params.payload); checkpoint = { name: value.file, ...(await readInterruptedWav(runtime, value.file)) };
        const hash = createHash('sha256').update(checkpoint.bytes).digest('hex');
        await call('Runtime.evaluate', { expression: `globalThis.__nvP2CheckpointReady=${JSON.stringify(hash)}` }, message.sessionId);
        process.stderr.write('Workspace checkpoint ready. Stop the ordinary workspace from a separate guest terminal without switching away from the protected desktop.\n');
      })().catch(error => { checkpointError = error; });
    }
    if (sessionObserver && message.method === 'Runtime.bindingCalled' && message.params?.name === '__nvP2SessionPhase') {
      void (async () => {
        const expected = scenario === 'switch-during-release' ? 'Waiting for protected result release' : 'Protected acquisition in progress';
        if (phaseSeen || message.params.payload !== expected) throw Error('Invalid protected session phase checkpoint.');
        phaseSeen = true; await sessionObserver.arm();
        const phase = await call('Runtime.evaluate', { expression: `document.querySelector('#sub-toolbar [data-wav-recording="status"]')?.textContent.includes(${JSON.stringify(expected)}) === true`, returnByValue: true }, message.sessionId);
        if (phase.exceptionDetails || phase.result.value !== true) throw Error('The protected request left the requested phase before the checkpoint was armed.');
        await call('Runtime.evaluate', { expression: 'globalThis.__nvP2SessionPhaseArmed=true' }, message.sessionId);
        process.stderr.write(`Protected phase observed (${expected}); perform the requested lock or desktop switch now.\n`);
      })().catch(error => { phaseError = error; void call('Runtime.evaluate', { expression: 'globalThis.__nvP2SessionPhaseFailure=true' }, message.sessionId).catch(() => {}); });
    }
    const item = pending.get(message.id); if (!item) return; pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result);
  };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`Chromium ${method} timed out.`)); }, method === 'Runtime.evaluate' ? 420000 : 30000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }), error => { if (error) { clearTimeout(timer); pending.delete(id); reject(error); } });
  });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page'); if (!target) throw Error('Chromium page unavailable.');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Network.enable', {}, sessionId);
  if (scenario === 'workspace-interruption') await call('Runtime.addBinding', { name: '__nvP2Checkpoint' }, sessionId);
  if (['lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release'].includes(scenario)) await call('Runtime.addBinding', { name: '__nvP2SessionPhase' }, sessionId);
  if (['corrupted-result', 'partial-result', 'cancel-during-transfer'].includes(scenario)) {
    intercept = async params => {
      if (intercepted) { await call('Fetch.continueRequest', { requestId: params.requestId }, sessionId); return; }
      try {
        if (scenario === 'cancel-during-transfer') {
          const cancelled = await call('Runtime.evaluate', { expression: `(()=>{const button=document.querySelector('#sub-toolbar [data-wav-action="cancel"]');if(!button||button.disabled)throw Error('Cancellation is unavailable during result transfer');button.click();globalThis.__nvP2TransferCancelled=true;})()`, userGesture: true }, sessionId);
          if (cancelled.exceptionDetails) throw Error('The ordinary editor could not cancel its pending result transfer.');
          intercepted = true;
          await call('Fetch.continueRequest', { requestId: params.requestId }, sessionId);
          return;
        }
        const response = await call('Fetch.getResponseBody', { requestId: params.requestId }, sessionId);
        const body = mutateReleasedChunk(Buffer.from(response.body, response.base64Encoded ? 'base64' : 'utf8'), scenario);
        intercepted = true;
        await call('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }], body: body.toString('base64') }, sessionId);
      } catch (error) { await call('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' }, sessionId).catch(() => {}); throw error; }
    };
    await call('Fetch.enable', { patterns: [{ urlPattern: '*\/api\/instrumentation\/handoff\/requests\/*\/result\/*', requestStage: 'Response' }] }, sessionId);
  }
  const instruction = { success: 'Approve every protected review, then return after release.', 'enrollment-denial': 'Approve proposal and selection; deny enrollment.', 'acquisition-denial': 'Approve proposal, selection and enrollment; deny acquisition.', 'release-denial': 'Approve through acquisition; deny result release.', 'corrupted-result': 'Approve every protected review; automation will corrupt one ordinary-workspace HTTP result chunk.', 'partial-result': 'Approve every protected review; automation will truncate one ordinary-workspace HTTP result chunk.', 'lock-during-approval': 'Approve enrollment, then lock the protected session while acquisition authorization is awaiting review.', 'lock-during-acquisition': 'Approve through acquisition and lock the protected session while it is recording.', 'switch-during-acquisition': 'Approve through acquisition and switch away from the protected desktop while it is recording.', 'switch-during-release': 'Approve through acquisition and switch away while result-release review is pending.', 'cancel-before-activation': 'Confirm the ordinary proposal; remain on the ordinary desktop.', 'concurrent-acquisition': 'Confirm the ordinary proposal; remain on the ordinary desktop while the driver submits a second matching proposal.', 'cancel-during-acquisition': 'Approve through acquisition; automation will cancel during recording.', 'cancel-during-transfer': 'Approve all reviews; automation will briefly hold one ordinary result response and cancel the editor while transfer is pending.', 'editor-closure': 'Confirm the ordinary proposal and the editor-close prompt; remain on the ordinary desktop.', 'document-switch': 'Confirm the ordinary proposal and the editor-close prompt while switching to a second disposable WAV; remain on the ordinary desktop.', 'stale-disk-revision': 'Approve all protected reviews; after return, reject both save-conflict overwrite/copy prompts and dismiss the failure alert.', 'instrumentation-disabled': 'Use a workspace whose instrumentation policy is absent.', 'incorrect-audio-configuration': 'Keep the protected launcher stopped while the stage checks the intentionally altered guest ALSA configuration.', 'missing-synthetic-microphone': 'Keep the protected launcher stopped while the stage checks the temporarily missing guest synthetic plugin.', 'native-interruption': 'Approve through acquisition, then interrupt the native host process during recording.', 'companion-interruption': 'Approve through acquisition, then stop the protected launcher during recording.', 'companion-reconnection': 'Approve through acquisition, stop the protected launcher during recording, then restart it.', 'workspace-interruption': 'Approve through acquisition; when the checkpoint is ready, stop the ordinary workspace from another guest terminal without switching desktops.' }[scenario];
  process.stderr.write(`Case ${scenario}: log into Nodevision and confirm any ordinary proposal. ${instruction} Wait for the switch-to-protected-desktop message before switching.\n`);
  if (['lock-during-acquisition', 'switch-during-acquisition', 'switch-during-release'].includes(scenario)) process.stderr.write('Wait for the protected phase checkpoint in this terminal before performing the requested lock or switch.\n');
  const body = await readFile(new URL(scenario === 'success' ? './browser-case.mjs' : './browser-negative-case.mjs', import.meta.url), 'utf8');
  const expression = `(async()=>{globalThis.__nvP2SuccessName=${JSON.stringify(filename)};globalThis.__nvP2NegativeScenario=${JSON.stringify(scenario)};for(let i=0;i<14400;i++){const shell=document.querySelector('#app-shell');if(shell&&!shell.classList.contains('hidden'))break;if(i===14399)throw Error('Login timed out');await new Promise(r=>setTimeout(r,25));}const proof=await fetch('/Notebook/${sentinelName}?qualification-check',{cache:'no-store'});if(!proof.ok||(await proof.text())!==${JSON.stringify(sentinelValue)})throw Error('The workspace URL does not serve the disposable Notebook');return await (\n${body}\n);})()`;
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (scenario !== 'success') {
    const value = result.result.value;
    if (!value || value.scenario !== scenario || !Array.isArray(value.checks) || value.checks.length < 2) throw Error('Negative case did not report its expected checks.');
    if (['corrupted-result', 'partial-result', 'cancel-during-transfer'].includes(scenario) && (!intercepted || interceptionError)) throw Error(`Result interception did not complete: ${interceptionError?.message || 'chunk not observed'}`);
    if (scenario === 'concurrent-acquisition' && (!proposalCaptured || proposalCaptureError)) throw Error('The original proposal could not be captured for the concurrent request.');
    if (sessionObserver) {
      const state = sessionObserver.snapshot();
      if (scenario !== 'lock-during-approval' && (!phaseSeen || phaseError)) throw Error(`Protected phase checkpoint failed: ${phaseError?.message || 'phase not observed'}`);
      if (!state.activeSeen || (scenario.startsWith('lock-') ? !state.locked : !state.switched)) throw Error('The required protected logind transition was not observed.');
      value.checks.push(scenario.startsWith('lock-') ? 'protected lock observed by logind' : 'protected session switch observed by logind');
    }
    if (scenario === 'workspace-interruption') {
      if (checkpointError || !checkpoint || checkpoint.name !== value.file || requestIds.size !== 1) throw Error('Workspace interruption checkpoint was not captured.');
      const after = await readInterruptedWav(runtime, value.file);
      if (after.dev !== checkpoint.dev || after.ino !== checkpoint.ino || !after.bytes.equals(checkpoint.bytes)) throw Error('The stored WAV changed during workspace interruption.');
      let refused = false;
      try { await fetch(url, { signal: AbortSignal.timeout(3000) }); }
      catch (error) { refused = error.cause?.code === 'ECONNREFUSED'; }
      if (!refused) throw Error('The ordinary workspace listener was not confirmed stopped.');
      value.checks.push('stored WAV preserved', 'workspace listener unavailable');
    } else if (!['instrumentation-disabled', 'incorrect-audio-configuration', 'missing-synthetic-microphone'].includes(scenario)) {
      if (requestIds.size !== 1) throw Error('The negative case did not observe exactly one production handoff request.');
      const token = [...requestIds][0];
      const cleanupExpression = `(async()=>{const base='/api/instrumentation/handoff/requests/${token}';for(let i=0;i<100;i++){const response=await fetch(base,{cache:'no-store'});if(!response.ok)throw Error('Request status unavailable');const state=(await response.json()).state;if(['cancelled','failed','expired'${scenario === 'stale-disk-revision' ? ",'consumed'" : ''}].includes(state)){const result=await fetch(base+'/result',{method:'POST'});return {state,resultStatus:result.status};}await new Promise(r=>setTimeout(r,100));}throw Error('Request did not reach a terminal state');})()`;
      const cleanup = await call('Runtime.evaluate', { expression: cleanupExpression, awaitPromise: true, returnByValue: true }, sessionId);
      if (cleanup.exceptionDetails || cleanup.result.value?.resultStatus !== 409) throw Error('Cancelled or failed handoff retained a retrievable result.');
      if (scenario === 'stale-disk-revision' && cleanup.result.value?.state !== 'consumed') throw Error('The stale-save case did not finish its production result transfer.');
      value.checks.push('terminal request and unavailable result');
    }
    console.log(JSON.stringify({ campaign: 'inst-021-p2-installed-browser-negative', passed: true, ...value,
      ...(['incorrect-audio-configuration', 'missing-synthetic-microphone'].includes(scenario) ? { scope: 'workspace UI check only; the stage additionally verifies the installed gate and restoration' } : {}),
      physicalAcceptance: false, p2Complete: false }));
  } else {
  if (requestIds.size !== 1) throw Error('The successful campaign did not observe exactly one production handoff request.');
  const token = [...requestIds][0], beforeReplay = await readFile(wav);
  const replayExpression = `(async()=>{const base='/api/instrumentation/handoff/requests/${token}/result';const duplicate=await fetch(base,{method:'POST',credentials:'same-origin'});const replay=await fetch(base+'/0/1',{credentials:'same-origin'});return {duplicate:duplicate.status,replay:replay.status};})()`;
  const replay = await call('Runtime.evaluate', { expression: replayExpression, awaitPromise: true, returnByValue: true }, sessionId);
  if (replay.exceptionDetails || replay.result.value?.duplicate !== 409 || replay.result.value?.replay !== 409 || !beforeReplay.equals(await readFile(wav))) throw Error('Duplicate result or replay was not rejected without changing the saved WAV.');
  const inspect = spawnSync('/usr/bin/python3', ['-I', fileURLToPath(new URL('./inspect-stereo.py', import.meta.url)), wav], { encoding: 'utf8', timeout: 10000 });
  if (inspect.status !== 0) throw Error(inspect.stderr || inspect.stdout || 'Independent PCM inspection failed.');
  const pcm = JSON.parse(inspect.stdout); if (pcm.passed !== true || pcm.inspectedFrames !== 240000) throw Error('Independent PCM inspection returned an invalid result.');
  console.log(JSON.stringify({ campaign: 'inst-021-p2-installed-browser', passed: true, file: filename, checks: [...result.result.value.checks, 'duplicate result and replay rejected'], independentPcm: pcm, physicalAcceptance: false, p2Complete: false }));
  }
} finally {
  sessionObserver?.stop(); ws?.close(); browser?.kill('SIGTERM');
  if (browser) await new Promise(resolve => { if (browser.exitCode !== null) return resolve(); browser.once('exit', resolve); setTimeout(resolve, 2000).unref(); });
  try { if (sentinelInfo) { const current = await lstat(sentinel, { bigint: true }).catch(() => null); if (current?.isFile() && current.dev === sentinelInfo.dev && current.ino === sentinelInfo.ino) await unlink(sentinel); } }
  finally { await rm(temp, { recursive: true, force: true }); }
}
