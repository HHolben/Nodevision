// Nodevision/ApplicationSystem/public/callbackLoader.mjs
// This file defines browser-side callback Loader logic for the Nodevision UI. It renders interface components and handles user interactions.

import {assertSessionActionAvailable} from "./Sessions/SessionActionAvailability.mjs";
import { isPanelIdentifier } from './panels/PanelModulePolicy.mjs';
const guarded=callback=>(...args)=>{assertSessionActionAvailable("toolbar.command");return callback(...args);};

const formElementCallbackKinds = Object.freeze({
  insertFormButton: "button",
  insertFormTextField: "text",
  insertFormNumberField: "number",
  insertFormEmailField: "email",
  insertFormPasswordField: "password",
  insertFormSearchField: "search",
  insertFormTelephoneField: "tel",
  insertFormUrlField: "url",
  insertFormDateField: "date",
  insertFormTimeField: "time",
  insertFormDateTimeField: "datetime-local",
  insertFormCheckbox: "checkbox",
  insertFormRadioButton: "radio",
  insertFormRangeSlider: "range",
  insertFormColorPicker: "color",
  insertFormFileInput: "file",
  insertFormTextArea: "textarea",
  insertFormSelectDropdown: "select",
  insertFormLabel: "label",
  insertFormFieldset: "fieldset",
  insertFormForm: "form",
});

function createFormElementCallbacks() {
  return Object.fromEntries(Object.entries(formElementCallbackKinds).map(([key, kind]) => {
    return [key, async () => {
      const mode = window.NodevisionState?.currentMode;
      const owner = mode === 'IoTFirmwareEditing' ? window.NodevisionIoTContext : null;
      const mod = await import("/ToolbarCallbacks/insert/formElementInsertTools.mjs");
      if (window.NodevisionState?.currentMode !== mode || (owner && (window.NodevisionIoTContext !== owner || !owner.isActive?.()))) return false;
      return mod.insertFormElement(kind);
    }];
  }));
}

const inlineCallbacks = {
  file: {
    ExportSelectedModelAs2DPattern: async () => {
      const mod = await import("/ModelExport/STLExport.mjs");
      return mod.exportActiveModelAs2DPattern();
    },
  },
  draw: {
    svgModeRotate: () => {
      window.NodevisionState = window.NodevisionState || {};
      window.NodevisionState.svgDrawTool = "rotate";
      window.SVGEditorContext?.setMode?.("rotate");
    },
  },
  insert: {
    ...createFormElementCallbacks(),
    tableMergeCells: async () => {
      const mod = await import("/ToolbarCallbacks/insert/tableTools.mjs");
      if (!mod.mergeSelectedTableCells()) {
        alert("Select a rectangular range of table cells, or place the caret in a cell that can merge right or down.");
      }
    },
    tableMergeCellRight: async () => {
      const mod = await import("/ToolbarCallbacks/insert/tableTools.mjs");
      if (!mod.mergeActiveTableCell("right")) alert("This cell cannot merge with the cell to its right.");
    },
    tableMergeCellDown: async () => {
      const mod = await import("/ToolbarCallbacks/insert/tableTools.mjs");
      if (!mod.mergeActiveTableCell("down")) alert("This cell cannot merge with the cell below it.");
    },
    tableSplitCell: async () => {
      const mod = await import("/ToolbarCallbacks/insert/tableTools.mjs");
      if (!mod.splitCurrentTableCell()) alert("Select a table cell to split.");
    },
  },
};

export async function loadCallback(category, key) {
  if (!isPanelIdentifier(category) || !isPanelIdentifier(key)) {
    return () => alert('Invalid toolbar callback.');
  }
  const name = category.toLowerCase();
  const bucket = Object.hasOwn(inlineCallbacks, name) ? inlineCallbacks[name] : null;
  const inline = bucket && Object.hasOwn(bucket, key) ? bucket[key] : null;
  if (typeof inline === "function") return guarded(inline);

  try {
    const path = `/ToolbarCallbacks/${category}/${key}.mjs`;
    const module = await import(path);
    if (module.default && typeof module.default === "function") {
      return guarded(module.default);
    } else {
      console.warn(`Callback file ${path} did not export a default function.`);
      return () => alert(`Callback not implemented properly: ${key}`);
    }
  } catch (err) {
    console.error(`Failed to load callback ${category}/${key}:`, err);
    return () => alert(`Callback not implemented: ${category}/${key}`);
  }
}
