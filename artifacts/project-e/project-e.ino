#include <WebServer.h>
#include <WiFi.h>
// @nodevision-iot-v3 eyJ2ZXJzaW9uIjozLCJib2FyZCI6ImVzcDMyLWRldi1tb2R1bGUiLCJwaW5zIjpbeyJuYW1lIjoiTEVEIiwiZ3BpbyI6NSwiZGlyZWN0aW9uIjoib3V0cHV0In1dLCJ2YXJpYWJsZXMiOlt7ImlkIjoiaWViYTlmZGI3ZDQyZjQ2NDhiNzAzMDU1NDRhNGUyYWFiIiwibmFtZSI6ImJsaW5rRW5hYmxlZCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJyZWFkIiwidHlwZSI6ImJvb2wifSx7ImlkIjoiaTViZDJhYmE0NWY1MTRkNzA4MGRiZDEyNzUzY2VmNzFiIiwibmFtZSI6ImxlZFN0YXRlIiwiaW5pdGlhbCI6ZmFsc2UsImFjY2VzcyI6InJlYWQiLCJ0eXBlIjoiYm9vbCJ9LHsiaWQiOiJpM2VhNzdmZjAzMjk2NGU2YWE3ZWQzYzAyODM0MDMyMmUiLCJuYW1lIjoid2FzRW5hYmxlZCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJwcml2YXRlIiwidHlwZSI6ImJvb2wifSx7ImlkIjoiaTU1ZTU5ZGYyMjVjMTQwOGY5YzhiODcxMjQ0NjQ4OWUwIiwibmFtZSI6InByZXZpb3VzTWlsbGlzIiwiaW5pdGlhbCI6MCwiYWNjZXNzIjoicHJpdmF0ZSIsInR5cGUiOiJ1aW50MzIifSx7ImlkIjoiaTFiMTE2MmJlZjQ5NTQwOWFhNzIzYmEzODU5YmNlNTA5IiwibmFtZSI6ImN1cnJlbnRNaWxsaXMiLCJpbml0aWFsIjowLCJhY2Nlc3MiOiJwcml2YXRlIiwidHlwZSI6InVpbnQzMiJ9LHsiaWQiOiJpYjA3Y2I0ZGM2NmQwNDU5ZWE0N2I2MTY0ZmIxOGExMDYiLCJuYW1lIjoiYmxpbmtJbnRlcnZhbCIsImluaXRpYWwiOjUwMCwiYWNjZXNzIjoicmVhZCIsInR5cGUiOiJ1aW50MzIifV0sIndpZGdldHMiOlt7ImlkIjoiaTRjMDY5ZDU3ZjkxYTQxYWNhOTg4NGIyNTI5NDdjZmJjIiwidHlwZSI6ImRpc3BsYXkiLCJsYWJlbCI6IkJsaW5rIGVuYWJsZWQiLCJ2YXJpYWJsZSI6ImllYmE5ZmRiN2Q0MmY0NjQ4YjcwMzA1NTQ0YTRlMmFhYiJ9LHsiaWQiOiJpY2Y1MDUyMTVhODg1NGQzZTlkZjA2NWU3ZTNiMzdhOTIiLCJ0eXBlIjoiZGlzcGxheSIsImxhYmVsIjoiTEVEIHN0YXRlIiwidmFyaWFibGUiOiJpNWJkMmFiYTQ1ZjUxNGQ3MDgwZGJkMTI3NTNjZWY3MWIifSx7ImlkIjoiaThlYjlkODg1ZGNlYzRiOWE5OTlkM2Q3MWZkMzNmZGMzIiwidHlwZSI6ImRpc3BsYXkiLCJsYWJlbCI6IkJsaW5rIGludGVydmFsIiwidmFyaWFibGUiOiJpYjA3Y2I0ZGM2NmQwNDU5ZWE0N2I2MTY0ZmIxOGExMDYifSx7ImlkIjoiaWVmNGQwMzIwY2EwYTQwNTRhNDM2MGNjYTFlNDU3Y2U1IiwidHlwZSI6ImJ1dHRvbiIsImxhYmVsIjoiRW5hYmxlL0Rpc2FibGUgQmxpbmsiLCJ2YXJpYWJsZSI6bnVsbH1dLCJibG9ja3MiOlt7ImlkIjoiYjdhNWMyMGY3NjIzYTQyYjdhMWIxYzRkOTFiNGRiZjYyIiwidHlwZSI6ImJ1dHRvbkNsaWNrZWQiLCJ4IjozNTksInkiOjEwLCJ2YXJpYWJsZSI6bnVsbCwicGluIjoiaWVmNGQwMzIwY2EwYTQwNTRhNDM2MGNjYTFlNDU3Y2U1In0seyJpZCI6ImJlMGNkNDA2MGE4ZjQ0OGJjODMzMzRiNDIwZTYwZjJhZCIsInR5cGUiOiJ0b2dnbGVCb29sZWFuIiwieCI6Mzk2LCJ5IjozNiwidmFyaWFibGUiOiJpZWJhOWZkYjdkNDJmNDY0OGI3MDMwNTU0NGE0ZTJhYWIiLCJwaW4iOm51bGx9XSwiY29ubmVjdGlvbnMiOlt7ImZyb20iOiJiN2E1YzIwZjc2MjNhNDJiN2ExYjFjNGQ5MWI0ZGJmNjIiLCJmcm9tUG9ydCI6ImV4ZWMiLCJ0byI6ImJlMGNkNDA2MGE4ZjQ0OGJjODMzMzRiNDIwZTYwZjJhZCIsInRvUG9ydCI6ImV4ZWMifV19
WebServer server(80);
const char devicePage[] = R"NV_PAGE(<!doctype html><html><head><meta charset="utf-8"><title>Web-controlled Blink</title></head><body><h1>Web-controlled Blink</h1>
<p>Blink enabled: <span id="enabledDisplay" data-nv-iot-widget="i4c069d57f91a41aca9884b252947cfbc">OFF</span></p><p>LED state: <span id="ledDisplay" data-nv-iot-widget="icf505215a8854d3e9df065e7e3b37a92">OFF</span></p><p>Blink interval: <span id="intervalDisplay" data-nv-iot-widget="i8eb9d885dcec4b9a999d3d71fd33fdc3">OFF</span></p><button id="toggleButton" data-nv-iot-widget="ief4d0320ca0a4054a4360cca1e457ce5">Enable/Disable Blink</button><!-- nv-fw-script begin 082f74a95666a3ebbc41d2fa2a240c75d35a29074e30882c15a235f0fa47ca6c -->
<script data-nv-runtime="1">
(() => {
  const displays = [{"id":"i4c069d57f91a41aca9884b252947cfbc","variable":"ieba9fdb7d42f4648b70305544a4e2aab"},{"id":"icf505215a8854d3e9df065e7e3b37a92","variable":"i5bd2aba45f514d7080dbd12753cef71b"},{"id":"i8eb9d885dcec4b9a999d3d71fd33fdc3","variable":"ib07cb4dc66d0459ea47b6164fb18a106"}], buttons = ["ief4d0320ca0a4054a4360cca1e457ce5"], controls = [];
  const node = id => document.querySelector('[data-nv-iot-widget="' + id + '"]');
  let pending = false, authorization = null, epoch = 0, sequence = 0, controlVersion = 0; const versions = new Map();
  const message = document.createElement('p'); message.setAttribute('role', 'status'); document.body.append(message);
  const form = document.createElement('form'), user = document.createElement('input'), pass = document.createElement('input'), signIn = document.createElement('button');
  user.placeholder = 'Username'; user.autocomplete = 'username'; user.setAttribute('aria-label', 'Username');
  pass.type = 'password'; pass.placeholder = 'Password'; pass.autocomplete = 'current-password'; pass.setAttribute('aria-label', 'Password');
  signIn.type = 'submit'; signIn.textContent = 'Sign in'; form.append(user, pass, signIn); document.body.append(form);
  function unavailable(text, targets = displays) { for (const item of targets) { const el = node(item.id); if (el) el.textContent = 'Unavailable'; } message.textContent = text; }
  function enableButtons(enabled) { for (const id of [...buttons, ...controls.map(item => item.id)]) { const el = node(id); if (el) el.disabled = !enabled; } }
  async function request(path, options = {}) {
    const response = await fetch(path, {...options, cache:'no-store', credentials:'same-origin', headers:{...(options.headers || {}), Authorization:authorization}});
    if (response.status === 403) { authorization = null; form.hidden = false; enableButtons(false); throw Error('Sign in failed'); }
    if (!response.ok) throw Error('Device request failed'); return response;
  }
  async function refresh(targets = displays) {
    if (!authorization) { unavailable('Sign in to load device state.', targets); return; }
    const currentEpoch = epoch, currentSequence = ++sequence; controlVersion = currentSequence; for (const item of targets) versions.set(item.id, currentSequence);
    try {
      const response = await request('/__nodevision/state'); const state = await response.json();
      if (currentEpoch !== epoch) return;
      for (const item of targets) { if (versions.get(item.id) !== currentSequence) continue; const el = node(item.id); if (el && typeof state[item.variable] === 'boolean') el.textContent = state[item.variable] ? (el.getAttribute('data-nv-iot-true') ?? 'ON') : (el.getAttribute('data-nv-iot-false') ?? 'OFF'); else if (el && Number.isInteger(state[item.variable]) && state[item.variable] >= 0 && state[item.variable] <= 4294967295) el.textContent = String(state[item.variable]); else throw Error('Missing state'); }
      if (controlVersion === currentSequence) for (const item of controls) { const el = node(item.id), value = state[item.variable]; if (!el || !Number.isInteger(value) || value < 0 || value > 4294967295) throw Error('Missing state'); if (document.activeElement !== el || pending) el.value = String(value); }
      form.hidden = true; enableButtons(!pending); message.textContent = '';
    } catch (_) { if (currentEpoch === epoch) unavailable('Device connection or sign-in failed.', targets.filter(item => versions.get(item.id) === currentSequence)); }
  }
  form.addEventListener('submit', async event => { event.preventDefault(); try { authorization = 'Basic ' + btoa(user.value + ':' + pass.value); } catch (_) { unavailable('Credentials must be ASCII.'); return; } pass.value = ''; await refresh(); });
  for (const id of buttons) { const el = node(id); if (!el) continue; el.type = 'button'; el.addEventListener('click', async () => {
    if (pending || !authorization) return; pending = true; ++epoch; enableButtons(false);
    try { await request('/__nodevision/action', {method:'POST', headers:{'X-Nodevision-Action':'1'}, body:new URLSearchParams({action:id})}); await refresh(); }
    catch (_) { await refresh(); message.textContent = 'Action failed.'; }
    finally { pending = false; enableButtons(Boolean(authorization)); }
  }); }
  for (const item of controls) { const el = node(item.id); if (!el) continue; el.addEventListener('keydown', event => { if (event.key === 'Enter' && el.type === 'number') { event.preventDefault(); el.blur(); } }); el.addEventListener('change', async () => {
    if (pending || !authorization) return; const value = el.value; if (!/^(0|[1-9][0-9]{0,9})$/.test(value)) { await refresh(); message.textContent = 'Invalid value.'; return; }
    pending = true; ++epoch; enableButtons(false);
    try { await request('/__nodevision/value', {method:'POST', headers:{'X-Nodevision-Action':'1'}, body:new URLSearchParams({control:item.id,value})}); await refresh(); }
    catch (_) { await refresh(); message.textContent = 'Update failed.'; }
    finally { pending = false; enableButtons(Boolean(authorization)); }
  }); }
  enableButtons(false); refresh();
  for (const item of displays) { const el = node(item.id); const value = Number(el?.getAttribute('data-nv-iot-interval') || 1000); setInterval(() => refresh([item]), Number.isInteger(value) && value >= 100 && value <= 600000 ? value : 1000); }
})();
</script>
<!-- nv-fw-script end -->
</body></html>)NV_PAGE";

