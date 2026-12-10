// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/EPUBArchive.mjs
// Open bounded EPUB archives and discover their ordered chapter paths.
function parseContainerRootfile(containerXmlText) {
  const doc = new DOMParser().parseFromString(containerXmlText, "application/xml");
  if (doc.querySelector('parsererror') || doc.documentElement?.localName !== 'container') throw Error('Invalid EPUB container metadata.');
  const rootfile = doc.querySelector("rootfile");
  return rootfile?.getAttribute("full-path") || null;
}

function normalizeZipPath(path = "") {
  return String(path).replace(/^\/+/, "");
}

function dirname(path = "") {
  const clean = normalizeZipPath(path);
  const slash = clean.lastIndexOf("/");
  return slash === -1 ? "" : clean.slice(0, slash + 1);
}

function resolveRelative(baseDir, href) {
  const value = decodeURIComponent(String(href || '').split(/[?#]/, 1)[0]);
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(value) || value.includes('\\')) throw Error('External or absolute EPUB chapter paths are unsupported.');
  const joined = `${baseDir || ""}${value}`;
  const parts = joined.split("/");
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!out.length) throw Error('EPUB chapter path escapes the archive.');
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join("/");
}

export async function discoverEpubChapters(zip) {
  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) {
    return [];
  }

  const containerText = await containerFile.async("text");
  const opfPath = parseContainerRootfile(containerText);
  if (!opfPath) throw Error('EPUB package location is missing.');

  const opfFile = zip.file(opfPath);
  if (!opfFile) throw Error('EPUB package metadata is missing.');

  const opfText = await opfFile.async("text");
  const opfDoc = new DOMParser().parseFromString(opfText, "application/xml");
  if (opfDoc.querySelector('parsererror') || opfDoc.documentElement?.localName !== 'package' || !opfDoc.querySelector('manifest') || !opfDoc.querySelector('spine')) throw Error('Invalid EPUB package metadata.');
  const opfDir = dirname(opfPath);

  const manifestById = new Map();
  opfDoc.querySelectorAll("manifest > item").forEach((item) => {
    const id = item.getAttribute("id") || "";
    const href = item.getAttribute("href") || "";
    const mediaType = item.getAttribute("media-type") || "";
    const fullPath = resolveRelative(opfDir, href);
    if (!id || !fullPath || manifestById.has(id)) throw Error('Invalid EPUB manifest entry.');
    manifestById.set(id, { id, href, fullPath, mediaType });
  });

  const chapters = [];
  opfDoc.querySelectorAll("spine > itemref").forEach((itemref, index) => {
    const idref = itemref.getAttribute("idref") || "";
    const item = manifestById.get(idref);
    if (!item) throw Error('EPUB spine references a missing manifest item.');
    const lower = item.fullPath.toLowerCase();
    if (!lower.endsWith(".xhtml") && !lower.endsWith(".html") && item.mediaType !== "application/xhtml+xml") {
      return;
    }
    if (!zip.file(item.fullPath)) throw Error('EPUB spine chapter is missing from the archive.');
    chapters.push({
      id: item.id,
      label: item.href || item.fullPath,
      path: item.fullPath,
      order: index,
      isXhtml: item.mediaType === "application/xhtml+xml" || /\.xhtml$/i.test(item.fullPath)
    });
  });

  return chapters;
}


export async function openEpubArchive(bytes) {
  if (bytes.byteLength > 50 * 1024 * 1024) throw Error('EPUB archives must be smaller than 50 MB.');
  const JSZip = await loadZipLibrary();
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files);
  if (entries.length > 5000 || entries.reduce((sum, file) => sum + (file._data?.uncompressedSize || 0), 0) > 200 * 1024 * 1024) throw Error('EPUB archive exceeds the 200 MB / 5,000 entry limit.');
  if (entries.some(file => file.unsafeOriginalName && file.unsafeOriginalName !== file.name)) throw Error('Unsafe EPUB archive paths are unsupported.');
  if (!zip.file('mimetype') || await zip.file('mimetype').async('text') !== 'application/epub+zip') throw Error('Invalid EPUB mimetype.');
  if (zip.file('META-INF/encryption.xml') || entries.some(file => /^META-INF\/.*signatures.*\.xml$/i.test(file.name))) throw Error('Encrypted or signed EPUB archives are unsupported.');
  const chapters = await discoverEpubChapters(zip);
  if (!chapters.length) throw Error('No XHTML/HTML chapters found in EPUB.');
  return { zip, chapters, JSZip };
}
async function loadZipLibrary() {
  if (globalThis.JSZip?.loadAsync) return globalThis.JSZip;
  if (typeof globalThis.require === 'function' && globalThis.require.config) {
    return await new Promise((resolve, reject) => globalThis.require(['/lib/jszip/jszip.min.js'], resolve, reject));
  }
  await new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = '/lib/jszip/jszip.min.js';
    script.onload = resolve; script.onerror = () => reject(Error('EPUB archive library could not be loaded.')); document.head.appendChild(script);
  });
  if (!globalThis.JSZip?.loadAsync) throw Error('EPUB archive library is unavailable.');
  return globalThis.JSZip;
}
