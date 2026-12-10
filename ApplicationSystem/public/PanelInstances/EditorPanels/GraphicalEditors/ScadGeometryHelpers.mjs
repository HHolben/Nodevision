// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/ScadGeometryHelpers.mjs
// Geometry helpers for SCAD selection, shape projection, and polygon checks.

export function numberOrZero(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function scadVertexWorldPoint(obj) {
  if (obj?.type !== "vertexPath" && obj?.type !== "line") return null;
  const points = Array.isArray(obj.params?.points) ? obj.params.points : [];
  if (points.length !== 1 || !Array.isArray(points[0])) return null;
  const point = points[0];
  const translate = Array.isArray(obj.transform?.translate) ? obj.transform.translate : [0, 0, 0];
  const scale = Array.isArray(obj.transform?.scale) ? obj.transform.scale : [1, 1, 1];
  return {
    id: obj.id,
    x: numberOrZero(translate[0]) + numberOrZero(point[0]) * (Number(scale[0]) || 1),
    y: numberOrZero(translate[1]) + numberOrZero(point[1]) * (Number(scale[1]) || 1),
    z: numberOrZero(translate[2]) + numberOrZero(point[2]) * (Number(scale[2]) || 1),
  };
}

export function scadVertexPathWorldPoints(obj) {
  if (obj?.type !== "vertexPath" && obj?.type !== "line") return [];
  const points = Array.isArray(obj.params?.points) ? obj.params.points : [];
  const translate = Array.isArray(obj.transform?.translate) ? obj.transform.translate : [0, 0, 0];
  const scale = Array.isArray(obj.transform?.scale) ? obj.transform.scale : [1, 1, 1];
  return points
    .filter((point) => Array.isArray(point))
    .map((point) => ({
      id: obj.id,
      x: numberOrZero(translate[0]) + numberOrZero(point[0]) * (Number(scale[0]) || 1),
      y: numberOrZero(translate[1]) + numberOrZero(point[1]) * (Number(scale[1]) || 1),
      z: numberOrZero(translate[2]) + numberOrZero(point[2]) * (Number(scale[2]) || 1),
    }));
}

export function scadShapeWorldPoints(obj) {
  if (!obj) return [];
  if (obj.type === "vertexPath" || obj.type === "line") return scadVertexPathWorldPoints(obj);
  let points = null;
  if (obj.type === "circle") {
    const radius = Math.max(0.1, numberOrZero(obj.params?.radius || obj.params?.r || 5));
    points = Array.from({ length: 32 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 32;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    });
  } else if (obj.type === "rectangle") {
    const width = Math.max(0.1, numberOrZero(obj.params?.width || 20));
    const height = Math.max(0.1, numberOrZero(obj.params?.height || 10));
    points = [[0, 0], [width, 0], [width, height], [0, height]];
  } else if (obj.type === "square") {
    const size = Math.max(0.1, numberOrZero(obj.params?.size || 12));
    points = [[0, 0], [size, 0], [size, size], [0, size]];
  } else if (obj.type === "text") {
    const size = Math.max(1, numberOrZero(obj.params?.size || 10));
    const text = String(obj.params?.text || "Text");
    const width = Math.max(size, text.length * size * 0.62);
    const height = size;
    points = [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]];
  } else if (obj.type === "polygon" || obj.type === "triangle") {
    points = Array.isArray(obj.params?.points) ? obj.params.points : [];
  } else {
    return [];
  }
  const translate = Array.isArray(obj.transform?.translate) ? obj.transform.translate : [0, 0, 0];
  const scale = Array.isArray(obj.transform?.scale) ? obj.transform.scale : [1, 1, 1];
  return points
    .filter((point) => Array.isArray(point))
    .map((point) => ({
      id: obj.id,
      x: numberOrZero(translate[0]) + numberOrZero(point[0]) * (Number(scale[0]) || 1),
      y: numberOrZero(translate[1]) + numberOrZero(point[1]) * (Number(scale[1]) || 1),
      z: numberOrZero(translate[2]) + numberOrZero(point[2]) * (Number(scale[2]) || 1),
    }));
}

export function scadVerticesAreCoplanar(vertices, epsilon = 1e-5) {
  if (!Array.isArray(vertices) || vertices.length < 3) return false;
  const z = vertices[0]?.z ?? 0;
  return vertices.every((vertex) => Math.abs((vertex?.z ?? 0) - z) <= epsilon);
}

export function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += (a.x * b.y) - (b.x * a.y);
  }
  return Math.abs(area) / 2;
}

