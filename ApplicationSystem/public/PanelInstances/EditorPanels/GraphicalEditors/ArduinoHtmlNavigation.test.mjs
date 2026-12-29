import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceOffsetToVirtualHtml} from './ArduinoHtmlNavigation.mjs';
import {htmlElementPathAtOffset,htmlElementPathsForAttribute} from './ArduinoHtmlMapping.mjs';

test('source positions map through escaped C++ literals to the most specific HTML element',()=>{
  const raw='"<p id=\\"x\\">Hello</p>"', source=`send(${raw});`;
  const fragment={start:5,end:5+raw.length,raw,rawString:false,text:'<p id="x">Hello</p>',virtualStart:0};
  const offset=source.indexOf('Hello')+2, virtual=sourceOffsetToVirtualHtml(source,[fragment],offset);
  assert.equal(fragment.text[virtual],'l');
  assert.deepEqual(htmlElementPathAtOffset(`<body>${fragment.text}</body>`,virtual+6),{path:[{index:0,tag:'p'}]});
  assert.throws(()=>sourceOffsetToVirtualHtml(source,[fragment,fragment],offset),/unique/);
  assert.throws(()=>sourceOffsetToVirtualHtml(source,[fragment],fragment.start),/unique/);
});

test('widget navigation returns all exact matches so callers can reject duplicates',()=>{
  const html='<body><button data-nv-iot-widget="a">One</button><button data-nv-iot-widget="a">Two</button></body>';
  assert.equal(htmlElementPathsForAttribute(html,'data-nv-iot-widget','a').length,2);
  assert.equal(htmlElementPathsForAttribute(html,'data-nv-iot-widget','missing').length,0);
});

test('nested HTML maps to the nearest explicit element and unsupported offsets are refused',()=>{
  const html='<html><body><p>before <b>bold</b> after</p></body></html>';
  assert.deepEqual(htmlElementPathAtOffset(html,html.indexOf('bold')),{path:[{index:0,tag:'p'},{index:1,tag:'b'}]});
  assert.throws(()=>htmlElementPathAtOffset(html,html.indexOf('<html>')),/unique/);
});
