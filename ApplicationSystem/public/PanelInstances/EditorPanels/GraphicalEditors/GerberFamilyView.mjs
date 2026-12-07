// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/GerberFamilyView.mjs
// View helpers for the Gerber source editor and board diagnostics.

export function button(label, title, onClick) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.title = title;
  element.style.cssText = [
    "height:30px",
    "min-width:34px",
    "padding:0 10px",
    "border:1px solid rgba(58,64,67,0.22)",
    "border-radius:6px",
    "background:#ffffff",
    "color:#202124",
    "font:12px/1 ui-sans-serif, system-ui, sans-serif",
    "cursor:pointer",
  ].join(";");
  element.addEventListener("click", onClick);
  return element;
}

export function setStatus(node, text, tone = "neutral") {
  node.textContent = text;
  node.dataset.tone = tone;
  node.style.color = tone === "error" ? "#9c1c1c" : tone === "saved" ? "#1c6b3f" : "#4c5550";
}

export function renderDiagnostics(host, diagnostics) {
  host.innerHTML = "";
  const items = diagnostics || [];
  if (!items.length) {
    const empty = document.createElement("div");
    empty.textContent = "No diagnostics";
    empty.style.color = "#5f6b63";
    host.appendChild(empty);
    return;
  }

  items.slice(0, 12).forEach((item) => {
    const row = document.createElement("div");
    row.style.cssText = [
      "display:flex",
      "gap:6px",
      "align-items:flex-start",
      "padding:3px 0",
      "border-bottom:1px solid rgba(60,64,67,0.08)",
    ].join(";");
    const badge = document.createElement("span");
    badge.textContent = item.severity || "info";
    badge.style.cssText = [
      "flex:0 0 auto",
      "min-width:48px",
      "color:#1f6f8f",
      "font-weight:650",
    ].join(";");
    const text = document.createElement("span");
    text.textContent = `${item.line ? `line ${item.line}: ` : ""}${item.message}`;
    row.append(badge, text);
    host.appendChild(row);
  });

  if (items.length > 12) {
    const more = document.createElement("div");
    more.textContent = `+${items.length - 12} more`;
    more.style.cssText = "padding-top:4px;color:#5f6b63;";
    host.appendChild(more);
  }
}

export function shapeText(shape) {
  if (!shape) return "No selection";
  const line = shape.line ? `line ${shape.line}` : "source";
  if (shape.type === "segment") return `Trace ${line} (${shape.x1}, ${shape.y1}) -> (${shape.x2}, ${shape.y2})`;
  if (shape.type === "arc") return `Arc ${line} (${shape.x1}, ${shape.y1}) -> (${shape.x2}, ${shape.y2})`;
  if (shape.type === "flash") return `Flash ${line} (${shape.x}, ${shape.y})`;
  if (shape.type === "drill") return `Drill ${line} ${shape.tool || "tool"} (${shape.x}, ${shape.y})`;
  if (shape.type === "slot") return `Slot ${line} ${shape.tool || "tool"}`;
  if (shape.type === "region") return `Region ${line} ${shape.points?.length || 0} points`;
  return `${shape.type || "Shape"} ${line}`;
}

function statRows(model) {
  const stats = model?.stats || {};
  const bounds = model?.bounds || {};
  const rows = [
    ["Kind", model?.kind || ""],
    ["Units", model?.units || ""],
    ["Bounds", bounds.empty ? "empty" : `${bounds.width.toFixed(4)} x ${bounds.height.toFixed(4)}`],
    ["Traces", stats.segments || 0],
    ["Arcs", stats.arcs || 0],
    ["Flashes", stats.flashes || 0],
    ["Regions", stats.regions || 0],
    ["Drills", stats.drills || 0],
    ["Slots", stats.slots || 0],
  ];

  if (stats.apertures !== undefined) rows.push(["Apertures", stats.apertures]);
  if (stats.tools !== undefined) rows.push(["Tools", stats.tools]);
  return rows;
}

export function renderStats(host, model) {
  host.innerHTML = "";
  const table = document.createElement("table");
  table.style.cssText = "border-collapse:collapse;width:100%;font:12px/1.35 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;";

  statRows(model).forEach(([label, value]) => {
    const row = document.createElement("tr");
    const key = document.createElement("td");
    key.textContent = label;
    key.style.cssText = "padding:3px 8px 3px 0;color:#5f6b63;white-space:nowrap;";
    const val = document.createElement("td");
    val.textContent = String(value);
    val.style.cssText = "padding:3px 0;color:#202124;";
    row.append(key, val);
    table.appendChild(row);
  });

  host.appendChild(table);
}

export function dispatchSaved(filePath) {
  window.dispatchEvent(new CustomEvent("nodevision-file-saved", {
    detail: { filePath },
  }));
}

