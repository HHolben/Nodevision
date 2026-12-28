// Software-only example: state and output stay in memory; no GPIO or network.
bool firstOnline = false;
bool secondOnline = true;
String caption = "Simulated devices";
String outputStream;

String renderPage() {
  String page = "<!doctype html><html><head><style>body { background: #f4f7fb; } h1 { font-size: 24px; }</style></head><body>";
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
  page += "<button>Refresh status</button></body></html>";
  return page;
}

void setup() {
  outputStream = renderPage();
}

void loop() {
  firstOnline = !firstOnline;
  secondOnline = !secondOnline;
  outputStream = renderPage();
}
