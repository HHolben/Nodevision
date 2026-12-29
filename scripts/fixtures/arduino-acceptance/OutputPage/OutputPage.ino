// Software-only source analysis fixture. No server or hardware is used.
bool ready = false;
String caption = "Demo";
void setup() {
  if (true) {
    if (true) { delay(1); }
  }
}
void loop() {}
void presentation() {
  unrelatedUnsupportedOperation();
  sink.print("<!doctype html><html><head><style>.card {");
  sink.print("color: #123456;}</style></head><body><div class=\"card\"><h1>Output page</h1><p>");
  sink.print(caption);
  if (ready) { sink.print(" online"); } else { sink.print(" offline"); }
  sink.print("</p><p>Care" /* keep adjacent */ "t edit</p><input type=\"number\"></div></body></html>");
}
