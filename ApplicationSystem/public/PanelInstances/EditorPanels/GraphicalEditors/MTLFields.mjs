// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MTLFields.mjs
// Build editable material fields for one editor instance.
import { colorToHex, escapeHTML, formatNumber, getColor, getNumber, getTextValue, hexToColor, materialOpacity, materialPreviewColor, materialUnknownEntries, setColor, setMaterialName, setNumber, setTextValue } from "/PanelInstances/ViewPanels/FileViewers/MTL/mtlFormat.mjs";
export function createMTLFields({ syncRawFromDocument, renderMaterialList, markDirty, isActive }) {
  function colorField(material, key, label) {
    const value = getColor(material, key, key === "Kd" ? [0.8, 0.8, 0.8] : [0, 0, 0]);
    const field = document.createElement("div");
    field.className = "nv-mtl-field nv-mtl-color-field";
    field.innerHTML = `
      <span>${label}</span>
      <input type="color" value="${colorToHex(value)}" title="${label}">
      <input type="number" min="0" max="1" step="0.01" value="${formatNumber(value[0], 3)}" aria-label="${label} red">
      <input type="number" min="0" max="1" step="0.01" value="${formatNumber(value[1], 3)}" aria-label="${label} green">
      <input type="number" min="0" max="1" step="0.01" value="${formatNumber(value[2], 3)}" aria-label="${label} blue">
    `;
    const [colorInput, rInput, gInput, bInput] = field.querySelectorAll("input");
    const applyValues = (values) => {
      if (!isActive()) return;
      setColor(material, key, values);
      syncRawFromDocument();
      renderMaterialList();
      markDirty();
    };
    colorInput.addEventListener("input", () => {
      if (!isActive()) return;
      const rgb = hexToColor(colorInput.value);
      rInput.value = formatNumber(rgb[0], 3);
      gInput.value = formatNumber(rgb[1], 3);
      bInput.value = formatNumber(rgb[2], 3);
      applyValues(rgb);
    });
    [rInput, gInput, bInput].forEach((input) => {
      input.addEventListener("input", () => {
        if (!isActive()) return;
        const rgb = [rInput.value, gInput.value, bInput.value].map((item) => Number(item));
        colorInput.value = colorToHex(rgb);
        applyValues(rgb);
      });
    });
    return field;
  }

  function numberField(material, key, label, options = {}) {
    const value = getNumber(material, key, options.fallback ?? 0);
    const field = document.createElement("label");
    field.className = "nv-mtl-field";
    field.innerHTML = `
      <span>${label}</span>
      <input type="number" min="${options.min ?? ""}" max="${options.max ?? ""}" step="${options.step ?? 0.01}" value="${formatNumber(value, 3)}">
    `;
    field.querySelector("input").addEventListener("input", (event) => {
      if (!isActive()) return;
      setNumber(material, key, event.target.value, { precision: key === "illum" ? 0 : 3 });
      syncRawFromDocument();
      markDirty();
    });
    return field;
  }

  function illumField(material) {
    const value = String(Math.round(getNumber(material, "illum", 2)));
    const field = document.createElement("label");
    field.className = "nv-mtl-field";
    field.innerHTML = `
      <span>Illumination</span>
      <select>
        ${Array.from({ length: 11 }, (_, index) => `<option value="${index}"${String(index) === value ? " selected" : ""}>${index}</option>`).join("")}
      </select>
    `;
    field.querySelector("select").addEventListener("change", (event) => {
      if (!isActive()) return;
      setNumber(material, "illum", event.target.value, { precision: 0 });
      syncRawFromDocument();
      markDirty();
    });
    return field;
  }

  function textField(material, key, label) {
    const value = getTextValue(material, key, "");
    const field = document.createElement("label");
    field.className = "nv-mtl-field nv-mtl-field-full";
    field.innerHTML = `<span>${label}</span><input type="text" value="${escapeHTML(value)}">`;
    field.querySelector("input").addEventListener("input", (event) => {
      if (!isActive()) return;
      setTextValue(material, key, event.target.value, { removeEmpty: true });
      syncRawFromDocument();
      markDirty();
    });
    return field;
  }

  return { colorField, numberField, illumField, textField };
}
