// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionManager.mjs
// This module manages in-memory device permission requests, scoped decisions, principal lifetimes, and trusted authorization gates.

import { createPrincipalAuthority } from './PrincipalAuthority.mjs';
import { createRegistryEvents } from './RegistryEvents.mjs';
import { normalizeOperation } from './PermissionScope.mjs';
import { validateConstraints } from './PermissionConstraints.mjs';
import { evaluatePolicy } from './PermissionPolicy.mjs';
import { copyJson } from './ValidateValue.mjs';

export function createPermissionManager(registry, clock = Date.now) {
  const events = createRegistryEvents(), requests = new Map(), rules = [], tickets = new WeakMap();
  let sequence = 0, disposed = false, generation = 0;
  function invalidate(predicate, reason) {
    for (const rule of rules) if (rule.status === 'granted' && predicate(rule)) {
      rule.status = 'revoked'; generation++; events.emit({ type: 'permission.invalidated', ruleId: rule.id, reason });
    }
    for (const request of requests.values()) if (request.status === 'pending' && predicate(request)) request.status = 'invalidated';
  }
  const principals = createPrincipalAuthority((id, reason) => { invalidate(item => item.principalId === id, reason); events.emit({ type: 'principal.disposed', principalId: id, reason }); });
  function active() { if (disposed) throw new Error('permission manager disposed'); }
  function expire() {
    events.assertMutable(); active();
    for (const rule of rules) if (rule.status === 'granted' && rule.expiresAt !== undefined && rule.expiresAt <= clock()) {
      rule.status = 'expired'; generation++; events.emit({ type: 'permission.expired', ruleId: rule.id });
    }
  }
  function request(handle, operation, options = {}) {
    events.assertMutable(); active();
    const principal = principals.resolve(handle);
    if (requests.size >= 4096) throw new RangeError('permission request limit reached');
    const scope = normalizeOperation(operation, registry);
    options = copyJson(options);
    for (const key of Object.keys(options)) if (!['duration', 'expiresAt', 'constraints', 'reason'].includes(key)) throw new TypeError(`unknown request option: ${key}`);
    const duration = options.duration || 'session';
    if (!['once', 'session', 'until'].includes(duration)) throw new TypeError('unsupported permission duration');
    if (duration === 'until' && (!Number.isSafeInteger(options.expiresAt) || options.expiresAt <= clock())) throw new TypeError('future expiration required');
    if (duration !== 'until' && options.expiresAt !== undefined) throw new TypeError('expiration requires until duration');
    const constraints = validateConstraints(options.constraints);
    if (options.reason !== undefined && (typeof options.reason !== 'string' || options.reason.length > 1000)) throw new TypeError('invalid reason');
    const id = `request-${++sequence}`;
    requests.set(id, { id, principalId: principal.id, principalLabel: principal.label, sessionId: principal.sessionId, scope, duration, expiresAt: options.expiresAt, constraints, status: 'pending', reason: options.reason });
    events.emit({ type: 'permission.requested', requestId: id });
    return id;
  }
  function decide(id, decision) {
    events.assertMutable(); active();
    const entry = requests.get(id);
    if (!entry || entry.status !== 'pending') throw new Error('request is not pending');
    if (!['granted', 'denied', 'prompt-required', 'unsupported', 'unavailable', 'unknown'].includes(decision)) throw new TypeError('unsupported decision');
    if (decision === 'prompt-required') return { status: decision };
    if (entry.expiresAt !== undefined && entry.expiresAt <= clock()) { entry.status = 'expired'; return { status: 'expired' }; }
    if (rules.length >= 4096) throw new RangeError('permission decision limit reached');
    entry.status = decision;
    const rule = { ...entry, id: `rule-${++sequence}`, status: decision, used: false };
    rules.push(rule); generation++;
    events.emit({ type: `permission.${decision}`, requestId: id, ruleId: rule.id });
    return { status: decision, ruleId: rule.id };
  }
  function evaluate(handle, operation, parameters = {}) {
    active(); expire();
    let principal, scope;
    try { principal = principals.resolve(handle); scope = normalizeOperation(operation, registry); }
    catch { return { status: 'denied', reason: 'invalid principal or target' }; }
    if (scope.channelRequired) return { status: 'denied', reason: 'actual channel required' };
    try { return evaluatePolicy(rules, principal, scope, parameters, clock()); }
    catch { return { status: 'denied', reason: 'invalid operation parameters' }; }
  }
  function authorize(handle, operation, parameters = {}) {
    events.assertMutable();
    const result = evaluate(handle, operation, parameters);
    if (result.status !== 'granted') return { status: result.status, reason: result.reason };
    const rule = result.rule;
    if (rule.duration === 'once') { rule.used = true; generation++; }
    const ticket = Object.freeze({});
    tickets.set(ticket, { generation, rule });
    return { status: 'granted', ticket };
  }
  function authorizeMany(handle, operations, parameters = {}) {
    events.assertMutable();
    if (!Array.isArray(operations) || !operations.length || operations.length > 32) throw new TypeError('one to 32 operations required');
    const results = operations.map(operation => evaluate(handle, operation, parameters));
    const denied = results.find(result => result.status !== 'granted');
    if (denied) return { status: denied.status, reason: denied.reason };
    expire();
    if (results.some(result => result.rule.status !== 'granted')) return { status: 'denied', reason: 'grant expired during authorization' };
    const selected = [...new Set(results.map(result => result.rule))];
    if (selected.some(rule => rule.duration === 'once')) { for (const rule of selected) if (rule.duration === 'once') rule.used = true; generation++; }
    const grants = results.map(result => {
      const ticket = Object.freeze({}); tickets.set(ticket, { generation, rule: result.rule });
      return { status: 'granted', ticket };
    });
    return { status: 'granted', grants };
  }
  const unsubscribe = registry.subscribe(event => {
    if (event.device && (event.type === 'device.deregistered' || event.type === 'device.descriptor-changed' || event.device.state.availability === 'unavailable')) {
      invalidate(item => item.scope.runtimeId === event.device.descriptor.identity.runtimeId, event.type);
    }
    if (event.type === 'provider.failed' || event.type === 'provider.deregistered') invalidate(item => item.scope.providerId === event.provider.id, event.type);
  });
  const consumer = Object.freeze({ request, evaluate(handle, op, params) { const result = evaluate(handle, op, params); return { status: result.status, reason: result.reason }; } });
  const admin = Object.freeze({
    createSession(label) { events.assertMutable(); active(); return principals.createSession(label); },
    createPrincipal(session, label) { events.assertMutable(); active(); return principals.createPrincipal(session, label); },
    isPrincipalActive(handle) { if (disposed) return false; try { principals.resolve(handle); return true; } catch { return false; } },
    disposePrincipal(handle) { events.assertMutable(); principals.disposePrincipal(handle); },
    disposeSession(handle) { events.assertMutable(); principals.disposeSession(handle); }, decide,
    cancelRequest(id) {
      events.assertMutable(); active(); const entry = requests.get(id);
      if (!entry || entry.status !== 'pending') return false;
      entry.status = 'cancelled'; events.emit({ type: 'permission.request-cancelled', requestId: id }); return true;
    },
    revoke(id) { events.assertMutable(); active(); const rule = rules.find(item => item.id === id); if (!rule || rule.status === 'revoked') return; rule.status = 'revoked'; generation++; events.emit({ type: 'permission.revoked', ruleId: id }); },
    clearRestriction(id) { events.assertMutable(); active(); const index = rules.findIndex(item => item.id === id && ['denied', 'revoked'].includes(item.status)); if (index >= 0) { rules.splice(index, 1); generation++; events.emit({ type: 'permission.restriction-cleared', ruleId: id }); } },
    expire, subscribe: events.subscribe,
    recordPlatformObservation(kind, status) { events.assertMutable(); active(); if (!['audio', 'video', 'output'].includes(kind) || !['granted', 'denied', 'cancelled', 'unavailable', 'unknown'].includes(status)) throw new TypeError('invalid platform observation'); events.emit({ type: 'platform.permission-observed', kind, status }); },
    inspectRequest(id) { active(); const request = requests.get(id); if (!request) return null; const { expiresAt, reason, ...required } = request; return copyJson({ ...required, ...(expiresAt !== undefined ? { expiresAt } : {}), ...(reason !== undefined ? { reason } : {}) }); },
    inspect() { active(); return rules.map(rule => ({ id: rule.id, status: rule.status, used: rule.used, principalId: rule.principalId, sessionId: rule.sessionId, scope: copyJson(rule.scope) })); },
    authorize, authorizeMany,
    isCurrent(result) { const record = tickets.get(result?.ticket); return !disposed && result?.status === 'granted' && Boolean(record && record.generation === generation && record.rule.status === 'granted' && (!record.rule.expiresAt || record.rule.expiresAt > clock())); }
  });
  return Object.freeze({ consumer, admin, dispose() { if (disposed) return; events.assertMutable(); principals.dispose(); unsubscribe(); disposed = true; requests.clear(); rules.length = 0; events.clear(); } });
}
