# Nodevision/scripts/r1/epub-archive-fixture.py
# Prepare a representative EPUB fixture and independently inspect saved ZIP contents.
import base64
import io
import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path


def prepare(archive_path, font_path):
    path = Path(archive_path)
    with zipfile.ZipFile(path) as source:
        entries = [(info, source.read(info.filename)) for info in source.infolist()]
    with zipfile.ZipFile(path, 'w') as output:
        for info, data in entries:
            if info.filename == 'OEBPS/font.woff':
                info.filename = 'OEBPS/font.otf'
                data = Path(font_path).read_bytes()
            if info.filename == 'OEBPS/one.xhtml':
                data = b'\xef\xbb\xbf<?xml version="1.0" encoding="UTF-8"?>\r\n' + data
            if info.filename == 'OEBPS/content.opf':
                data = data.replace(b'font.woff" media-type="font/woff', b'font.otf" media-type="font/otf')
            output.writestr(info, data)


def inspect(original_path):
    archives = json.load(sys.stdin)
    original_epub2 = base64.b64decode(archives.pop('epub2-original'), validate=True)
    with zipfile.ZipFile(original_path) as original:
        untouched = {name: original.read(name) for name in [
            'META-INF/container.xml', 'OEBPS/content.opf', 'OEBPS/nav.xhtml',
            'OEBPS/style.css', 'OEBPS/image.png', 'OEBPS/font.otf',
        ]}
        original_one = original.read('OEBPS/one.xhtml')
        original_two = original.read('OEBPS/two.xhtml')
    expected = {
        'toolbar': (b'Toolbar chapter one', None),
        'both': (b'Shortcut chapter one', b'Chapter two local'),
        'pending': (b'Shortcut chapter one', b'Later chapter edit'),
        'copy': (b'Shortcut chapter one', b'Save As chapter'),
        'overwrite': (b'Shortcut chapter one', b'Save As chapter'),
        'independent': (None, b'Second session chapter two'),
        'epub2': (b'EPUB two chapter edit', None),
    }
    assert set(archives) == set(expected), 'Expected archive snapshots are missing'
    for label, encoded in archives.items():
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(encoded, validate=True))) as saved:
            assert saved.testzip() is None, f'{label}: corrupt ZIP member'
            first = saved.infolist()[0]
            assert first.filename == 'mimetype' and first.compress_type == zipfile.ZIP_STORED, f'{label}: invalid EPUB mimetype position or compression'
            assert saved.read('mimetype') == b'application/epub+zip', f'{label}: invalid EPUB mimetype'
            for name, data in untouched.items():
                if label == 'epub2' and name in ('OEBPS/content.opf', 'OEBPS/nav.xhtml'):
                    continue
                assert saved.read(name) == data, f'{label}: changed untouched resource {name}'
            if label == 'epub2':
                with zipfile.ZipFile(io.BytesIO(original_epub2)) as source:
                    assert saved.read('OEBPS/content.opf') == source.read('OEBPS/content.opf'), 'EPUB 2 package changed'
                    assert saved.read('OEBPS/toc.ncx') == source.read('OEBPS/toc.ncx'), 'EPUB 2 navigation changed'
                    epub2_original_two = source.read('OEBPS/two.xhtml')
                    ET.fromstring(saved.read('OEBPS/toc.ncx'))
            if label != 'independent':
                chapter_bytes = saved.read('OEBPS/one.xhtml')
                assert chapter_bytes.startswith(b'\xef\xbb\xbf') and b'\n' not in chapter_bytes.replace(b'\r\n', b''), f'{label}: edited chapter BOM or newline changed'
                assert b'<?xml version="1.0" encoding="UTF-8"?>' in chapter_bytes, f'{label}: XML declaration changed'
            chapters = ('OEBPS/one.xhtml', 'OEBPS/two.xhtml') if label == 'epub2' else ('OEBPS/one.xhtml', 'OEBPS/two.xhtml', 'OEBPS/nav.xhtml')
            for chapter in chapters:
                ET.fromstring(saved.read(chapter))
            ET.fromstring(saved.read('META-INF/container.xml'))
            package = ET.fromstring(saved.read('OEBPS/content.opf'))
            ns = {'opf': 'http://www.idpf.org/2007/opf'}
            assert [item.get('idref') for item in package.findall('opf:spine/opf:itemref', ns)] == ['one', 'two'], f'{label}: changed reading order'
            one, two = expected[label]
            assert (one in saved.read('OEBPS/one.xhtml')) if one else saved.read('OEBPS/one.xhtml') == original_one, f'{label}: chapter one'
            assert (two in saved.read('OEBPS/two.xhtml')) if two else saved.read('OEBPS/two.xhtml') == (epub2_original_two if label == 'epub2' else original_two), f'{label}: chapter two'
            if label == 'pending':
                assert saved.read('OEBPS/during-save.bin') == bytes([41, 42, 43]), 'Pending resource was lost'
    print(f'R1_EPUB_INDEPENDENT_ZIP {len(archives)} archives: ZIP CRCs, EPUB mimetype, chapters, package, navigation, stylesheet, image and font verified')


if sys.argv[1] == 'prepare':
    prepare(sys.argv[2], sys.argv[3])
elif sys.argv[1] == 'inspect':
    inspect(sys.argv[2])
else:
    raise SystemExit('Expected prepare or inspect')
