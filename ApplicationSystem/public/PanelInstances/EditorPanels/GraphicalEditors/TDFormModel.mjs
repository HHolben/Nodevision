// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/TDFormModel.mjs
// Collect and validate Thing Description data from one editor form.
import { cloneThingDescription, validateThingDescription } from "/ThingDescription/ThingDescriptionModel.mjs";

export function collectTd(formPane, sidePane, baseTd) {
  const next = cloneThingDescription(baseTd || {});
  next.title = value(formPane, '[data-meta="title"]');
  next.id = value(formPane, '[data-meta="id"]');
  next.description = value(formPane, '[data-meta="description"]');
  next["@context"] = parseJsonField(formPane, '[data-meta="context"]', "@context");
  next.version = parseJsonField(formPane, '[data-meta="version"]', "version");
  next.nodevision = next.nodevision && typeof next.nodevision === "object" ? next.nodevision : {};
  next.nodevision.physicalIO = collectIo(formPane);
  next.properties = collectProperties(formPane, baseTd.properties || {});
  next.actions = collectAffordances(formPane, "actions", "action", baseTd.actions || {});
  next.events = collectAffordances(formPane, "events", "event", baseTd.events || {});
  next.nodevision.logging = next.nodevision.logging && typeof next.nodevision.logging === "object" ? next.nodevision.logging : {};
  next.nodevision.logging.csvLoggers = collectLoggers(formPane);
  next.nodevision.graph = collectGraph(sidePane, next.nodevision.graph || {});
  validateThingDescription(next);
  return next;
}

function collectIo(root) {
  return rows(root, "io").map((row) => ({
    name: rowValue(row, "name"),
    kind: rowValue(row, "kind"),
    pin: rowValue(row, "pin"),
    unit: rowValue(row, "unit"),
    description: rowValue(row, "description"),
  })).filter((item) => item.name);
}

function collectProperties(root, original) {
  const props = {};
  for (const row of rows(root, "properties")) {
    const name = rowValue(row, "name");
    if (!name) continue;
    const base = cloneThingDescription(original[row.dataset.originalName] || {});
    base.type = rowValue(row, "type") || "string";
    base.observable = row.querySelector('[data-field="observable"]')?.checked || false;
    base.unit = rowValue(row, "unit");
    base.description = rowValue(row, "description");
    base.forms = updateMqttForm(base.forms, rowValue(row, "href"), "observeproperty");
    props[name] = base;
  }
  return props;
}

function collectAffordances(root, tableName, kind, original) {
  const items = {};
  for (const row of rows(root, tableName)) {
    const name = rowValue(row, "name");
    if (!name) continue;
    const base = cloneThingDescription(original[row.dataset.originalName] || {});
    base.description = rowValue(row, "description");
    const schema = parseJsonText(rowValue(row, "schema"), `${kind} ${name} schema`);
    if (kind === "action") base.input = schema;
    else base.data = schema;
    base.forms = updateMqttForm(base.forms, rowValue(row, "href"), kind === "action" ? "invokeaction" : "subscribeevent");
    items[name] = base;
  }
  return items;
}

function collectLoggers(root) {
  return rows(root, "loggers").map((row) => ({
    id: `td-${safeId(rowValue(row, "property") || "logger")}`,
    name: `${rowValue(row, "property") || "Thing"} CSV Logger`,
    enabled: row.querySelector('[data-field="enabled"]')?.checked !== false,
    property: rowValue(row, "property"),
    csvRelativePath: rowValue(row, "csvRelativePath"),
    columns: rowValue(row, "columns").split(",").map((item) => item.trim()).filter(Boolean),
    mappings: parseJsonText(rowValue(row, "mappings"), "logger mappings"),
    timezone: "local",
    writeHeader: true,
    minIntervalMs: 0,
  })).filter((logger) => logger.property && logger.csvRelativePath && logger.columns.length);
}

function collectGraph(root, original) {
  return {
    ...original,
    createDeviceNode: root.querySelector('[data-graph="createDeviceNode"]')?.checked !== false,
    createTopicNodes: root.querySelector('[data-graph="createTopicNodes"]')?.checked !== false,
    createPhysicalIONodes: root.querySelector('[data-graph="createPhysicalIONodes"]')?.checked !== false,
    edges: parseJsonField(root, '[data-graph="edges"]', "graph edges"),
  };
}

function updateMqttForm(forms = [], href, op) {
  const next = Array.isArray(forms) ? cloneThingDescription(forms) : [];
  const idx = next.findIndex((form) => String(form?.href || "").startsWith("mqtt"));
  if (!href) return idx >= 0 ? next.filter((_, i) => i !== idx) : next;
  const form = { ...(idx >= 0 ? next[idx] : {}), href, op, contentType: "application/json" };
  if (idx >= 0) next[idx] = form;
  else next.push(form);
  return next;
}

function rows(root, tableName) {
  return Array.from(root.querySelectorAll(`[data-table="${tableName}"] tbody tr`));
}

function rowValue(row, field) {
  const el = row.querySelector(`[data-field="${field}"]`);
  return String(el?.value || "").trim();
}

function value(root, selector) {
  return String(root.querySelector(selector)?.value || "").trim();
}

function parseJsonField(root, selector, label) {
  return parseJsonText(root.querySelector(selector)?.value || "", label);
}

function parseJsonText(text, label) {
  try { return JSON.parse(text || "{}"); } catch (err) { throw new Error(`Invalid ${label} JSON: ${err.message}`); }
}

function safeId(value = "item") {
  return String(value || "item").trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

