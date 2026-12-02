// Nodevision/ApplicationSystem/public/ToolbarCallbacks/draw/PickColor.mjs
// Renders draw color controls directly in the sub-toolbar row.

export function PickColor() {
  const subToolbar = document.getElementById("sub-toolbar");
  if (!subToolbar) return;

  if (!window.NodevisionState) window.NodevisionState = {};
  const currentColor = window.NodevisionState.drawColor || "#000000";
  const currentTool = window.NodevisionState.drawTool || "brush";
  const currentAlpha = Number.isFinite(window.NodevisionState.drawAlpha)
    ? Math.max(0, Math.min(100, Number(window.NodevisionState.drawAlpha)))
    : 0;
  const currentBrushSize = Number.isFinite(window.NodevisionState.drawBrushSize)
    ? Math.max(1, Math.floor(Number(window.NodevisionState.drawBrushSize)))
    : 1;

  subToolbar.innerHTML = `
    <div
      data-draw-color-widget="true"
      class="nv-subtoolbar-widget"
    >
      <strong>Draw Color</strong>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
        <button id="draw-tool-brush" type="button" class="nv-compact ${currentTool === "brush" ? "nv-active" : ""}">Brush</button>
        <button id="draw-tool-eraser" type="button" class="nv-compact ${currentTool === "eraser" ? "nv-active" : ""}">Eraser</button>
        <button id="draw-tool-fill" type="button" class="nv-compact ${currentTool === "fill" ? "nv-active" : ""}">Fill Bucket</button>
        <button id="draw-tool-eyedropper" type="button" class="nv-compact ${currentTool === "eyedropper" ? "nv-active" : ""}">Eyedropper</button>
        <button id="draw-tool-line" type="button" class="nv-compact ${currentTool === "line" ? "nv-active" : ""}">Line</button>
        <button id="draw-tool-rectangle" type="button" class="nv-compact ${currentTool === "rectangle" ? "nv-active" : ""}">Rectangle</button>
        <button id="draw-tool-circle" type="button" class="nv-compact ${currentTool === "circle" ? "nv-active" : ""}">Circle</button>
        <button id="draw-tool-rectselect" type="button" class="nv-compact ${currentTool === "rectselect" ? "nv-active" : ""}">Rect Select</button>
        <button id="draw-tool-ellipseselect" type="button" class="nv-compact ${currentTool === "ellipseselect" ? "nv-active" : ""}">Ellipse Select</button>
        <button id="draw-tool-lassoselect" type="button" class="nv-compact ${currentTool === "lassoselect" ? "nv-active" : ""}">Lasso Select</button>
      </div>
      <input id="draw-color-input" type="color" value="${currentColor}" />
      <span id="draw-color-hex" class="nv-mono" style="min-width:70px;">${currentColor}</span>
      <span id="draw-color-preview" style="width:18px;height:18px;border:1px solid #333;border-radius:2px;background:${currentColor};"></span>
      <label for="draw-alpha-input">Transparency</label>
      <input id="draw-alpha-input" type="range" min="0" max="100" step="1" value="${currentAlpha}" />
      <span id="draw-alpha-value" class="nv-mono" style="min-width:42px;">${currentAlpha}%</span>
      <label for="draw-brush-size-input">Brush Width</label>
      <input id="draw-brush-size-input" type="range" min="1" max="64" step="1" value="${currentBrushSize}" />
      <span id="draw-brush-size-value" class="nv-mono" style="min-width:42px;">${currentBrushSize}px</span>
    </div>
  `;

  subToolbar.style.display = "flex";

  const colorInput = subToolbar.querySelector("#draw-color-input");
  const colorHex = subToolbar.querySelector("#draw-color-hex");
  const preview = subToolbar.querySelector("#draw-color-preview");
  const alphaInput = subToolbar.querySelector("#draw-alpha-input");
  const alphaValue = subToolbar.querySelector("#draw-alpha-value");
  const brushSizeInput = subToolbar.querySelector("#draw-brush-size-input");
  const brushSizeValue = subToolbar.querySelector("#draw-brush-size-value");
  const brushBtn = subToolbar.querySelector("#draw-tool-brush");
  const eraserBtn = subToolbar.querySelector("#draw-tool-eraser");
  const fillBtn = subToolbar.querySelector("#draw-tool-fill");
  const eyedropperBtn = subToolbar.querySelector("#draw-tool-eyedropper");
  const lineBtn = subToolbar.querySelector("#draw-tool-line");
  const rectangleBtn = subToolbar.querySelector("#draw-tool-rectangle");
  const circleBtn = subToolbar.querySelector("#draw-tool-circle");
  const rectSelectBtn = subToolbar.querySelector("#draw-tool-rectselect");
  const ellipseSelectBtn = subToolbar.querySelector("#draw-tool-ellipseselect");
  const lassoSelectBtn = subToolbar.querySelector("#draw-tool-lassoselect");
  if (!colorInput || !colorHex || !preview || !alphaInput || !alphaValue || !brushSizeInput || !brushSizeValue || !brushBtn || !eraserBtn || !fillBtn || !eyedropperBtn || !lineBtn || !rectangleBtn || !circleBtn || !rectSelectBtn) return;

  const updateColor = (color) => {
    window.NodevisionState.drawColor = color;
    if (window.rasterEditor) window.rasterEditor.brushColor = color;
    colorHex.textContent = color;
    preview.style.backgroundColor = color;
  };

  const setTool = (tool) => {
    const allowedTools = [
      "brush",
      "eraser",
      "fill",
      "eyedropper",
      "line",
      "rectangle",
      "circle",
      "rectselect",
      "ellipseselect",
      "lassoselect",
    ];
    const normalizedTool = allowedTools.includes(tool) ? tool : "brush";
    window.NodevisionState.drawTool = normalizedTool;
    brushBtn.classList.toggle("nv-active", normalizedTool === "brush");
    eraserBtn.classList.toggle("nv-active", normalizedTool === "eraser");
    fillBtn.classList.toggle("nv-active", normalizedTool === "fill");
    eyedropperBtn.classList.toggle("nv-active", normalizedTool === "eyedropper");
    lineBtn.classList.toggle("nv-active", normalizedTool === "line");
    rectangleBtn.classList.toggle("nv-active", normalizedTool === "rectangle");
    circleBtn.classList.toggle("nv-active", normalizedTool === "circle");
    if (rectSelectBtn) {
      rectSelectBtn.classList.toggle("nv-active", normalizedTool === "rectselect");
    }
    ellipseSelectBtn?.classList.toggle("nv-active", normalizedTool === "ellipseselect");
    lassoSelectBtn?.classList.toggle("nv-active", normalizedTool === "lassoselect");
    if (window.rasterCanvas) {
      window.rasterCanvas.style.cursor =
        normalizedTool === "fill"
          ? "cell"
          : normalizedTool === "eyedropper"
          ? "copy"
          : "crosshair";
    }
    const event = new CustomEvent("nv-draw-tool-changed", { detail: { tool: normalizedTool } });
    window.dispatchEvent(event);
  };

  const updateAlpha = (alpha) => {
    const numericAlpha = Math.max(0, Math.min(100, Number(alpha) || 0));
    window.NodevisionState.drawAlpha = numericAlpha;
    alphaValue.textContent = `${numericAlpha}%`;
  };

  const updateBrushSize = (size) => {
    const numericSize = Math.max(1, Math.floor(Number(size) || 1));
    window.NodevisionState.drawBrushSize = numericSize;
    brushSizeValue.textContent = `${numericSize}px`;
  };

  updateColor(colorInput.value);
  setTool(currentTool);
  updateAlpha(alphaInput.value);
  updateBrushSize(brushSizeInput.value);

  colorInput.addEventListener("input", (e) => updateColor(e.target.value));
  alphaInput.addEventListener("input", (e) => updateAlpha(e.target.value));
  brushSizeInput.addEventListener("input", (e) => updateBrushSize(e.target.value));
  brushBtn.addEventListener("click", () => setTool("brush"));
  eraserBtn.addEventListener("click", () => setTool("eraser"));
  fillBtn.addEventListener("click", () => setTool("fill"));
  eyedropperBtn.addEventListener("click", () => setTool("eyedropper"));
  lineBtn.addEventListener("click", () => setTool("line"));
  rectangleBtn.addEventListener("click", () => setTool("rectangle"));
  circleBtn.addEventListener("click", () => setTool("circle"));
  if (rectSelectBtn) {
    rectSelectBtn.addEventListener("click", () => setTool("rectselect"));
  }
  ellipseSelectBtn?.addEventListener("click", () => setTool("ellipseselect"));
  lassoSelectBtn?.addEventListener("click", () => setTool("lassoselect"));
}

export default PickColor;
