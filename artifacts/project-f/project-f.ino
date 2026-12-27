#include <WebServer.h>
#include <WiFi.h>
// @nodevision-iot-v3 eyJ2ZXJzaW9uIjozLCJib2FyZCI6ImVzcDMyLWRldi1tb2R1bGUiLCJwaW5zIjpbeyJuYW1lIjoiTEVEIiwiZ3BpbyI6NSwiZGlyZWN0aW9uIjoib3V0cHV0In1dLCJ2YXJpYWJsZXMiOlt7ImlkIjoiaTQ1ZmJmZDEzODVmODRhNjI4ODQxZjQ0MjM2YTdmMDAyIiwibmFtZSI6ImJsaW5rRW5hYmxlZCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJyZWFkIiwidHlwZSI6ImJvb2wifSx7ImlkIjoiaTMyNjEwMGVhNWRjNjQ0ZDk4OWZjZTJjYzBhNzNkZmE2IiwibmFtZSI6ImxlZFN0YXRlIiwiaW5pdGlhbCI6ZmFsc2UsImFjY2VzcyI6InJlYWQiLCJ0eXBlIjoiYm9vbCJ9LHsiaWQiOiJpOTMxMmMyMDNiZjgwNGMwNzg2Y2I3N2Q0NmMyZjNkYTkiLCJuYW1lIjoid2FzRW5hYmxlZCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJwcml2YXRlIiwidHlwZSI6ImJvb2wifSx7ImlkIjoiaWRiYzc3MTQ3MTdkODRlY2FhNmUwNmIwN2Q5NGJlM2QxIiwibmFtZSI6InByZXZpb3VzTWlsbGlzIiwiaW5pdGlhbCI6MCwiYWNjZXNzIjoicHJpdmF0ZSIsInR5cGUiOiJ1aW50MzIifSx7ImlkIjoiaTllZTY2NDRlZjMxZjRhOTRhZWU0NTUxMDllY2JhZGMyIiwibmFtZSI6ImN1cnJlbnRNaWxsaXMiLCJpbml0aWFsIjowLCJhY2Nlc3MiOiJwcml2YXRlIiwidHlwZSI6InVpbnQzMiJ9LHsiaWQiOiJpZTYzOGE1YzUxMzczNDY2YmEzNmM4ZmY5OTc1ODY5NWIiLCJuYW1lIjoiYmxpbmtJbnRlcnZhbCIsImluaXRpYWwiOjUwMCwiYWNjZXNzIjoicmVhZHdyaXRlIiwidHlwZSI6InVpbnQzMiJ9XSwid2lkZ2V0cyI6W3siaWQiOiJpODFhNmNiZGNjNzA1NGQ4ZGJmODdmMzAxZjYyNjAyODgiLCJ0eXBlIjoiZGlzcGxheSIsImxhYmVsIjoiQmxpbmsgZW5hYmxlZCIsInZhcmlhYmxlIjoiaTQ1ZmJmZDEzODVmODRhNjI4ODQxZjQ0MjM2YTdmMDAyIn0seyJpZCI6ImllNGVjZGY3YmM2Njg0YWM1YjExOWI2YWRhYjJkYTVkYiIsInR5cGUiOiJkaXNwbGF5IiwibGFiZWwiOiJMRUQgc3RhdGUiLCJ2YXJpYWJsZSI6ImkzMjYxMDBlYTVkYzY0NGQ5ODlmY2UyY2MwYTczZGZhNiJ9LHsiaWQiOiJpODhjYjRkMTRmZDQ2NDIyMmExMWY3ZTgxZjk5NzI2MDAiLCJ0eXBlIjoiZGlzcGxheSIsImxhYmVsIjoiQmxpbmsgaW50ZXJ2YWwiLCJ2YXJpYWJsZSI6ImllNjM4YTVjNTEzNzM0NjZiYTM2YzhmZjk5NzU4Njk1YiJ9LHsiaWQiOiJpNjU2OGVlZTA0NmY1NDI1MGI5ZjJlYzg4OWVmNTdhNzYiLCJ0eXBlIjoiYnV0dG9uIiwibGFiZWwiOiJFbmFibGUvRGlzYWJsZSBCbGluayIsInZhcmlhYmxlIjpudWxsfSx7ImlkIjoiaWIzY2NiNmVmODIyOTRmMTA5ODc4NWQwZmUxZWY4NjY5IiwidHlwZSI6InNsaWRlciIsImxhYmVsIjoiQmxpbmsgc2xpZGVyIiwidmFyaWFibGUiOiJpZTYzOGE1YzUxMzczNDY2YmEzNmM4ZmY5OTc1ODY5NWIiLCJtaW4iOjUwLCJtYXgiOjIwMDAsInN0ZXAiOjUwLCJ1bml0cyI6Im1zIn0seyJpZCI6Imk1OWNkOTc3NjdmNTY0MTk3YjkwZGEwNjA3YmU0MzA1NSIsInR5cGUiOiJudW1iZXJJbnB1dCIsImxhYmVsIjoiQmxpbmsgaW5wdXQiLCJ2YXJpYWJsZSI6ImllNjM4YTVjNTEzNzM0NjZiYTM2YzhmZjk5NzU4Njk1YiIsIm1pbiI6NTAsIm1heCI6MjAwMCwic3RlcCI6NTAsInVuaXRzIjoibXMifV0sImJsb2NrcyI6W3siaWQiOiJiYmM2MGFhNmEzYmNhNDVkMmJjZjViOWE4MThiNjM2OGUiLCJ0eXBlIjoiYnV0dG9uQ2xpY2tlZCIsIngiOjM1OSwieSI6MTAsInZhcmlhYmxlIjpudWxsLCJwaW4iOiJpNjU2OGVlZTA0NmY1NDI1MGI5ZjJlYzg4OWVmNTdhNzYifSx7ImlkIjoiYjVkY2Y1YTBlYWY1MzQ1NzFiMjcyYjdmODZiZmU5Y2IzIiwidHlwZSI6InRvZ2dsZUJvb2xlYW4iLCJ4IjozOTYsInkiOjM2LCJ2YXJpYWJsZSI6Imk0NWZiZmQxMzg1Zjg0YTYyODg0MWY0NDIzNmE3ZjAwMiIsInBpbiI6bnVsbH1dLCJjb25uZWN0aW9ucyI6W3siZnJvbSI6ImJiYzYwYWE2YTNiY2E0NWQyYmNmNWI5YTgxOGI2MzY4ZSIsImZyb21Qb3J0IjoiZXhlYyIsInRvIjoiYjVkY2Y1YTBlYWY1MzQ1NzFiMjcyYjdmODZiZmU5Y2IzIiwidG9Qb3J0IjoiZXhlYyJ9XX0=
WebServer server(80);
const char devicePage[] = R"NV_PAGE(<!doctype html><html><head><meta charset="utf-8"><title>Web-controlled Blink</title></head><body><h1>Web-controlled Blink</h1>
<p>Blink enabled: <span id="enabledDisplay" data-nv-iot-widget="i81a6cbdcc7054d8dbf87f301f6260288">OFF</span></p><p>LED state: <span id="ledDisplay" data-nv-iot-widget="ie4ecdf7bc6684ac5b119b6adab2da5db">OFF</span></p><p>Blink interval: <span id="intervalDisplay" data-nv-iot-widget="i88cb4d14fd464222a11f7e81f9972600">OFF</span></p><button id="toggleButton" data-nv-iot-widget="i6568eee046f54250b9f2ec889ef57a76">Enable/Disable Blink</button><!-- nv-fw-script begin e2d8bf25dc8e9157e27baa682a01501cda1d5c43ad45c2cb6810abd5968dd8e8 -->
<script data-nv-runtime="1">
(() => {
  const displays = [{"id":"i81a6cbdcc7054d8dbf87f301f6260288","variable":"i45fbfd1385f84a628841f44236a7f002"},{"id":"ie4ecdf7bc6684ac5b119b6adab2da5db","variable":"i326100ea5dc644d989fce2cc0a73dfa6"},{"id":"i88cb4d14fd464222a11f7e81f9972600","variable":"ie638a5c51373466ba36c8ff99758695b"}], buttons = ["i6568eee046f54250b9f2ec889ef57a76"], controls = [{"id":"ib3ccb6ef82294f1098785d0fe1ef8669","variable":"ie638a5c51373466ba36c8ff99758695b"},{"id":"i59cd97767f564197b90da0607be43055","variable":"ie638a5c51373466ba36c8ff99758695b"}];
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
<p>Blink slider (ms): <input id="blinkSlider" data-nv-iot-widget="ib3ccb6ef82294f1098785d0fe1ef8669" type="range" min="50" max="2000" step="50" value="0"></p><p>Blink input (ms): <input id="blinkInput" data-nv-iot-widget="i59cd97767f564197b90da0607be43055" type="number" min="50" max="2000" step="50" value="0"></p></body></html>)NV_PAGE";

// @nodevision-iot-generated-v1 begin 00f6d7ce414328ff785e7eaa59d12ae8aba2bfedf179a7fbaf825770cfe20d56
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
  if (action == "i6568eee046f54250b9f2ec889ef57a76") {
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
  server.send(200, "application/json", String("{") + "\"i45fbfd1385f84a628841f44236a7f002\":" + String(blinkEnabled ? "true" : "false") + ",\"i326100ea5dc644d989fce2cc0a73dfa6\":" + String(ledState ? "true" : "false") + ",\"ie638a5c51373466ba36c8ff99758695b\":" + String(blinkInterval) + "}");
}

static void nv_fw_action() {
  if (!nv_fw_authorized()) return;
  if (server.header("X-Nodevision-Action") != "1" || server.args() != 1 || !server.hasArg("action")) { server.send(400, "text/plain", "Invalid request"); return; }
  const String action = server.arg("action");
  if (!(action == "i6568eee046f54250b9f2ec889ef57a76")) { server.send(404, "text/plain", "Unknown action"); return; }
  if (!nv_fw_dispatch(action)) { server.send(500, "text/plain", "Event limit exceeded"); return; }
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", "{\"ok\":true}");
}

static void nv_fw_value() {
  if (!nv_fw_authorized()) return;
  if (server.header("X-Nodevision-Action") != "1" || server.args() != 2 || !server.hasArg("control") || !server.hasArg("value")) { server.send(400, "text/plain", "Invalid request"); return; }
  const String control = server.arg("control"), text = server.arg("value");
  if (!text.length() || text.length() > 10) { server.send(400, "text/plain", "Invalid value"); return; }
  uint32_t value = 0;
  for (unsigned i=0; i<text.length(); ++i) { char c=text[i]; if (c<'0' || c>'9' || value>429496729UL || (value==429496729UL && c>'5')) { server.send(400, "text/plain", "Invalid value"); return; } value=value*10UL+(c-'0'); }
  if (control == "ib3ccb6ef82294f1098785d0fe1ef8669") {
    if (value < 50UL || value > 2000UL || (value - 50UL) % 50UL != 0) { server.send(400, "text/plain", "Out of range"); return; }
    blinkInterval = value;
  }
  else if (control == "i59cd97767f564197b90da0607be43055") {
    if (value < 50UL || value > 2000UL || (value - 50UL) % 50UL != 0) { server.send(400, "text/plain", "Out of range"); return; }
    blinkInterval = value;
  }
  else { server.send(404, "text/plain", "Unknown control"); return; }
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", "{\"ok\":true}");
}

static void nv_fw_begin() {
  static const char *headers[] = { "X-Nodevision-Action" };
  server.collectHeaders(headers, 1);
  server.on("/__nodevision/state", HTTP_GET, nv_fw_state);
  server.on("/__nodevision/action", HTTP_POST, nv_fw_action);
  server.on("/__nodevision/value", HTTP_POST, nv_fw_value);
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
