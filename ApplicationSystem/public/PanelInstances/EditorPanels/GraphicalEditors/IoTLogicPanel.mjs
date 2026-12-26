// Per-document logic, variable and simulator controls. All persistent edits go through the source transaction.
import { BLOCKS, connectionProblem, createIoTSimulator, logicDiagnostics, upgradeIoTDocument } from './IoTLogic.mjs';
import { readIoTDocument } from './IoTDocument.mjs';
import { randomId } from '/utils/randomId.mjs';

const make = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
const uniqueId = () => 'i' + randomId().replaceAll('-', '');
const button = (label, handler) => { const node = make('button', label); node.type = 'button'; node.addEventListener('click', handler); return node; };
const option = (value, text) => { const node = make('option', text); node.value = value; return node; };
const field = (label, control) => { const node = make('label', label + ' '); node.append(control); return node; };

export function mountIoTLogicPanel({ host, source, apply, onSimulation = () => {}, additionalDiagnostics = () => [], beforeStart = () => {} }) {
  const root = make('section'); root.setAttribute('aria-label', 'Logic editor');
  root.style.cssText = 'min-width:360px;flex:1 1 420px;display:flex;flex-direction:column;gap:6px';
  const title = make('h3', 'Logic Editor');
  const description = make('p', 'Drag from an output to a compatible input, or select the two ports. Drag block headings to move them.');
  const variables = make('details'); variables.open = true;
  variables.append(make('summary', 'Variables'));
  const name = make('input'); name.placeholder = 'ledEnabled'; name.setAttribute('aria-label', 'Variable name');
  const initial = make('input'); initial.type = 'checkbox';
  const access = make('select'); access.setAttribute('aria-label', 'Web access');
  access.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write'));
  const variableList = make('div');
  variables.append(field('Variable name', name), field('Initial value', initial), field('Web access', access),
    button('Add Boolean variable', () => mutate(model => { model.variables.push({ id:uniqueId(), name:name.value.trim(), initial:initial.checked, access:access.value }); })), variableList);
  const palette = make('div'); palette.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px';
  const addBlock = type => mutate(model => { const index = model.blocks.length; model.blocks.push({ id:uniqueId(), type, x:30 + (index % 3) * 250, y:35 + Math.floor(index / 3) * 170, variable:null, pin:null }); });
  for (const type of ['buttonClicked','toggleBoolean','readVariable','setVariable','variableChanged','digitalWrite']) palette.append(button(`Add ${BLOCKS[type].label}`, () => addBlock(type)));
  const status = make('div'); status.setAttribute('role', 'status');
  const viewport = make('div'); viewport.setAttribute('aria-label', 'Logic canvas');
  viewport.style.cssText = 'height:360px;overflow:auto;border:1px solid #aab4bf;background:#f1f5f9;position:relative';
  const canvas = make('div'); canvas.style.cssText = 'position:relative;width:1100px;height:700px;transform-origin:top left';
  viewport.append(canvas);
  const zoom = make('input'); zoom.type = 'range'; zoom.min = '0.5'; zoom.max = '1.5'; zoom.step = '0.1'; zoom.value = '1';
  zoom.addEventListener('input', () => { canvas.style.transform = `scale(${Number(zoom.value)})`; });
  const connections = make('div');
  const sim = make('div'); sim.setAttribute('aria-label', 'Simulation');
  sim.style.cssText = 'border:1px solid #9ca3af;padding:8px;display:grid;gap:6px';
  const simTitle = make('strong', 'Simulated device');
  const state = make('div'); state.setAttribute('role', 'status');
  const values = make('div'), pinStates = make('div');
  sim.append(simTitle, button('Run simulation', start), button('Pause simulation', () => runtime?.pause()),
    button('Stop simulation', () => runtime?.stop()), button('Reset simulation', () => runtime?.reset()), state, values, pinStates);
  root.append(title, description, variables, palette, field('Zoom', zoom), viewport, connections, status, sim); host.append(root);
  let pending = null, runtime = null, runtimeModel = null, disposed = false;
  function model() { return upgradeIoTDocument(readIoTDocument(source.value).model); }
  function mutate(fn) { try { apply(current => fn(current)); } catch (error) { status.textContent = error.message; } }
  function stopForEdit() { if (runtime) { runtime.dispose(); runtime = null; runtimeModel = null; renderSimulation(); } }
  function start() {
    try {
      beforeStart();
      if (runtime?.snapshot().state === 'paused') { runtime.start(); return true; }
      runtime?.dispose(); runtimeModel = structuredClone(model());
      const issues = additionalDiagnostics(runtimeModel); if (issues.length) throw Error(issues.join(' '));
      runtime = createIoTSimulator(runtimeModel, renderSimulation); runtime.start(); return true;
    } catch (error) { state.textContent = `Cannot run: ${error.message}`; return false; }
  }
  function renderSimulation() {
    const snapshot = runtime?.snapshot();
    state.textContent = snapshot ? `Simulation: ${snapshot.state}` : 'Simulation stopped.';
    values.replaceChildren(); pinStates.replaceChildren();
    onSimulation(snapshot, runtimeModel, runtime);
    if (!snapshot || !runtimeModel) return;
    for (const variable of runtimeModel.variables) values.append(make('div', `${variable.name}: ${snapshot.values[variable.id]}`));
    for (const pin of runtimeModel.pins) {
      const active = snapshot.pins[pin.name];
      pinStates.append(make('div', `${pin.name} (GPIO ${pin.gpio}, ${pin.direction}): ${active ? 'HIGH ●' : 'LOW ○'}`));
    }
  }
  function refresh() {
    if (disposed) return;
    canvas.replaceChildren(); variableList.replaceChildren(); connections.replaceChildren();
    let current;
    try { current = model(); } catch (error) { status.textContent = error.message; return; }
    for (const variable of current.variables) {
      const row = make('div', `${variable.name} (${variable.access}, initial ${variable.initial}) `);
      const rename = make('input'); rename.value = variable.name; rename.setAttribute('aria-label', `Rename ${variable.name}`);
      const initialValue = make('input'); initialValue.type = 'checkbox'; initialValue.checked = variable.initial;
      const visibility = make('select'); visibility.append(option('private', 'Private'), option('read', 'Read only'), option('readwrite', 'Read/write')); visibility.value = variable.access;
      row.append(field('Name', rename), field('Initial', initialValue), field('Access', visibility), button(`Update ${variable.name}`, () => mutate(next => {
        const item = next.variables.find(entry => entry.id === variable.id);
        item.name = rename.value.trim(); item.initial = initialValue.checked; item.access = visibility.value;
      })));
      row.append(button(`Remove ${variable.name}`, () => mutate(next => {
        const refs = next.blocks.filter(block => block.variable === variable.id).length + next.widgets.filter(widget => widget.variable === variable.id).length;
        if (refs) throw Error(`${variable.name} is used by ${refs} block(s) or component(s); remove those references first.`);
        next.variables = next.variables.filter(item => item.id !== variable.id);
      })));
      variableList.append(row);
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '1100'); svg.setAttribute('height', '700'); svg.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    for (const edge of current.connections) {
      const from = current.blocks.find(item => item.id === edge.from), to = current.blocks.find(item => item.id === edge.to);
      if (from && to) {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        for (const [key, value] of Object.entries({ x1:from.x+190, y1:from.y+(edge.fromPort === 'exec' ? 75 : 105), x2:to.x, y2:to.y+(edge.toPort === 'exec' ? 75 : 105) })) line.setAttribute(key, String(value));
        line.setAttribute('stroke', edge.fromPort === 'exec' ? '#d97706' : '#2563eb'); line.setAttribute('stroke-width', '3'); svg.append(line);
      }
      connections.append(button(`Disconnect ${edge.fromPort} → ${edge.toPort}`, () => mutate(next => { next.connections = next.connections.filter(item => !(item.from === edge.from && item.fromPort === edge.fromPort && item.to === edge.to && item.toPort === edge.toPort)); })));
    }
    canvas.append(svg);
    for (const block of current.blocks) {
      const node = make('div'); node.dataset.blockId = block.id;
      node.style.cssText = `position:absolute;left:${block.x}px;top:${block.y}px;width:190px;background:white;border:2px solid #64748b;border-radius:6px;padding:6px;box-sizing:border-box`;
      const header = make('strong', BLOCKS[block.type].label); header.style.cssText = 'display:block;cursor:move;touch-action:none';
      let drag = null;
      header.addEventListener('pointerdown', event => { drag = { x:event.clientX, y:event.clientY, left:block.x, top:block.y }; header.setPointerCapture(event.pointerId); });
      header.addEventListener('pointermove', event => { if (!drag) return; node.style.left = `${drag.left + (event.clientX-drag.x)/Number(zoom.value)}px`; node.style.top = `${drag.top + (event.clientY-drag.y)/Number(zoom.value)}px`; });
      header.addEventListener('pointerup', event => { if (!drag) return; const x = Math.round(drag.left + (event.clientX-drag.x)/Number(zoom.value)), y = Math.round(drag.top + (event.clientY-drag.y)/Number(zoom.value)); drag = null; if (x !== block.x || y !== block.y) mutate(next => { const item = next.blocks.find(b => b.id === block.id); item.x = x; item.y = y; }); });
      node.append(header);
      const selector = make('select');
      const isVariable = ['variableChanged','toggleBoolean','readVariable','setVariable'].includes(block.type);
      const isButton = block.type === 'buttonClicked';
      selector.setAttribute('aria-label', isVariable ? (block.type === 'variableChanged' ? 'Event variable' : `${BLOCKS[block.type].label} variable`) : isButton ? 'Event button' : 'Output pin');
      selector.append(option('', isVariable ? 'Select variable' : isButton ? 'Select button' : 'Select output'));
      if (isVariable) for (const variable of current.variables) selector.append(option(variable.id, variable.name));
      else if (isButton) for (const widget of current.widgets.filter(item => item.type === 'button')) selector.append(option(widget.id, widget.label));
      else for (const pin of current.pins.filter(item => item.direction === 'output')) selector.append(option(pin.name, pin.name));
      selector.value = (isVariable ? block.variable : block.pin) || '';
      selector.addEventListener('change', () => mutate(next => { const item = next.blocks.find(b => b.id === block.id); if (isVariable) item.variable = selector.value || null; else item.pin = selector.value || null; }));
      node.append(selector);
      for (const port of Object.keys(BLOCKS[block.type].outputs)) {
        const out = button(`${port === 'exec' ? 'Execution' : 'Boolean'} out`, () => { pending = { from:block.id, fromPort:port }; refresh(); status.textContent = `Choose a compatible ${port} input.`; });
        let dragStart = null;
        out.addEventListener('pointerdown', event => {
          if (event.button !== 0) return;
          dragStart = { x:event.clientX, y:event.clientY };
          pending = { from:block.id, fromPort:port };
          out.setPointerCapture(event.pointerId);
          for (const target of canvas.querySelectorAll('button[data-direction="in"]')) {
            const edge = { ...pending, to:target.closest('[data-block-id]').dataset.blockId, toPort:target.dataset.port };
            const compatible = !connectionProblem(current, edge);
            target.disabled = !compatible; target.style.outline = compatible ? '2px solid #16a34a' : '';
          }
          status.textContent = `Drag to a highlighted ${port} input, or select it.`;
        });
        out.addEventListener('pointerup', event => {
          if (!dragStart) return;
          const distance = Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y); dragStart = null;
          if (distance < 5) return;
          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('button[data-direction="in"]');
          const edge = target && canvas.contains(target) ? { ...pending, to:target.closest('[data-block-id]').dataset.blockId, toPort:target.dataset.port } : null;
          const problem = edge ? connectionProblem(current, edge) : 'Drop on a compatible input port.';
          pending = null;
          if (problem) { refresh(); status.textContent = problem; return; }
          mutate(next => { const issue = connectionProblem(next, edge); if (issue) throw Error(issue); next.connections.push(edge); });
        });
        out.addEventListener('pointercancel', () => { dragStart = null; pending = null; refresh(); });
        out.dataset.port = port; out.dataset.direction = 'out'; node.append(out);
      }
      for (const port of Object.keys(BLOCKS[block.type].inputs)) {
        const edge = { ...pending, to:block.id, toPort:port };
        const input = button(`${port === 'exec' ? 'Execution' : 'Boolean'} in`, () => {
          const problem = connectionProblem(current, edge);
          if (problem) { status.textContent = problem; return; }
          pending = null; mutate(next => { const issue = connectionProblem(next, edge); if (issue) throw Error(issue); next.connections.push(edge); });
        });
        input.dataset.port = port; input.dataset.direction = 'in'; input.disabled = !pending || Boolean(connectionProblem(current, edge)); node.append(input);
      }
      node.append(button('Delete block', () => mutate(next => { next.blocks = next.blocks.filter(item => item.id !== block.id); next.connections = next.connections.filter(edge => edge.from !== block.id && edge.to !== block.id); })));
      canvas.append(node);
    }
    const issues = [...logicDiagnostics(current), ...additionalDiagnostics(current)];
    status.textContent = issues.length ? issues.join(' ') : 'Logic is ready to simulate.';
  }
  renderSimulation(); refresh();
  return { refresh, stopForEdit, start, pause() { if (!runtime) return false; runtime.pause(); return true; },
    stop() { if (!runtime) return false; runtime.stop(); return true; }, reset() { if (!runtime) return false; runtime.reset(); return true; },
    verify() { const current = model(), issues = [...logicDiagnostics(current), ...additionalDiagnostics(current)]; status.textContent = issues.length ? issues.join(' ') : 'Logic is ready to simulate.'; return !issues.length; },
    destroy() { disposed = true; runtime?.dispose(); runtime = null; } };
}
