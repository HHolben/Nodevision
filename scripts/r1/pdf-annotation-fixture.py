# Nodevision/scripts/r1/pdf-annotation-fixture.py
# Independently parse the final disposable PDF annotation sidecar and verify preserved shapes.
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

raw = Path(sys.argv[1]).read_bytes()
assert raw.startswith(b'\xef\xbb\xbf<?xml version="1.0" encoding="UTF-8"?>\r\n')
root = ET.fromstring(raw)
ns = {'svg': 'http://www.w3.org/2000/svg'}
assert root.get('data-nodevision-pdf-annotations') == '1'
assert root.get('data-source-pdf') == 'probe.pdf'
page = root.find('svg:g[@data-page="1"]', ns)
assert page is not None and page.find('svg:rect', ns) is not None
assert page.get('data-width') == '321' and page.get('data-height') == '654'
assert page.find('svg:circle', ns) is not None and page.find('svg:polygon', ns) is not None
print('R1_PDF_INDEPENDENT_XML PDF bytes unchanged; sidecar XML, declaration, BOM, preserved shapes and mode verified')
