// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldResourceLoaders.mjs
// This module lazily loads and caches the runtime, geometry and texture adapters needed when initializing a Game View world.

let objectFileGeometryApplier = null;
let objectFileGeometryLoaderPromise = null;
let imagePlaneTextureApplier = null;
let imagePlaneLoaderPromise = null;
let stlLoaderPromise = null;
let metaWorldRuntimePromise = null;

export async function ensureMetaWorldRuntime() {
  if (!metaWorldRuntimePromise) {
    metaWorldRuntimePromise = import("/MetaWorld/MetaWorldRuntime.mjs");
  }
  return metaWorldRuntimePromise;
}

export async function ensureObjectFileGeometryApplier() {
  if (objectFileGeometryApplier) return objectFileGeometryApplier;
  if (!objectFileGeometryLoaderPromise) {
    objectFileGeometryLoaderPromise = import("./objectFileLoader.mjs")
      .then((mod) => {
        objectFileGeometryApplier = mod.applyObjectFileGeometry;
        return objectFileGeometryApplier;
      })
      .catch((err) => {
        console.warn("Object file geometry loader failed to load:", err);
        objectFileGeometryLoaderPromise = null;
        objectFileGeometryApplier = null;
        return null;
      });
  }
  return objectFileGeometryLoaderPromise;
}

export async function ensureStlLoader() {
  if (stlLoaderPromise) return stlLoaderPromise;
  stlLoaderPromise = import("/lib/three/STLLoader.js").then((mod) => new mod.STLLoader());
  return stlLoaderPromise;
}

export async function ensureImagePlaneTextureApplier() {
  if (imagePlaneTextureApplier) return imagePlaneTextureApplier;
  if (!imagePlaneLoaderPromise) {
    imagePlaneLoaderPromise = import("./imagePlaneLoader.mjs")
      .then((mod) => {
        imagePlaneTextureApplier = mod.applyImagePlaneTexture;
        return imagePlaneTextureApplier;
      })
      .catch((err) => {
        console.warn("Image plane loader failed to load:", err);
        imagePlaneLoaderPromise = null;
        imagePlaneTextureApplier = null;
        return null;
      });
  }
  return imagePlaneLoaderPromise;
}

