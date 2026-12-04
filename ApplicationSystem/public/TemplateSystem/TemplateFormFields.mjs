// Nodevision/ApplicationSystem/public/TemplateSystem/TemplateFormFields.mjs
// Construct declarative template form controls without executing template markup.

function defaultFieldValue(field) {
  if (field.type === "checkbox") return field.defaultValue === "true" ? "true" : "false";
  return field.defaultValue ?? "";
}

export function createFieldControl(field, values) {
  const wrapper = document.createElement("div");
  wrapper.className = "nodevision-template-field";

  const labelText = field.label || field.name;
  const id = `nv-template-field-${field.name}-${Math.random().toString(36).slice(2, 7)}`;

  if (field.type === "textarea") {
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    const textarea = document.createElement("textarea");
    textarea.id = id;
    textarea.name = field.name;
    textarea.placeholder = field.placeholder || "";
    textarea.value = defaultFieldValue(field);
    textarea.required = Boolean(field.required);
    textarea.addEventListener("input", () => {
      values[field.name] = textarea.value;
    });
    values[field.name] = textarea.value;
    wrapper.append(label, textarea);
    return wrapper;
  }

  if (field.type === "select") {
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    const select = document.createElement("select");
    select.id = id;
    select.name = field.name;
    select.required = Boolean(field.required);
    for (const optionInfo of field.options || []) {
      const option = document.createElement("option");
      option.value = optionInfo.value ?? "";
      option.textContent = optionInfo.label || optionInfo.value || "";
      option.selected = optionInfo.selected || option.value === field.defaultValue;
      select.appendChild(option);
    }
    values[field.name] = select.value || defaultFieldValue(field);
    select.addEventListener("change", () => {
      values[field.name] = select.value;
    });
    wrapper.append(label, select);
    return wrapper;
  }

  if (field.type === "radio") {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "nodevision-template-radio-group";
    const legend = document.createElement("legend");
    legend.textContent = labelText;
    fieldset.appendChild(legend);

    const options = field.options || [];
    values[field.name] = field.defaultValue || options[0]?.value || "";
    for (const optionInfo of options) {
      const choice = document.createElement("label");
      choice.className = "nodevision-template-choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = field.name;
      input.value = optionInfo.value ?? "";
      input.checked = input.value === values[field.name];
      input.required = Boolean(field.required);
      input.addEventListener("change", () => {
        if (input.checked) values[field.name] = input.value;
      });
      choice.append(input, document.createTextNode(optionInfo.label || optionInfo.value || ""));
      fieldset.appendChild(choice);
    }
    wrapper.appendChild(fieldset);
    return wrapper;
  }

  if (field.type === "checkbox") {
    const choice = document.createElement("label");
    choice.className = "nodevision-template-choice";
    const input = document.createElement("input");
    input.id = id;
    input.type = "checkbox";
    input.name = field.name;
    input.checked = field.defaultValue === "true";
    values[field.name] = input.checked ? "true" : "false";
    input.addEventListener("change", () => {
      values[field.name] = input.checked ? "true" : "false";
    });
    choice.append(input, document.createTextNode(labelText));
    wrapper.appendChild(choice);
    return wrapper;
  }

  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = labelText;
  const input = document.createElement("input");
  input.id = id;
  input.name = field.name;
  input.type = field.type || "text";
  if(field.step!==undefined)input.step=String(field.step);
  input.placeholder = field.placeholder || "";
  input.value = defaultFieldValue(field);
  input.required = Boolean(field.required);
  input.addEventListener("input", () => {
    values[field.name] = input.value;
  });
  values[field.name] = input.value;
  wrapper.append(label, input);
  return wrapper;
}

