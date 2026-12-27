#include <WebServer.h>
#include <WiFi.h>
WebServer server(80);
const char devicePage[] = R"NV_PAGE(<!doctype html>
<html><head><meta charset="utf-8"><title>Web-controlled Blink</title></head><body><h1>Web-controlled Blink</h1><p>Blink enabled: <span id="enabledDisplay" data-nv-iot-widget="displayEnabled">OFF</span></p><p>LED state: <span id="ledDisplay" data-nv-iot-widget="displayLED">OFF</span></p><p>Blink interval: <span id="intervalDisplay" data-nv-iot-widget="displayInterval">500</span></p><button id="toggleButton" data-nv-iot-widget="button">Enable/Disable Blink</button><p>Interval slider (ms): <input id="blinkSlider" type="range" min="50" max="2000" step="50" value="500" data-nv-iot-widget="slider"></p><p>Interval input (ms): <input id="blinkInput" type="number" min="50" max="2000" step="50" value="500" data-nv-iot-widget="number"></p></body></html>
)NV_PAGE";

void setup() { pinMode(5, OUTPUT); 
  WiFi.begin("Wokwi-GUEST", "", 6);
  server.on("/", []() { server.send(200, "text/html", devicePage); });
  server.begin();
}
void loop() {
  currentMillis = millis();
  if (blinkEnabled) {
    if (!wasEnabled) { previousMillis = currentMillis; wasEnabled = true; }
    if ((currentMillis - previousMillis) >= blinkInterval) {
      previousMillis = currentMillis;
      ledState = !ledState;
      digitalWrite(5, ledState);
    }
  } else { ledState = false; digitalWrite(5, LOW); wasEnabled = false; }

  server.handleClient();
}
// @nodevision-iot-v3 eyJ2ZXJzaW9uIjozLCJib2FyZCI6ImVzcDMyLWRldi1tb2R1bGUiLCJwaW5zIjpbeyJuYW1lIjoiTEVEIiwiZ3BpbyI6NSwiZGlyZWN0aW9uIjoib3V0cHV0In1dLCJ2YXJpYWJsZXMiOlt7ImlkIjoiZW5hYmxlZCIsIm5hbWUiOiJibGlua0VuYWJsZWQiLCJ0eXBlIjoiYm9vbCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJyZWFkIn0seyJpZCI6ImxlZCIsIm5hbWUiOiJsZWRTdGF0ZSIsInR5cGUiOiJib29sIiwiaW5pdGlhbCI6ZmFsc2UsImFjY2VzcyI6InJlYWQifSx7ImlkIjoid2FzIiwibmFtZSI6Indhc0VuYWJsZWQiLCJ0eXBlIjoiYm9vbCIsImluaXRpYWwiOmZhbHNlLCJhY2Nlc3MiOiJwcml2YXRlIn0seyJpZCI6InByZXZpb3VzIiwibmFtZSI6InByZXZpb3VzTWlsbGlzIiwidHlwZSI6InVpbnQzMiIsImluaXRpYWwiOjAsImFjY2VzcyI6InByaXZhdGUifSx7ImlkIjoiY3VycmVudCIsIm5hbWUiOiJjdXJyZW50TWlsbGlzIiwidHlwZSI6InVpbnQzMiIsImluaXRpYWwiOjAsImFjY2VzcyI6InByaXZhdGUifSx7ImlkIjoiaW50ZXJ2YWwiLCJuYW1lIjoiYmxpbmtJbnRlcnZhbCIsInR5cGUiOiJ1aW50MzIiLCJpbml0aWFsIjo1MDAsImFjY2VzcyI6InJlYWR3cml0ZSJ9XSwid2lkZ2V0cyI6W3siaWQiOiJidXR0b24iLCJ0eXBlIjoiYnV0dG9uIiwibGFiZWwiOiJFbmFibGUvRGlzYWJsZSBCbGluayIsInZhcmlhYmxlIjpudWxsfSx7ImlkIjoiZGlzcGxheUVuYWJsZWQiLCJ0eXBlIjoiZGlzcGxheSIsImxhYmVsIjoiQmxpbmsgZW5hYmxlZCIsInZhcmlhYmxlIjoiZW5hYmxlZCJ9LHsiaWQiOiJkaXNwbGF5TEVEIiwidHlwZSI6ImRpc3BsYXkiLCJsYWJlbCI6IkxFRCBzdGF0ZSIsInZhcmlhYmxlIjoibGVkIn0seyJpZCI6ImRpc3BsYXlJbnRlcnZhbCIsInR5cGUiOiJkaXNwbGF5IiwibGFiZWwiOiJCbGluayBpbnRlcnZhbCIsInZhcmlhYmxlIjoiaW50ZXJ2YWwifSx7ImlkIjoic2xpZGVyIiwidHlwZSI6InNsaWRlciIsImxhYmVsIjoiSW50ZXJ2YWwgc2xpZGVyIiwidmFyaWFibGUiOiJpbnRlcnZhbCIsIm1pbiI6NTAsIm1heCI6MjAwMCwic3RlcCI6NTAsInVuaXRzIjoibXMifSx7ImlkIjoibnVtYmVyIiwidHlwZSI6Im51bWJlcklucHV0IiwibGFiZWwiOiJJbnRlcnZhbCBpbnB1dCIsInZhcmlhYmxlIjoiaW50ZXJ2YWwiLCJtaW4iOjUwLCJtYXgiOjIwMDAsInN0ZXAiOjUwLCJ1bml0cyI6Im1zIn1dLCJibG9ja3MiOlt7ImlkIjoiY2xpY2siLCJ0eXBlIjoiYnV0dG9uQ2xpY2tlZCIsIngiOjAsInkiOjAsInZhcmlhYmxlIjpudWxsLCJwaW4iOiJidXR0b24ifSx7ImlkIjoidG9nZ2xlIiwidHlwZSI6InRvZ2dsZUJvb2xlYW4iLCJ4IjowLCJ5IjowLCJ2YXJpYWJsZSI6ImVuYWJsZWQiLCJwaW4iOm51bGx9XSwiY29ubmVjdGlvbnMiOlt7ImZyb20iOiJjbGljayIsImZyb21Qb3J0IjoiZXhlYyIsInRvIjoidG9nZ2xlIiwidG9Qb3J0IjoiZXhlYyJ9XX0=
