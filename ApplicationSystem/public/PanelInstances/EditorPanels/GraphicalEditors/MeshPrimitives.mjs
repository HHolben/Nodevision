// Format-neutral, indexed triangle topology for editable mesh primitives.
// Coordinates are local to the primitive; adapters supply the insertion transform.
const dimension = (value, fallback) => {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) throw new RangeError('Primitive dimensions must be positive and at most 100000.');
  return n;
};
const count = (value, fallback, min, max) => {
  const n = Number(value ?? fallback);
  if (!Number.isInteger(n) || n < min || n > max) throw new RangeError(`Segment count must be an integer from ${min} to ${max}.`);
  return n;
};

export function createMeshPrimitive(type, options = {}) {
  const vertices = [], faces = [], edges = [];
  const vertex = (x, y, z) => (vertices.push([x, y, z]), vertices.length - 1);
  const triangle = (a, b, c) => faces.push([a, b, c]);
  const quad = (a, b, c, d) => { triangle(a, b, c); triangle(a, c, d); };
  let parameters;
  switch (type) {
    case 'vertex':
      parameters = {}; vertex(0, 0, 0); break;
    case 'plane': {
      const width = dimension(options.width, 1), height = dimension(options.height, 1);
      const subdivisions = count(options.subdivisions, 1, 1, 128);
      parameters = { width, height, subdivisions };
      for (let y = 0; y <= subdivisions; y++) for (let x = 0; x <= subdivisions; x++) vertex(width * (x / subdivisions - .5), height * (y / subdivisions - .5), 0);
      for (let y = 0; y < subdivisions; y++) for (let x = 0; x < subdivisions; x++) {
        const a = y * (subdivisions + 1) + x, b = a + 1, d = a + subdivisions + 1;
        quad(a, b, d + 1, d);
      }
      break;
    }
    case 'ellipse': {
      const radiusX = dimension(options.radiusX, .5), radiusY = dimension(options.radiusY, .5), segments = count(options.segments, 32, 3, 512);
      parameters = { radiusX, radiusY, segments }; vertex(0, 0, 0);
      for (let i = 0; i < segments; i++) { const a = 2 * Math.PI * i / segments; vertex(radiusX * Math.cos(a), radiusY * Math.sin(a), 0); }
      for (let i = 0; i < segments; i++) triangle(0, i + 1, (i + 1) % segments + 1);
      break;
    }
    case 'cube': {
      const width = dimension(options.width, 1), height = dimension(options.height, 1), depth = dimension(options.depth, 1);
      parameters = { width, height, depth };
      for (const [x,y,z] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]) vertex(x*width/2,y*height/2,z*depth/2);
      quad(0,3,2,1); quad(4,5,6,7); quad(0,1,5,4); quad(3,7,6,2); quad(0,4,7,3); quad(1,2,6,5);
      break;
    }
    case 'sphere': {
      const radius = dimension(options.radius, .5), horizontalSegments = count(options.horizontalSegments, 32, 3, 256), verticalSegments = count(options.verticalSegments, 16, 2, 128);
      parameters = { radius, horizontalSegments, verticalSegments };
      const top = vertex(0, radius, 0);
      for (let j = 1; j < verticalSegments; j++) {
        const phi = Math.PI * j / verticalSegments;
        for (let i = 0; i < horizontalSegments; i++) { const a = 2 * Math.PI * i / horizontalSegments; vertex(radius*Math.sin(phi)*Math.cos(a), radius*Math.cos(phi), radius*Math.sin(phi)*Math.sin(a)); }
      }
      const bottom = vertex(0, -radius, 0), ring = (j,i) => 1 + j * horizontalSegments + (i % horizontalSegments);
      for (let i = 0; i < horizontalSegments; i++) triangle(top, ring(0,i+1), ring(0,i));
      for (let j = 0; j < verticalSegments - 2; j++) for (let i = 0; i < horizontalSegments; i++) quad(ring(j,i), ring(j,i+1), ring(j+1,i+1), ring(j+1,i));
      for (let i = 0; i < horizontalSegments; i++) triangle(bottom, ring(verticalSegments-2,i), ring(verticalSegments-2,i+1));
      break;
    }
    case 'cylinder': {
      const topRadius = dimension(options.topRadius, .5), bottomRadius = dimension(options.bottomRadius, .5), height = dimension(options.height, 1), radialSegments = count(options.radialSegments, 32, 3, 512);
      parameters = { topRadius, bottomRadius, height, radialSegments };
      for (const [y,r] of [[-height/2,bottomRadius],[height/2,topRadius]]) for (let i = 0; i < radialSegments; i++) { const a = 2*Math.PI*i/radialSegments; vertex(r*Math.cos(a),y,r*Math.sin(a)); }
      const bottom = vertex(0,-height/2,0), top = vertex(0,height/2,0);
      for (let i = 0; i < radialSegments; i++) { const j = (i+1)%radialSegments; quad(i,radialSegments+i,radialSegments+j,j); triangle(bottom,i,j); triangle(top,radialSegments+j,radialSegments+i); }
      break;
    }
    default: throw new RangeError(`Unknown mesh primitive: ${type}`);
  }
  const normals = faces.map(([a,b,c]) => {
    const u = vertices[b].map((v,i) => v - vertices[a][i]), v = vertices[c].map((n,i) => n - vertices[a][i]);
    const n = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], length = Math.hypot(...n);
    return n.map(x => x / length);
  });
  return { type, parameters, vertices, edges, faces, normals };
}
