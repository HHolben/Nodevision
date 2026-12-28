void setup() {
    Serial.begin(115200);
    delay(1000);

    Serial.println("Nodevision firmware started");
}

void loop() {
    Serial.println("Nodevision heartbeat");
    delay(1000);
}