// @nodevision-iot-generated-v1 begin c08a83f92d493dd276a4cebaa1bf2eca7017959af72265a39d04d59c2803f789
// Generated by Nodevision from the validated Boolean graph.
// HTTP Basic credentials are plaintext in this sketch and on an unencrypted network.
static const char nv_fw_username[] = "wokwi";
static const char nv_fw_password[] = "simulation-only";
bool blinkEnabled = false;
bool ledState = false;
bool wasEnabled = false;
unsigned long previousMillis = 0UL;
unsigned long currentMillis = 0UL;
unsigned long blinkInterval = 500UL;
static uint16_t nv_fw_queue[4096];

static bool nv_fw_dispatch(const String &action) {
  unsigned head = 0, tail = 0;
  if (action == "ief4d0320ca0a4054a4360cca1e457ce5") {
      if (tail >= 4096) return false; nv_fw_queue[tail++] = 0;
  }
  else return false;
  unsigned steps = 0;
  while (head < tail) {
    if (++steps > 4096) return false;
    switch (nv_fw_queue[head++]) {
    case 0: {
      if (tail >= 4096) return false; nv_fw_queue[tail++] = 1;
      break;
    }
    case 1: {
      bool next = !blinkEnabled;
      if (blinkEnabled != next) {
        blinkEnabled = next;
      }
      break;
    }
    default: return false;
    }
  }
  return true;
}

