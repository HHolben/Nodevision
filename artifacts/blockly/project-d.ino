#include <WebServer.h>
#include <WiFi.h>

WebServer server(80);
const char devicePage[] = R"NV_PAGE(<!doctype html><html><head><meta charset="utf-8"><title>LED Controller</title></head><body><h1>LED Controller</h1>
<h1>LED controls</h1><p>LED Status: <span id="ledStatus" data-nv-iot-widget="i9fb6d78acdf14d0b94ebea24bdc04b4b" style="font-weight: bold" data-nv-iot-true="ON" data-nv-iot-false="OFF" data-nv-iot-interval="500">OFF</span></p><p>LED mirror: <span id="ledMirror" data-nv-iot-widget="ib316298c05e24eb89c445b502cefc9a9" data-nv-iot-true="ON" data-nv-iot-false="OFF" data-nv-iot-interval="60000">OFF</span></p><button id="toggleButton" data-nv-iot-widget="ic14e28ef98414f2a84693946d1478586">Toggle LED</button><!-- nv-fw-script begin 93c31964fc5562dea41d8a0a79d46871cbb4d511de2cb839c4a9db39ec49a43c -->
<script data-nv-runtime="1">
(() => {
  const displays = [{"id":"i9fb6d78acdf14d0b94ebea24bdc04b4b","variable":"iabbae3b2e33140a1a9217c2321d024b7"},{"id":"ib316298c05e24eb89c445b502cefc9a9","variable":"iabbae3b2e33140a1a9217c2321d024b7"}], buttons = ["ic14e28ef98414f2a84693946d1478586"], controls = [];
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

// @nodevision-iot-generated-v1 begin 58f4f4fc018fe8b56c7edd330821b1b91a651b0c41b83df4277724d2a232d4da
// Generated by Nodevision from the validated Boolean graph.
// HTTP Basic credentials are plaintext in this sketch and on an unencrypted network.
static const char nv_fw_username[] = "wokwi";
static const char nv_fw_password[] = "simulation-only";
bool ledState = false;
static uint16_t nv_fw_queue[4096];

static bool nv_fw_dispatch(const String &action) {
  unsigned head = 0, tail = 0;
  if (action == "ic14e28ef98414f2a84693946d1478586") {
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
      bool next = !ledState;
      if (ledState != next) {
        ledState = next;
      if (tail >= 4096) return false; nv_fw_queue[tail++] = 2;
      }
      break;
    }
    case 2: {
      if (tail >= 4096) return false; nv_fw_queue[tail++] = 3;
      break;
    }
    case 3: {
      digitalWrite(5, ledState ? HIGH : LOW);
      break;
    }
    case 4: {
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
  server.send(200, "application/json", String("{") + "\"iabbae3b2e33140a1a9217c2321d024b7\":" + String(ledState ? "true" : "false") + "}");
}

static void nv_fw_action() {
  if (!nv_fw_authorized()) return;
  if (server.header("X-Nodevision-Action") != "1" || server.args() != 1 || !server.hasArg("action")) { server.send(400, "text/plain", "Invalid request"); return; }
  const String action = server.arg("action");
  if (!(action == "ic14e28ef98414f2a84693946d1478586")) { server.send(404, "text/plain", "Unknown action"); return; }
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
void setup() {
    Serial.begin(9600);

    pinMode(5, OUTPUT);

    Serial.print("Connecting to WiFi");
    WiFi.begin("Wokwi-GUEST", "", 6);

    while (WiFi.status() != WL_CONNECTED) {
        delay(100);
        Serial.print(".");
    }

    Serial.println(" Connected!");

  server.on("/", []() { server.send(200, "text/html", devicePage); });
  server.begin();

  // @nv-fw-hook begin
  nv_fw_begin();
  // @nv-fw-hook end
}

void loop() {
    
    delay(100);

  server.handleClient();
}
// @nodevision-iot-v2 eyJ2ZXJzaW9uIjoyLCJib2FyZCI6ImVzcDMyLWRldi1tb2R1bGUiLCJwaW5zIjpbeyJuYW1lIjoiTEVEIiwiZ3BpbyI6NSwiZGlyZWN0aW9uIjoib3V0cHV0In1dLCJ2YXJpYWJsZXMiOlt7ImlkIjoiaWFiYmFlM2IyZTMzMTQwYTFhOTIxN2MyMzIxZDAyNGI3IiwibmFtZSI6ImxlZFN0YXRlIiwiaW5pdGlhbCI6ZmFsc2UsImFjY2VzcyI6InJlYWQifV0sIndpZGdldHMiOlt7ImlkIjoiaTlmYjZkNzhhY2RmMTRkMGI5NGViZWEyNGJkYzA0YjRiIiwidHlwZSI6ImRpc3BsYXkiLCJsYWJlbCI6IkxFRCBTdGF0dXMiLCJ2YXJpYWJsZSI6ImlhYmJhZTNiMmUzMzE0MGExYTkyMTdjMjMyMWQwMjRiNyJ9LHsiaWQiOiJpYjMxNjI5OGMwNWUyNGViODljNDQ1YjUwMmNlZmM5YTkiLCJ0eXBlIjoiZGlzcGxheSIsImxhYmVsIjoiTEVEIG1pcnJvciIsInZhcmlhYmxlIjoiaWFiYmFlM2IyZTMzMTQwYTFhOTIxN2MyMzIxZDAyNGI3In0seyJpZCI6ImljMTRlMjhlZjk4NDE0ZjJhODQ2OTM5NDZkMTQ3ODU4NiIsInR5cGUiOiJidXR0b24iLCJsYWJlbCI6IlRvZ2dsZSBMRUQiLCJ2YXJpYWJsZSI6bnVsbH1dLCJibG9ja3MiOlt7ImlkIjoiYjZiYTlhMmM2ZGU3YTQ1OWI5NTEzMjMwMTM2MWRjOTQ5IiwidHlwZSI6ImJ1dHRvbkNsaWNrZWQiLCJ4IjoxMzcsInkiOjU4LCJ2YXJpYWJsZSI6bnVsbCwicGluIjoiaWMxNGUyOGVmOTg0MTRmMmE4NDY5Mzk0NmQxNDc4NTg2In0seyJpZCI6ImI1MWY4OWU0MTZhMmY0ZTU3OWY4YjhjNTI3ZmNlYTUyMyIsInR5cGUiOiJ0b2dnbGVCb29sZWFuIiwieCI6MTc0LCJ5Ijo4NCwidmFyaWFibGUiOiJpYWJiYWUzYjJlMzMxNDBhMWE5MjE3YzIzMjFkMDI0YjciLCJwaW4iOm51bGx9LHsiaWQiOiJiOWRiMmU4NDVkZmVkNDU4Nzk1ZDNkOTMyYWYxNjdlNDkiLCJ0eXBlIjoidmFyaWFibGVDaGFuZ2VkIiwieCI6MTM2LCJ5IjoyODgsInZhcmlhYmxlIjoiaWFiYmFlM2IyZTMzMTQwYTFhOTIxN2MyMzIxZDAyNGI3IiwicGluIjpudWxsfSx7ImlkIjoiYjU1ZWU4MzFhOTMwMzQyOTQ4ZWE5YWRlYWYzODRiNGU4IiwidHlwZSI6ImRpZ2l0YWxXcml0ZSIsIngiOjE3MywieSI6MzE0LCJ2YXJpYWJsZSI6bnVsbCwicGluIjoiTEVEIn0seyJpZCI6ImI4ZDIxMzExNDJiYTk0YjNhYWEzOTU3ZGM0ZmU2NWM5OSIsInR5cGUiOiJyZWFkVmFyaWFibGUiLCJ4IjozODMsInkiOjM0MCwidmFyaWFibGUiOiJpYWJiYWUzYjJlMzMxNDBhMWE5MjE3YzIzMjFkMDI0YjciLCJwaW4iOm51bGx9XSwiY29ubmVjdGlvbnMiOlt7ImZyb20iOiJiNmJhOWEyYzZkZTdhNDU5Yjk1MTMyMzAxMzYxZGM5NDkiLCJmcm9tUG9ydCI6ImV4ZWMiLCJ0byI6ImI1MWY4OWU0MTZhMmY0ZTU3OWY4YjhjNTI3ZmNlYTUyMyIsInRvUG9ydCI6ImV4ZWMifSx7ImZyb20iOiJiOWRiMmU4NDVkZmVkNDU4Nzk1ZDNkOTMyYWYxNjdlNDkiLCJmcm9tUG9ydCI6ImV4ZWMiLCJ0byI6ImI1NWVlODMxYTkzMDM0Mjk0OGVhOWFkZWFmMzg0YjRlOCIsInRvUG9ydCI6ImV4ZWMifSx7ImZyb20iOiJiOGQyMTMxMTQyYmE5NGIzYWFhMzk1N2RjNGZlNjVjOTkiLCJmcm9tUG9ydCI6InZhbHVlIiwidG8iOiJiNTVlZTgzMWE5MzAzNDI5NDhlYTlhZGVhZjM4NGI0ZTgiLCJ0b1BvcnQiOiJ2YWx1ZSJ9XX0=
