// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/TDFormView.mjs
// Render Thing Description forms and their escaped row controls.
import { extractMqttForms } from "/ThingDescription/ThingDescriptionModel.mjs";

export function renderForm({ formPane, sidePane, td }) {
  const nodevision = td.nodevision || {};
  const loggingEntries = Array.isArray(nodevision.logging?.csvLoggers) ? nodevision.logging.csvLoggers : [];
  const graphEdges = Array.isArray(nodevision.graph?.edges) ? nodevision.graph.edges : [];
  formPane.innerHTML = `
    ${panel("Thing Metadata", metadataHtml(td))}
    ${panel("Physical I/O", `${button("add-io", "Add I/O")} ${table("io", ["Name", "Kind", "Pin", "Unit", "Description", ""], (nodevision.physicalIO || []).map(ioRow).join(""))}`)}
    ${panel("Properties", `${button("add-property", "Add Property")} ${table("properties", ["Name", "Type", "Observable", "Unit", "MQTT form href", "Description", ""], Object.entries(td.properties || {}).map(([name, item]) => affordanceRow("property", name, item)).join(""))}`)}
    ${panel("Actions", `${button("add-action", "Add Action")} ${table("actions", ["Name", "Input schema JSON", "MQTT form href", "Description", ""], Object.entries(td.actions || {}).map(([name, item]) => affordanceRow("action", name, item)).join(""))}`)}
    ${panel("Events", `${button("add-event", "Add Event")} ${table("events", ["Name", "Data schema JSON", "MQTT form href", "Description", ""], Object.entries(td.events || {}).map(([name, item]) => affordanceRow("event", name, item)).join(""))}`)}
    ${panel("Nodevision Logging", `${button("add-logger", "Add Logger")} ${table("loggers", ["Property", "CSV relative path", "Columns", "Mappings JSON", "Enabled", ""], loggingEntries.map(loggerRow).join(""))}`)}
  `;
  sidePane.innerHTML = `
    ${panel("MQTT Forms", renderMqttList(extractMqttForms(td)))}
    ${panel("Graph Integration", graphHtml(nodevision.graph || {}, graphEdges))}
    ${panel("JSON Tools", `<button data-action="validate" type="button">Validate JSON</button>`)}
  `;
}

function metadataHtml(td) {
  return `
    <div style="display:grid;grid-template-columns:130px minmax(0,1fr);gap:8px;align-items:center;">
      ${field("title", "Title", td.title || "")}
      ${field("id", "ID", td.id || "")}
      <label>Description</label><textarea data-meta="description" rows="3">${escapeHtml(td.description || "")}</textarea>
      <label>@context JSON</label><textarea data-meta="context" rows="3">${escapeHtml(JSON.stringify(td["@context"] || ["https://www.w3.org/2022/wot/td/v1.1"], null, 2))}</textarea>
      <label>version JSON</label><textarea data-meta="version" rows="3">${escapeHtml(JSON.stringify(td.version || {}, null, 2))}</textarea>
    </div>`;
}

function field(key, label, value) {
  return `<label>${escapeHtml(label)}</label><input data-meta="${escapeHtml(key)}" value="${escapeAttr(value)}">`;
}

export function ioRow(io = {}) {
  return `<tr>
    <td><input data-field="name" value="${escapeAttr(io.name || "")}"></td>
    <td><select data-field="kind">${options(["sensor", "actuator", "input", "output"], io.kind)}</select></td>
    <td><input data-field="pin" value="${escapeAttr(io.pin || "")}"></td>
    <td><input data-field="unit" value="${escapeAttr(io.unit || "")}"></td>
    <td><input data-field="description" value="${escapeAttr(io.description || "")}"></td>
    <td>${removeButton()}</td>
  </tr>`;
}

