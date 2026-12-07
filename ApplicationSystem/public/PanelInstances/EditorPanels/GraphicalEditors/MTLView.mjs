// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MTLView.mjs
// Render material lists and forms for one editor instance.
import { colorToHex, escapeHTML, formatNumber, getColor, getNumber, getTextValue, hexToColor, materialOpacity, materialPreviewColor, materialUnknownEntries, setColor, setMaterialName, setNumber, setTextValue } from "/PanelInstances/ViewPanels/FileViewers/MTL/mtlFormat.mjs";
import { createMTLFields } from "./MTLFields.mjs";
export function createMTLView({ state, listEl, detailEl, applyRaw, syncRawFromDocument, markDirty, isActive }) {
  const { colorField, numberField, illumField, textField } = createMTLFields({ syncRawFromDocument, renderMaterialList, markDirty, isActive });
  function renderMaterialList() {
    listEl.innerHTML = "";
    const materials = state.document.materials;
    if (!materials.length) {
      const empty = document.createElement("div");
      empty.className = "nv-mtl-empty";
      empty.textContent = "No materials";
      listEl.appendChild(empty);
      return;
    }

    materials.forEach((material, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `nv-mtl-material-button${index === state.selectedIndex ? " is-active" : ""}`;
      button.title = material.name || "Unnamed material";
      const color = materialPreviewColor(material);
      button.innerHTML = `
        <span class="nv-mtl-list-swatch"></span>
        <span class="nv-mtl-list-name"></span>
      `;
      button.querySelector(".nv-mtl-list-swatch").style.background = colorToHex(color);
      button.querySelector(".nv-mtl-list-name").textContent = material.name || "Unnamed material";
      button.addEventListener("click", () => {
        if (!isActive()) return;
        if (state.rawDirty) applyRaw();
        state.selectedIndex = index;
        renderMaterialList();
        renderMaterialEditor();
      });
      listEl.appendChild(button);
    });
  }

  function selectedMaterial() {
    return state.document.materials[state.selectedIndex] || null;
  }

  function renderMaterialEditor() {
    detailEl.innerHTML = "";
    const material = selectedMaterial();
    if (!material) {
      const empty = document.createElement("div");
      empty.className = "nv-mtl-empty";
      empty.textContent = "No material selected";
      detailEl.appendChild(empty);
      return;
    }

    const form = document.createElement("form");
    form.className = "nv-mtl-form";
    form.addEventListener("submit", (event) => event.preventDefault());

    const nameRow = document.createElement("label");
    nameRow.className = "nv-mtl-field nv-mtl-field-full";
    nameRow.innerHTML = `<span>Name</span><input type="text" data-name value="${escapeHTML(material.name || "")}">`;
    nameRow.querySelector("input").addEventListener("input", (event) => {
      if (!isActive()) return;
      setMaterialName(material, event.target.value);
      syncRawFromDocument();
      renderMaterialList();
      markDirty();
    });
    form.appendChild(nameRow);

    form.append(
      colorField(material, "Ka", "Ambient"),
      colorField(material, "Kd", "Diffuse"),
      colorField(material, "Ks", "Specular"),
      colorField(material, "Ke", "Emission"),
      numberField(material, "Ns", "Shininess", { min: 0, max: 1000, step: 1, fallback: 10 }),
      numberField(material, "Ni", "Optical density", { min: 0, max: 10, step: 0.01, fallback: 1 }),
      numberField(material, "d", "Opacity", { min: 0, max: 1, step: 0.01, fallback: materialOpacity(material) }),
      illumField(material),
      textField(material, "map_Kd", "Diffuse map"),
      textField(material, "map_Ks", "Specular map"),
      textField(material, "map_Bump", "Bump map"),
      textField(material, "norm", "Normal map"),
    );

    const custom = materialUnknownEntries(material);
    const customBox = document.createElement("div");
    customBox.className = "nv-mtl-custom-lines";
    const customTitle = document.createElement("div");
    customTitle.className = "nv-mtl-pane-title";
    customTitle.textContent = "Custom directives";
    const customPre = document.createElement("pre");
    customPre.textContent = custom.map((entry) => entry.raw).join("\n") || "None";
    customBox.append(customTitle, customPre);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "nv-mtl-delete";
    deleteButton.textContent = "Delete Material";
    deleteButton.addEventListener("click", () => {
      if (!isActive()) return;
      state.document.materials.splice(state.selectedIndex, 1);
      state.selectedIndex = Math.min(state.selectedIndex, Math.max(0, state.document.materials.length - 1));
      syncRawFromDocument();
      renderMaterialList();
      renderMaterialEditor();
      markDirty();
    });

    detailEl.append(form, customBox, deleteButton);
  }


  return { renderMaterialList, renderMaterialEditor };
}
