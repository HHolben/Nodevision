import * as THREE from '/lib/three/three.module.js';

// Capture only properties Three.js can animate without changing the document.
// Unknown binding forms must block saving rather than mask authored changes.
export function captureAnimationBaseline(root, clips) {
  const entries = new Map();
  for (const clip of clips) for (const track of clip.tracks || []) {
    const binding = THREE.PropertyBinding.parseTrackName(track.name);
    const object = THREE.PropertyBinding.findNode(root, binding.nodeName);
    const property = binding.propertyName;
    if (!object || binding.objectName || !['position', 'quaternion', 'scale', 'morphTargetInfluences'].includes(property)) throw Error('This animation cannot be safely checked for append-only saving.');
    let entry = entries.get(object);
    if (!entry) { entry = { object, values: {} }; entries.set(object, entry); }
    if (property === 'morphTargetInfluences') {
      if (!Array.isArray(object[property])) throw Error('Animated morph target is unavailable.');
      entry.values[property] = [...object[property]];
    } else {
      if (!object[property]?.clone) throw Error('Animated transform is unavailable.');
      entry.values[property] = object[property].clone();
    }
  }
  return [...entries.values()];
}

export function originalSceneSignature(root, animationBaseline, isEditorChild) {
  const savedChildren = [];
  const animatedState = [];
  function prune(object) {
    const children = object.children;
    if (!children?.length) return;
    const kept = children.filter(child => !isEditorChild(child));
    if (kept.length !== children.length) { savedChildren.push([object, children]); object.children = kept; }
    kept.forEach(prune);
  }
  try {
    for (const { object, values } of animationBaseline) {
      const restore = { object, values: {}, matrix: object.matrix.clone(), matrixWorldNeedsUpdate: object.matrixWorldNeedsUpdate };
      animatedState.push(restore);
      for (const [property, original] of Object.entries(values)) {
        if (property === 'morphTargetInfluences') { restore.values[property] = [...object[property]]; object[property].splice(0, object[property].length, ...original); }
        else { restore.values[property] = object[property].clone(); object[property].copy(original); }
      }
      object.updateMatrix();
    }
    prune(root);
    return JSON.stringify(root.toJSON());
  } finally {
    savedChildren.forEach(([object, children]) => { object.children = children; });
    for (const { object, values, matrix, matrixWorldNeedsUpdate } of animatedState) {
      for (const [property, value] of Object.entries(values)) {
        if (property === 'morphTargetInfluences') object[property].splice(0, object[property].length, ...value);
        else object[property].copy(value);
      }
      object.matrix.copy(matrix);
      object.matrixWorldNeedsUpdate = matrixWorldNeedsUpdate;
    }
  }
}