export function affordanceRow(kind, name, item = {}) {
  const formHref = (item.forms || []).find((form) => String(form?.href || "").startsWith("mqtt"))?.href || "";
  if (kind === "property") {
    return `<tr data-original-name="${escapeAttr(name)}">
      <td><input data-field="name" value="${escapeAttr(name)}"></td>
      <td><input data-field="type" value="${escapeAttr(item.type || "string")}"></td>
      <td><input data-field="observable" type="checkbox" ${item.observable ? "checked" : ""}></td>
      <td><input data-field="unit" value="${escapeAttr(item.unit || "")}"></td>
      <td><input data-field="href" value="${escapeAttr(formHref)}"></td>
      <td><input data-field="description" value="${escapeAttr(item.description || "")}"></td>
      <td>${removeButton()}</td>
    </tr>`;
  }
  const schema = kind === "action" ? item.input || { type: "object" } : item.data || { type: "object" };
  return `<tr data-original-name="${escapeAttr(name)}">
    <td><input data-field="name" value="${escapeAttr(name)}"></td>
    <td><textarea data-field="schema" rows="4">${escapeHtml(JSON.stringify(schema, null, 2))}</textarea></td>
    <td><input data-field="href" value="${escapeAttr(formHref)}"></td>
    <td><input data-field="description" value="${escapeAttr(item.description || "")}"></td>
    <td>${removeButton()}</td>
  </tr>`;
}

export function loggerRow(logger = {}) {
  return `<tr>
    <td><input data-field="property" value="${escapeAttr(logger.property || "")}"></td>
    <td><input data-field="csvRelativePath" value="${escapeAttr(logger.csvRelativePath || "")}"></td>
    <td><input data-field="columns" value="${escapeAttr((logger.columns || []).join(", "))}"></td>
    <td><textarea data-field="mappings" rows="4">${escapeHtml(JSON.stringify(logger.mappings || {}, null, 2))}</textarea></td>
    <td><input data-field="enabled" type="checkbox" ${logger.enabled !== false ? "checked" : ""}></td>
    <td>${removeButton()}</td>
  </tr>`;
}

function graphHtml(graph, edges) {
  return `
    <label><input data-graph="createDeviceNode" type="checkbox" ${graph.createDeviceNode !== false ? "checked" : ""}> Create device node</label>
    <label><input data-graph="createTopicNodes" type="checkbox" ${graph.createTopicNodes !== false ? "checked" : ""}> Create topic nodes</label>
    <label><input data-graph="createPhysicalIONodes" type="checkbox" ${graph.createPhysicalIONodes !== false ? "checked" : ""}> Create physical I/O nodes</label>
    <label style="display:block;margin-top:8px;">Edges JSON<textarea data-graph="edges" rows="12" style="width:100%;box-sizing:border-box;">${escapeHtml(JSON.stringify(edges, null, 2))}</textarea></label>
  `;
}

function renderMqttList(forms) {
  if (!forms.length) return `<div style="color:#6b7280;">No MQTT forms yet.</div>`;
  return forms.map((form) => `<div style="margin-bottom:8px;"><strong>${escapeHtml(form.kind)}:${escapeHtml(form.name)}</strong><br><code>${escapeHtml(form.topic)}</code></div>`).join("");
}

function table(name, headers, rowsHtml) {
  return `<table data-table="${name}" style="width:100%;border-collapse:collapse;margin-top:8px;"><thead><tr>${headers.map((h) => `<th style="text-align:left;border-bottom:1px solid #d8dde6;padding:4px;">${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
}

function panel(title, body) {
  return `<section style="border:1px solid #d8dde6;border-radius:8px;background:#fff;padding:10px;"><h3 style="font-size:14px;margin:0 0 8px;">${escapeHtml(title)}</h3>${body}</section>`;
}

function button(action, label) {
  return `<button data-action="${action}" type="button">${escapeHtml(label)}</button>`;
}

function removeButton() {
  return `<button data-action="remove-row" type="button" title="Remove">x</button>`;
}

export function addTableRow(tbody, html) {
  if (!tbody) return;
  tbody.insertAdjacentHTML("beforeend", html);
}

function options(values, selected) {
  return values.map((value) => `<option value="${escapeAttr(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(value)}</option>`).join("");
}

function escapeHtml(value = "") {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(value = "") {
  return escapeHtml(value).replace(/"/g, "&quot;");
}
