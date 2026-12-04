// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/SafeFunctionCurve.mjs
// Compile bounded mathematical curves without executing authored JavaScript in the workspace.

import { compileMathExpression } from '../../../MetaWorld/Expressions/ExpressionParser.mjs';

const allowed = new Set(['x', 'sin', 'cos', 'tan', 'sqrt', 'abs', 'floor', 'ceil', 'min', 'max', 'exp', 'log', 'pi', 'e', 'sqrt2', 'ln2', 'ln10']);
const mathMembers = new Set([...allowed].filter(name => name !== 'x'));

function expandPowers(source) {
  const pattern = /\bMath\s*\.\s*pow\s*\(/i;
  for (let count = 0; count < 64; count++) {
    const match = pattern.exec(source);
    if (!match) return source;
    const start = match.index + match[0].length;
    let depth = 1, comma = -1, end = -1;
    for (let i = start; i < source.length; i++) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')') { if (--depth === 0) { end = i; break; } }
      else if (source[i] === ',' && depth === 1) { if (comma !== -1) throw Error('Math.pow requires two arguments'); comma = i; }
    }
    if (end < 0 || comma < start || comma === start || comma === end - 1) throw Error('Math.pow requires two arguments');
    source = `${source.slice(0, match.index)}((${source.slice(start, comma)})^(${source.slice(comma + 1, end)}))${source.slice(end + 1)}`;
    if (source.length > 4096) throw Error('Expression is too complex');
  }
  throw Error('Expression is too complex');
}

export function compileSafeFunctionCurve(equation) {
  let source = String(equation || '').trim();
  if (!source || source.length > 512) throw Error('Expression is empty or too long');
  let depth = 0;
  for (const char of source) {
    if (char === '(' && ++depth > 32) throw Error('Expression is too deeply nested');
    if (char === ')' && --depth < 0) throw Error('Unbalanced expression');
  }
  if (depth !== 0) throw Error('Unbalanced expression');
  source = expandPowers(source).replace(/\*\*/g, '^');
  source = source.replace(/\bMath\s*\.\s*([A-Za-z][A-Za-z0-9_]*)/g, (_match, member) => {
    const name = member.toLowerCase();
    if (!mathMembers.has(name)) throw Error('Unsupported Math function or constant');
    return name;
  });
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*/g) || [];
  for (const token of tokens) {
    if (/^[A-Za-z_]/.test(token) && !allowed.has(token.toLowerCase())) throw Error('Unsupported symbol in mathematical expression');
  }
  const compiled = compileMathExpression(source, ['x']);
  return x => {
    const value = compiled.evaluate({ x });
    return Number.isFinite(value) ? Math.max(-100, Math.min(100, value)) : null;
  };
}

export function safeFunctionCurveOrDefault(equation) {
  try { return compileSafeFunctionCurve(equation); }
  catch (error) {
    console.warn('Unsupported math-function expression; using the existing sine fallback:', error.message);
    return x => Math.sin(x);
  }
}
