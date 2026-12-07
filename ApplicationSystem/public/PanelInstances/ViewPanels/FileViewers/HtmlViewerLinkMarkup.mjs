// Insert a navigation request helper into an opaque executable preview.
export function executableLinkBridge(documentUrl) {
  const base = JSON.stringify(documentUrl).replaceAll('<', '\\u003c');
  return `<script>(()=>{const base=${base};document.addEventListener('click',e=>{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;const a=e.target?.closest?.('a[href]');if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;const href=a.getAttribute('href');if(!href||href.startsWith('//'))return;if(href.startsWith('#')){e.preventDefault();if(e.isTrusted)location.hash=href;return}let u;try{u=new URL(href,base)}catch{return}const source=new URL(base);if(u.origin!==source.origin||!/^\\/(?:Notebook|php)\\//i.test(u.pathname))return;e.preventDefault();if(!e.isTrusted)return;if(u.pathname===source.pathname&&u.hash){location.hash=u.hash;return}parent.postMessage({kind:'nodevision-viewer-link-request',href},'*')},true)})()</script>`;
}
