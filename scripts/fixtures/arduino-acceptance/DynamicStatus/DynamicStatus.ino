// Software-only example: state and output stay in memory; no GPIO or network.
bool firstOnline = false;
bool secondOnline = true;
String caption = "Simulated devices";
String outputStream;

String renderPage() {
  String page = "<!doctype html><html><head><style>body { background: #f4f7fb; } h1 { font-size: 24px; } .panel { color: #234567; padding: 8px; }</style></head><body>";
  page += "<h1>Device status</h1><p>" + caption + "</p>";
  if (firstOnline) {
    page += "<p>First device online</p>";
    if (secondOnline) {
      page += "<p>Both devices online</p>";
    }
  } else {
    page += "<p>First device offline</p>";
  }
  if (secondOnline) {
    page += "<p>Second device online</p>";
  } else {
    page += "<p>Second device offline</p>";
  }
  page += "<section class='panel'><h2>Controls</h2><p>First paragraph</p><p>Second paragraph</p>";
  page += "<div><input type='number' value='5'><input type='checkbox'><select><option>One</option><option>Two</option></select>";
  page += "<input type='range' min='0' max='100'><input type='text' placeholder='Name'><input type='text' placeholder='Note'></div></section>";
  page += "<button>Refresh status</button></body></html>";
  return page;
}

String prepareNote() {
  String note = "ready";
  note = "";
  note += "next";
  return note;
}

void setup() {
  outputStream = renderPage();
}

void loop() {
  firstOnline = !firstOnline;
  secondOnline = !secondOnline;
  outputStream = renderPage();
}
