# Nodevision Project D: web-controlled ESP32 LED

`sketch.ino` is the source saved by the authenticated Nodevision browser acceptance test. The test starts from the handwritten Wi-Fi sketch, uses Insert → Webpage, creates the button, two Boolean displays and event graph, explicitly removes the original `digitalWrite(5, HIGH)` statement, generates firmware, saves it and reopens it. It is not a separately handwritten reference implementation. `diagram.json` connects GPIO 5 through a 220 Ω resistor and LED to ground. WiFi and WebServer are included with the ESP32 Arduino core; no `libraries.txt` is needed.

To try it in Wokwi, create an ESP32 project, replace its `sketch.ino` and `diagram.json` with these files, and start the simulation. The sketch connects to Wokwi-GUEST. To access the ESP32's HTTP server from your browser, run the [Wokwi Private IoT Gateway](https://docs.wokwi.com/guides/esp32-wifi#the-private-gateway), enable it for the project, and visit `http://localhost:9080/`. Wokwi documents incoming access through the private gateway as a paid feature; the public gateway does not support incoming connections. Check the current gateway instructions and plan before testing. Wokwi for VS Code also supports [port forwarding](https://docs.wokwi.com/vscode/project-config#iot-gateway-esp32-wifi).

The generated page requests a username and password. This **development fixture only** uses username `wokwi` and password `simulation-only`. Both credentials are deliberately visible in the sketch. Sign in and click **Toggle LED**; both displays and the simulated GPIO 5 LED should switch together. Reload the page and sign in again to retrieve the current state. The page and firmware run without Nodevision once compiled.

HTTP Basic authentication does not encrypt credentials or traffic. The sketch stores its credentials in plaintext and is not suitable for deployment on an untrusted network. Do not use the fixture credentials on physical devices. Before deployment, choose unique credentials during Nodevision generation, provision them securely, use an authenticated encrypted gateway or equivalent trusted transport, and review GPIO 5 boot-strapping requirements and the physical circuit. The generated endpoints expose only variables marked readable and accept only declared button actions; state-changing requests also require a custom header. GPIO, functions and memory are not exposed as arbitrary parameters.

The acceptance test has cross-compiled this generated sketch using the bundled Arduino CLI 1.3.0, Espressif ESP32 core 2.0.17 and FQBN `esp32:esp32:esp32`. It has also tested the generated page in Chromium against an authenticated HTTP stub and tested the generated firmware event handlers in a host C++ stub. It has **not** executed this project in Wokwi or on physical hardware.

The Nodevision browser test and screenshot capture can be repeated from the repository root:

```sh
node scripts/test-iot-production-browser.mjs --arduino-project-d
node scripts/test-arduino-project-d-web.mjs
```

For the isolated local core installed during verification, compile without connecting hardware:

```sh
mkdir -p /tmp/nodevision-project-d/sketch
cp scripts/fixtures/arduino-acceptance/ProjectD/sketch.ino /tmp/nodevision-project-d/sketch/sketch.ino
ARDUINO_DIRECTORIES_DATA="$PWD/node_modules/.cache/nv-arduino/data" \
ARDUINO_DIRECTORIES_USER="$PWD/node_modules/.cache/nv-arduino/user" \
ARDUINO_DIRECTORIES_DOWNLOADS="$PWD/node_modules/.cache/nv-arduino/downloads" \
  ApplicationSystem/bin/arduino-cli compile --fqbn esp32:esp32:esp32 --warnings all /tmp/nodevision-project-d/sketch
```
