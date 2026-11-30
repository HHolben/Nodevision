// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDocumentSession.test.mjs
// These tests verify per-instance edit generations, save ownership, and disposal without requiring browser or operating-system facilities.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldDocumentSession, bindWorldDocumentSession, markWorldDocumentChanged } from './WorldDocumentSession.mjs';

test('independent instances track observed edits and retain changes during a save', () => {
  const first = createWorldDocumentSession('world.html');
  const second = createWorldDocumentSession('world.html');
  const firstWorld = {}, secondWorld = {};
  bindWorldDocumentSession(firstWorld, first);
  bindWorldDocumentSession(secondWorld, second);
  markWorldDocumentChanged(firstWorld);
  const operation = first.beginSave();
  assert.equal(first.beginSave(), null);
  markWorldDocumentChanged(firstWorld);
  assert.equal(first.finishSave(operation, true), false);
  assert.equal(first.dirty, true);
  assert.equal(second.dirty, false);
  markWorldDocumentChanged(secondWorld);
  const next = first.beginSave();
  assert.equal(first.finishSave(next, true), true);
  assert.equal(first.dirty, false);
  assert.equal(second.dirty, true);
});

test('failed saves and disposal cannot advance saved state', () => {
  const session = createWorldDocumentSession('world.html');
  session.changed();
  const failed = session.beginSave();
  assert.equal(session.finishSave(failed, false), false);
  assert.equal(session.dirty, true);
  const pending = session.beginSave();
  session.dispose();
  assert.equal(session.finishSave(pending, true), false);
  assert.equal(session.beginSave(), null);
  session.changed();
  assert.equal(session.generation, 1);
});

test('owner disposal invalidates pending operations without affecting another instance', () => {
  let disposed = false;
  const session = createWorldDocumentSession('world.html', () => disposed);
  const other = createWorldDocumentSession('world.html');
  session.changed();
  const pending = session.beginSave();
  disposed = true;
  assert.equal(session.disposed, true);
  assert.equal(session.finishSave(pending, true), false);
  assert.equal(session.dirty, true);
  assert.ok(other.beginSave());
});
