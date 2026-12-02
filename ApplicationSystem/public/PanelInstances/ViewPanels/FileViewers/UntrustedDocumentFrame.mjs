// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/UntrustedDocumentFrame.mjs
// This module restricts executable document frames before navigation; it is not a complete workspace security boundary.

export function restrictDocumentFrame(frame) {
  // An opaque origin prevents document scripts from directly reaching the parent DOM.
  // Do not add allow-same-origin: scripts could then remove the sandbox.
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('allow', "camera 'none'; microphone 'none'; speaker-selection 'none'; midi 'none'");
}

// Read-only SVG inspection needs parent DOM access, but the SVG must never run scripts.
export function restrictInspectableSvgFrame(frame) {
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('allow', "camera 'none'; microphone 'none'; speaker-selection 'none'; midi 'none'");
}
