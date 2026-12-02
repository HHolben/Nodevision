// Nodevision/scripts/html-image-browser-fixture.mjs
// Build a disposable Notebook with real image files and a viewer event probe.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const images = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAMAQMAAABRKa/CAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAADUExURUaCtBbUQfQAAAAHdElNRQfqDAIFAy+SxRu/AAAAJXRFWHRkYXRlOmNyZWF0ZQAyMDI2LTEyLTAyVDA1OjAzOjQ3KzAwOjAwX+scwgAAACV0RVh0ZGF0ZTptb2RpZnkAMjAyNi0xMi0wMlQwNTowMzo0NyswMDowMC62pH4AAAAodEVYdGRhdGU6dGltZXN0YW1wADIwMjYtMTItMDJUMDU6MDM6NDcrMDA6MDB5o4WhAAAAC0lEQVQI12NgIAwAACQAAS4ecaAAAAAASUVORK5CYII=',
  jpg: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAMABADAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCIrqSAAAP/2Q==',
  gif: 'R0lGODlhEAAMAPAAAEaCtAAAACH5BAAAAAAALAAAAAAQAAwAAAIMhI+py+0Po5y02msKADs=',
  webp: 'UklGRjYAAABXRUJQVlA4ICoAAACwAQCdASoQAAwAAgA0JaACdLoABDAAAP7eEn/wQW1Hphx4f9x2Buu8QAA='
};

export async function writeHtmlImageFixture(notebookDir, { externalUrl = 'https://images.example.test/image.png' } = {}) {
  const directory = path.join(notebookDir, 'notes', 'deep'), nested = path.join(directory, 'nested');
  await mkdir(nested, { recursive: true }); await mkdir(path.join(notebookDir, 'notes', 'shared'), { recursive: true });
  for (const [ext, data] of Object.entries(images)) await writeFile(path.join(nested, `test.${ext}`), Buffer.from(data, 'base64'));
  await writeFile(path.join(directory, 'same.png'), Buffer.from(images.png, 'base64'));
  await writeFile(path.join(notebookDir, 'notes', 'shared', 'é image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="12" onload="parent.postMessage({kind:\'svg-executed\'},\'*\')"><script>parent.postMessage({kind:"svg-executed"},"*")</script><image href="https://svg-probe.invalid/exfil.png" width="1" height="1"/><image href="/__nv_svg_probe" width="1" height="1"/><rect id="part" width="16" height="12" fill="orange"/></svg>');
  const image = (id, src, extra = '') => `<img id="${id}" src="${src}" ${extra} onload="this.dataset.loaded='yes'" onerror="this.dataset.failed='yes'">`;
  const html = `<!doctype html><html><head><title>Image regression fixture</title></head><body><div id="images">
${image('same', 'same.png', 'alt="Original" width="32"')}
${image('nested', 'nested/test.png?version=1')}${image('jpeg', 'nested/test.jpg')}${image('gif', 'nested/test.gif')}${image('webp', 'nested/test.webp')}
${image('svg', '../shared/é%20image.svg#part')}${image('data', `data:image/gif;base64,${images.gif}`)}
<picture><source srcset="nested/test.webp 1x, nested/test.png 2x">${image('responsive', 'nested/test.png', 'crossorigin="anonymous" srcset="nested/test.png 1x, nested/test.webp 2x"')}</picture>
${image('external', externalUrl)}
</div><script>let parentAccess='denied';try{parent.document.body.dataset.untrusted='executed';parentAccess='exposed'}catch{}window.addEventListener('load',()=>{const images=[...document.querySelectorAll('img')];parent.postMessage({kind:'viewer-images',url:document.URL,parentAccess,images:images.map(i=>({id:i.id,width:i.naturalWidth,height:i.naturalHeight,loaded:i.dataset.loaded,failed:i.dataset.failed,visible:i.getBoundingClientRect().width>0&&i.getBoundingClientRect().height>0}))},'*')})</script></body></html>`;
  await writeFile(path.join(directory, 'page.html'), html);
  return { html, png: Buffer.from(images.png, 'base64') };
}
