// Nodevision/ApplicationSystem/public/MetaWorld/Creatures/Session.mjs
// This module tracks creature document edits and retains session drafts across world switches. It compares the current creature with the actual saved snapshot so edits made during a save remain dirty.
import { stageWorldDraft } from '../WorldDocumentDrafts.mjs';
import { buildWorldDefinition } from '../../PanelInstances/ViewPanels/GameViewDependencies/worldSave.mjs';

// Serialize only when checking or capturing creature editor state.
function definition(ctx) {
  return buildWorldDefinition({ existingWorldDefinition: ctx.currentWorldDefinition, objects: ctx.objects, lights: ctx.lights, movementState: ctx.movementState });
}
function signature(world) {
  return JSON.stringify({ creature: world.metadata.creature, objects: world.objects });
}

// The saved baseline must describe the submitted snapshot, not later live edits.
export function startCreatureSession(ctx, path, html, restored = false) {
  let baseline = signature(definition(ctx)), source = html, initialDirty = restored;
  const session = {
    get dirty() { return initialDirty || signature(definition(ctx)) !== baseline; },
    saved(updatedHtml, savedWorld) {
      source = updatedHtml;
      baseline = signature(savedWorld);
      initialDirty = false;
    },
    capture() { if (session.dirty) stageWorldDraft(path, definition(ctx), source); },
    dispose() { window.removeEventListener('beforeunload', unload); },
  };
  const unload = event => { if (session.dirty) { event.preventDefault(); event.returnValue = ''; } };
  window.addEventListener('beforeunload', unload);
  ctx.creatureDocumentSession = session;
}

export function captureCreatureSession(ctx) {
  const session = ctx?.creatureDocumentSession;
  if (!session) return;
  session.capture();
  session.dispose();
  delete ctx.creatureDocumentSession;
}

export function allowCreatureSwitch(ctx, path) {
  if (!ctx?.creatureDocumentSession || ctx.currentWorldPath === path || !ctx.creatureDocumentSession.dirty) return true;
  return window.confirm('This creature has unsaved definition edits. Keep a session draft and open the other file? Save the creature to preserve it across application restarts.');
}
