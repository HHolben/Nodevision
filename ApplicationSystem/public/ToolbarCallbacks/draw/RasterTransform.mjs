// Nodevision/ApplicationSystem/public/ToolbarCallbacks/draw/RasterTransform.mjs
// Opens the official raster selection and transform sub-toolbar.
export default function RasterTransform() {
  window.dispatchEvent(new CustomEvent('nv-show-subtoolbar', { detail: { heading: 'Transform', force: true, toggle: true } }));
}
