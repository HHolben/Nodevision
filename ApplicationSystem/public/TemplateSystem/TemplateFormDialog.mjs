// Nodevision/ApplicationSystem/public/TemplateSystem/TemplateFormDialog.mjs
// Declarative renderer for .template.html form fields.

import { ensureTemplateSystemStyles } from "./TemplatePicker.mjs";
import { loadTemplateEnhancer } from './TemplateFormEnhancers.mjs';
import { createFieldControl } from './TemplateFormFields.mjs';

export function showTemplateFormDialog(template, options = {}) {
  ensureTemplateSystemStyles();
  const fields = template?.form?.fields || [];

  return new Promise((resolve) => {
    const values = {};

    const overlay = document.createElement("div");
    overlay.className = "nodevision-template-overlay";

    const dialog = document.createElement("div");
    dialog.className = "nodevision-template-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const title = document.createElement("h2");
    title.className = "nodevision-template-title";
    title.textContent = options.title || template.displayName || "Template";

    const description = document.createElement("p");
    description.className = "nodevision-template-description";
    description.textContent = options.description || "Fill in the template fields.";

    const form = document.createElement("form");
    form.className = "nodevision-template-form";

    let filenameInput = null;
    if (options.includeFilename) {
      const filenameField = document.createElement("div");
      filenameField.className = "nodevision-template-field";
      const label = document.createElement("label");
      label.htmlFor = "nv-template-destination-filename";
      label.textContent = "Destination filename";
      filenameInput = document.createElement("input");
      filenameInput.id = "nv-template-destination-filename";
      filenameInput.required = true;
      filenameInput.value = options.defaultFilename || "";
      filenameField.append(label, filenameInput);
      form.appendChild(filenameField);
    }

    for (const field of fields) {
      form.appendChild(createFieldControl(field, values));
    }

    let templateEnhancer = null, enhancerError = null, enhancerPending = true;

    const error = document.createElement("div");
    error.className = "nodevision-template-error";
    form.appendChild(error);

    const actions = document.createElement("div");
    actions.className = "nodevision-template-actions";
    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";
    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.className = "primary";
    submitButton.textContent = options.confirmText || "Render";
    actions.append(cancelButton, submitButton);
    form.appendChild(actions);

    dialog.append(title, description, form);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    loadTemplateEnhancer(template)
      .then((enhanceTemplateForm) => {
        enhancerPending = false;
        if (!enhanceTemplateForm) return;
        templateEnhancer = enhanceTemplateForm({
          template,
          options,
          form,
          values,
          fields,
          dialog,
          setError,
        }) || null;
      })
      .catch((err) => {
        console.error("[templates] Failed to load template form module:", err);
        enhancerPending = false;
        enhancerError = err;
        setError(err?.message || String(err));
      });

    const cleanup = () => {
      document.removeEventListener("keydown", handleKeydown, true);
      overlay.remove();
    };
    const finish = (result) => {
      cleanup();
      resolve(result || null);
    };
    const setError = (message) => {
      error.textContent = message || "";
    };

    function handleKeydown(event) {
      if (event.key === "Escape") finish(null);
    }

    cancelButton.addEventListener("click", () => finish(null));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", handleKeydown, true);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (enhancerPending) { setError('Checking template compatibility.'); return; }
      if (enhancerError) { setError(enhancerError.message); return; }
      setError("");
      if (!form.reportValidity()) return;

      if (templateEnhancer?.beforeSubmit) {
        const ok = await templateEnhancer.beforeSubmit({ values, form, setError });
        if (ok === false) return;
      }

      const filename = filenameInput?.value?.trim() || "";
      if (options.includeFilename && !filename) {
        setError("Destination filename is required.");
        filenameInput?.focus();
        return;
      }

      finish({ values, filename });
    });

    requestAnimationFrame(() => (filenameInput || form.querySelector("input, textarea, select, button"))?.focus());
  });
}

