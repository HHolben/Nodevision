#include <WiFi.h>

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
}

void loop() {
    digitalWrite(5, HIGH);
    delay(100);
}
