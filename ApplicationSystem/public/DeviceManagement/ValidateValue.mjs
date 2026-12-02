// Nodevision/ApplicationSystem/public/DeviceManagement/ValidateValue.mjs
// This module safely copies JSON data and validates it against the descriptor schema.

import { IDENTIFIER_PATTERN } from './Vocabulary.mjs';

// Copy data without invoking accessors or accepting prototypes, functions, cycles, or non-JSON values.
export function copyJson(value, path = '$', seen = new Set(), depth = 0) {
  if (depth > 64) throw new TypeError(`${path}: nesting exceeds 64 levels`);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object') throw new TypeError(`${path}: expected JSON data`);
  if (seen.has(value)) throw new TypeError(`${path}: circular reference`);
  const array = Array.isArray(value);
  if (!array && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new TypeError(`${path}: expected a plain object`);
  }
  seen.add(value);
  const result = array ? [] : Object.create(null);
  const entries = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(entries)) {
    if (array && key === 'length') continue;
    if (typeof key !== 'string' || key === '__proto__' || key === 'constructor' || key === 'prototype') throw new TypeError(`${path}: forbidden key`);
    const entry = entries[key];
    if (!entry.enumerable || !('value' in entry)) throw new TypeError(`${path}.${key}: expected enumerable data property`);
    if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)) throw new TypeError(`${path}: invalid array property`);
    result[key] = copyJson(entry.value, `${path}.${key}`, seen, depth + 1);
  }
  if (array && Object.keys(result).length !== value.length) throw new TypeError(`${path}: sparse array`);
  seen.delete(value);
  return result;
}

export function validateValue(value, schema, path = '$') {
  const fail = message => { throw new TypeError(`${path}: ${message}`); };
  if (schema === 'json') return;
  if (typeof schema === 'string') {
    if (schema === 'identifier') {
      if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) fail('expected a dotted lower-case identifier');
    } else if (typeof value !== schema || (schema === 'string' && !value.trim())) fail(`expected nonempty ${schema}`);
    return;
  }
  if (schema.choice) {
    if (!schema.choice.includes(value)) fail(`expected one of ${schema.choice.join(', ')}`);
    return;
  }
  if (schema.list) {
    if (!Array.isArray(value)) fail('expected array');
    value.forEach((item, index) => validateValue(item, schema.list, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('expected object');
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(schema.fields, key)) fail(`unknown field ${key}`);
    validateValue(value[key], schema.fields[key], `${path}.${key}`);
  }
  for (const key of schema.required) if (!Object.hasOwn(value, key)) fail(`missing required field ${key}`);
}
