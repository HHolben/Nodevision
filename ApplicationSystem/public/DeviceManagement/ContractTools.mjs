// Nodevision/ApplicationSystem/public/DeviceManagement/ContractTools.mjs
// This module provides shared structural checks and JSON normalization for device management data contracts.

import { copyJson, validateValue } from './ValidateValue.mjs';

export const list = item => ({ list: item });
export const object = (fields, required = []) => ({ fields, required });
export const choice = (...values) => ({ choice: values });
export const ref = 'string';

export function normalize(input, schema) {
  const value = copyJson(input);
  validateValue(value, schema);
  return value;
}

export function checkRef(value, path) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
    throw new TypeError(`${path}: expected an opaque identifier`);
  }
}

export function checkUnique(values, path) {
  if (new Set(values).size !== values.length) throw new TypeError(`${path}: duplicate identifier`);
}

export function checkTime(value, path) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`${path}: expected nonnegative epoch milliseconds`);
}

export function parseContract(json, normalizeContract) {
  if (typeof json !== 'string') throw new TypeError('expected JSON text');
  return normalizeContract(JSON.parse(json));
}