static bool nv_fw_authorized() {
  if (server.authenticate(nv_fw_username, nv_fw_password)) return true;
  server.send(403, "text/plain", "Forbidden");
  return false;
}

static void nv_fw_state() {
  if (!nv_fw_authorized()) return;
  if (server.args() != 0) { server.send(400, "text/plain", "Invalid request"); return; }
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", String("{") + "\"ieba9fdb7d42f4648b70305544a4e2aab\":" + String(blinkEnabled ? "true" : "false") + ",\"i5bd2aba45f514d7080dbd12753cef71b\":" + String(ledState ? "true" : "false") + ",\"ib07cb4dc66d0459ea47b6164fb18a106\":" + String(blinkInterval) + "}");
}

static void nv_fw_action() {
  if (!nv_fw_authorized()) return;
  if (server.header("X-Nodevision-Action") != "1" || server.args() != 1 || !server.hasArg("action")) { server.send(400, "text/plain", "Invalid request"); return; }
  const String action = server.arg("action");
  if (!(action == "ief4d0320ca0a4054a4360cca1e457ce5")) { server.send(404, "text/plain", "Unknown action"); return; }
  if (!nv_fw_dispatch(action)) { server.send(500, "text/plain", "Event limit exceeded"); return; }
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", "{\"ok\":true}");
}

static void nv_fw_begin() {
  static const char *headers[] = { "X-Nodevision-Action" };
  server.collectHeaders(headers, 1);
  server.on("/__nodevision/state", HTTP_GET, nv_fw_state);
  server.on("/__nodevision/action", HTTP_POST, nv_fw_action);
  digitalWrite(5, LOW);
}
// @nodevision-iot-generated-v1 end
void loop() {
  server.handleClient();
  currentMillis = millis();
  if (blinkEnabled) {
    if (!(wasEnabled)) {
      previousMillis = currentMillis;
      wasEnabled = true;
    }
    if (((currentMillis - previousMillis) >= blinkInterval)) {
      previousMillis = currentMillis;
      ledState = !(ledState);
      digitalWrite(5, ledState);
    }
  } else {
    ledState = false;
    digitalWrite(5, LOW);
    previousMillis = currentMillis;
    wasEnabled = false;
  }
}
void setup() {
  pinMode(5, OUTPUT);

  WiFi.begin("Wokwi-GUEST", "", 6);
  server.on("/", []() { server.send(200, "text/html", devicePage); });
  server.begin();

  // @nv-fw-hook begin
  nv_fw_begin();
  // @nv-fw-hook end
}
