// Nodevision/ApplicationSystem/public/PointCloud/PointCloudDisplay.mjs
// This module owns the buffered Three.js point display, navigation controls and disposal for one File View instance.

import { createPointBuffers } from './PointBuffers.mjs';
import { orderPointsForDensity } from './PointDisplayOrder.mjs';
import { createPointSelection } from './PointSelectionState.mjs';
import { mountPointRegionTools } from './PointRegionTools.mjs';
import { createPointPlaneActions } from './PointPlaneActions.mjs';
import { createDensitySelector, setDensityOptions, createClassificationSelector } from './PointDisplayControls.mjs';

export function mountPointCloud(host, sample, THREE, OrbitControls, onCountChange = () => {}) {
  const originalPoints = orderPointsForDensity(sample.points);
  let points = originalPoints;
  // The source remains double precision; conversion may reject unrenderable extents.
  let buffers = createPointBuffers(points);
  const canvasHost = document.createElement('div');
  canvasHost.style.height = '60%';
  canvasHost.style.minHeight = '8rem';
  canvasHost.style.width = '100%';
  const controlsHost = document.createElement('div');
  const colorSelect = document.createElement('select');
  colorSelect.setAttribute('aria-label', 'Point color');
  for (const mode of ['height', ...(points.intensity ? ['intensity'] : []), ...(points.classification ? ['classification'] : []), ...(points.rgb ? ['rgb'] : [])]) {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = mode === 'rgb' ? 'Source RGB' : mode[0].toUpperCase() + mode.slice(1);
    colorSelect.appendChild(option);
  }
  const density = createDensitySelector(points.count);
  const classificationFilter = createClassificationSelector(points);
  const background = document.createElement('select');
  background.setAttribute('aria-label', 'Background');
  for (const [value, label] of [['#1a1a1a', 'Dark background'], ['#ffffff', 'Light background']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    background.appendChild(option);
  }
  const sizeInput = document.createElement('input');
  sizeInput.type = 'range';
  sizeInput.min = '1';
  sizeInput.max = '10';
  sizeInput.value = '2';
  sizeInput.setAttribute('aria-label', 'Point size');
  const fitButton = document.createElement('button');
  fitButton.type = 'button';
  fitButton.textContent = 'Fit points';
  const inspection = document.createElement('p');
  inspection.textContent = 'Click a displayed point to inspect its source coordinates.';
  controlsHost.append(colorSelect, sizeInput, fitButton, background, density);
  if (classificationFilter) controlsHost.appendChild(classificationFilter);
  host.append(controlsHost, inspection, canvasHost);

  // The double-precision source coordinates remain untouched; only GPU positions are locally rebased.
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a1a1a');
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000000);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({antialias: true});
  } catch (error) {
    canvasHost.remove();
    controlsHost.remove();
    inspection.remove();
    throw error;
  }
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3));
  const material = new THREE.PointsMaterial({size: 2, sizeAttenuation: false, vertexColors: true});
  const cloud = new THREE.Points(geometry, material);
  scene.add(cloud);
  canvasHost.appendChild(renderer.domElement);
  let controls;
  try {
    controls = new OrbitControls(camera, renderer.domElement);
  } catch (error) {
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    canvasHost.remove();
    controlsHost.remove();
    inspection.remove();
    throw error;
  }
  const draw = () => renderer.render(scene, camera);
  const fit = () => {
    const span = Math.max(...buffers.max.map((value, axis) => value - buffers.min[axis]), 1);
    camera.near = Math.max(span / 10000, 0.001);
    camera.far = Math.max(span * 100, 100);
    camera.position.set(span, span, span);
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.update();
    draw();
  };
  const resize = () => {
    const width = Math.max(canvasHost.clientWidth, 1);
    const height = Math.max(canvasHost.clientHeight, 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  };
  const recolor = () => {
    buffers = createPointBuffers(points, colorSelect.value);
    const attribute = geometry.getAttribute('color');
    attribute.array.set(buffers.colors);
    attribute.needsUpdate = true;
    draw();
  };
  const resizePoints = () => { material.size = Number(sizeInput.value); draw(); };
  const inspect = event => {
    const bounds = renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const pointer = new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    const ray = new THREE.Raycaster();
    const span = Math.max(...buffers.max.map((value, axis) => value - buffers.min[axis]), 1);
    ray.params.Points.threshold = span / 200;
    ray.setFromCamera(pointer, camera);
    const index = ray.intersectObject(cloud)[0]?.index;
    if (!Number.isInteger(index) || index < 0 || index >= points.count) return;
    const xyz = Array.from(points.coordinates.subarray(index * 3, index * 3 + 3));
    const sourceIndex = points.sourceIndices ? points.sourceIndices[index] : index + (points.start || 0);
    const attributes = [];
    if (points.intensity) attributes.push(`intensity ${points.intensity[index]}`);
    if (points.classification) attributes.push(`classification ${points.classification[index]}`);
    if (points.returns && points.returnCounts) attributes.push(`return ${points.returns[index]} of ${points.returnCounts[index]}`);
    inspection.textContent = `Source point ${sourceIndex + 1}: X ${xyz[0]}, Y ${xyz[1]}, Z ${xyz[2]}${attributes.length ? '; ' + attributes.join('; ') : ''}.`;
  };
  const changeBackground = () => { scene.background.set(background.value); draw(); };
  const changeDensity = () => {
    const count = Number(density.value);
    geometry.setDrawRange(0, count);
    onCountChange(count, classificationFilter?.value || null, selection.isRegion());
    draw();
  };
  const selection = createPointSelection(originalPoints, (nextPoints, filter, region) => {
    const nextBuffers = createPointBuffers(nextPoints, colorSelect.value);
    const nextGeometry = new THREE.BufferGeometry();
    try {
      nextGeometry.setAttribute('position', new THREE.BufferAttribute(nextBuffers.positions, 3));
      nextGeometry.setAttribute('color', new THREE.BufferAttribute(nextBuffers.colors, 3));
    } catch (error) { nextGeometry.dispose(); throw error; }
    geometry.dispose(); geometry = nextGeometry; cloud.geometry = geometry;
    points = nextPoints; buffers = nextBuffers;
    setDensityOptions(density, points.count);
    onCountChange(points.count, filter, region);
    fit();
  });
  const planeActions = createPointPlaneActions(scene, THREE, () => selection.getPoints(), () => buffers.origin, sample.sourceName, draw);
  const regionTools = mountPointRegionTools(host, {
    select: bounds => selection.region(bounds),
    downsample: size => selection.downsample(size),
    clearRegion: () => selection.clearRegion(),
    fit: () => planeActions.fit(), clearPlane: () => planeActions.clearPlane(), download: plane => planeActions.download(plane),
  });
  const changeClassification = () => {
    try { selection.classification(classificationFilter.value); regionTools.reset(); }
    catch (error) { classificationFilter.value = selection.getFilter() || ''; inspection.textContent = error.message; }
  };
  controls.addEventListener('change', draw);
  colorSelect.addEventListener('change', recolor);
  sizeInput.addEventListener('input', resizePoints);
  fitButton.addEventListener('click', fit);
  background.addEventListener('change', changeBackground);
  density.addEventListener('change', changeDensity);
  classificationFilter?.addEventListener('change', changeClassification);
  renderer.domElement.addEventListener('click', inspect);
  let observer = null;
  const dispose = () => {
    observer?.disconnect();
    regionTools.dispose();
    planeActions.dispose();
    controls.removeEventListener('change', draw);
    colorSelect.removeEventListener('change', recolor);
    sizeInput.removeEventListener('input', resizePoints);
    fitButton.removeEventListener('click', fit);
    background.removeEventListener('change', changeBackground);
    density.removeEventListener('change', changeDensity);
    classificationFilter?.removeEventListener('change', changeClassification);
    renderer.domElement.removeEventListener('click', inspect);
    controls.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    canvasHost.remove();
    controlsHost.remove();
    inspection.remove();
  };
  try {
    observer = new ResizeObserver(resize);
    observer.observe(canvasHost);
    fit();
    resize();
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}
