// Split an untextured OBJ edge without regenerating the rest of the document.
// The new vertex is placed after the last vertex declaration. Existing negative
// references following that point are converted to equivalent absolute indices.
export function sliceObjEdgeSource(source, a, b, midpoint) {
  if (![a, b].every(Number.isInteger) || a < 0 || b < 0 || a === b || !Array.isArray(midpoint) || midpoint.length !== 3 || !midpoint.every(Number.isFinite)) throw Error('Invalid OBJ edge.');
  const pieces = String(source).split(/(\r\n|\n)/);
  const records = [];
  let vertexCount = 0, lastVertexLine = -1;
  for (let i = 0; i < pieces.length; i += 2) {
    const line = pieces[i];
    const content = line.split('#')[0];
    if (/\\\s*$/.test(content)) throw Error('OBJ line continuations cannot yet be sliced safely.');
    const tokens = [...content.matchAll(/\S+/g)];
    if (!tokens.length) continue;
    const kind = tokens[0][0];
    if (kind === 'v') {
      const values = tokens.slice(1, 4).map(token => Number(token[0]));
      if (values.length !== 3 || !values.every(Number.isFinite)) throw Error('Invalid OBJ vertex record; edge slice was not applied.');
      vertexCount++; lastVertexLine = i;
    }
    if (['curv', 'curv2', 'surf', 'parm', 'trim', 'hole', 'scrv', 'sp', 'con'].includes(kind)) throw Error('OBJ free-form geometry cannot yet be sliced safely.');
    if (!['f', 'l', 'p'].includes(kind)) continue;
    const refs = tokens.slice(1).map(token => {
      const match = token[0].match(/^(-?\d+)(?:\/(-?\d*))?(?:\/(-?\d*))?$/);
      if (!match) throw Error('Invalid OBJ geometry reference; edge slice was not applied.');
      const n = Number(match[1]);
      const index = n < 0 ? vertexCount + n : n - 1;
      if (!Number.isSafeInteger(n) || n === 0 || index < 0 || index >= vertexCount) throw Error('OBJ geometry contains an unsupported vertex reference.');
      return { token, n, index };
    });
    records.push({ line: i, kind, refs });
  }
  if (a >= vertexCount || b >= vertexCount) throw Error('OBJ edge vertex does not exist.');
  const newIndex = vertexCount;
  let touched = 0;
  for (const record of records) {
    const additions = new Set();
    if (record.kind !== 'p') for (let j = 0; j < record.refs.length; j++) {
      if (j === record.refs.length - 1 && record.kind !== 'f') continue;
      const x = record.refs[j].index, y = record.refs[(j + 1) % record.refs.length].index;
      if ((x === a && y === b) || (x === b && y === a)) additions.add(j);
    }
    if (additions.size && record.line < lastVertexLine) throw Error('This edge precedes a later vertex declaration and cannot yet be sliced safely.');
    if (additions.size && record.refs.some(ref => ref.token[0].includes('/'))) throw Error('Textured or normal-indexed edges cannot yet be sliced safely.');
    if (additions.size) touched += additions.size;
    if (record.line < lastVertexLine || (!additions.size && !record.refs.some(ref => ref.n < 0))) continue;
    // Work backward so token offsets continue to refer to the original line.
    let line = pieces[record.line];
    for (let j = record.refs.length - 1; j >= 0; j--) {
      const { token, n, index } = record.refs[j];
      const replacement = (n < 0 ? String(index + 1) + token[0].slice(String(n).length) : token[0]) + (additions.has(j) ? ' ' + String(newIndex + 1) : '');
      line = line.slice(0, token.index) + replacement + line.slice(token.index + token[0].length);
    }
    pieces[record.line] = line;
  }
  if (!touched) throw Error('Select two joined OBJ vertices or hover an edge first.');
  const newline = pieces[lastVertexLine + 1] || '\n';
  // A touched edge must follow the last vertex, so a separator exists here.
  pieces.splice(lastVertexLine + 2, 0, 'v ' + midpoint.map(String).join(' '), newline);
  return { source: pieces.join(''), vertexIndex: newIndex };
}
