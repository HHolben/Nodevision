// Nodevision/ApplicationSystem/public/panels/workspaceAdjacentTestDom.mjs
// This module supplies a synthetic workspace DOM for adjacent-cell behavior tests.
// Supply only the DOM operations used by the workspace placement tests.
class FakeClassList {
  constructor(owner) { this.owner = owner; this.values = new Set(); }
  add(...items) { items.filter(Boolean).forEach((item) => this.values.add(item)); this.owner._className = [...this.values].join(" "); }
  remove(...items) { items.forEach((item) => this.values.delete(item)); this.owner._className = [...this.values].join(" "); }
  contains(item) { return this.values.has(item); }
  setFromString(value = "") { this.values = new Set(String(value).split(/\s+/).filter(Boolean)); this.owner._className = [...this.values].join(" "); }
}

export class FakeElement {
  constructor(tagName = "div") {
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.isConnected = false;
    this.hidden = false;
    this.textContent = "";
    this.classList = new FakeClassList(this);
    this._className = "";
  }
  get className() { return this._className; }
  set className(value) { this.classList.setFromString(value); }
  get parentNode() { return this.parentElement; }
  get nextSibling() {
    if (!this.parentElement) return null;
    const index = this.parentElement.children.indexOf(this);
    return index >= 0 ? this.parentElement.children[index + 1] || null : null;
  }
  appendChild(child) {
    child.remove?.();
    child.parentElement = this;
    child.isConnected = this.isConnected;
    this.children.push(child);
    child.children?.forEach?.(connectTree);
    return child;
  }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  insertBefore(child, before = null) {
    child.remove?.();
    child.parentElement = this;
    child.isConnected = this.isConnected;
    const index = before ? this.children.indexOf(before) : -1;
    if (index >= 0) this.children.splice(index, 0, child);
    else this.children.push(child);
    child.children?.forEach?.(connectTree);
    return child;
  }
  replaceChild(next, previous) {
    const index = this.children.indexOf(previous);
    if (index < 0) throw new Error("child not found");
    previous.parentElement = null;
    previous.isConnected = false;
    next.remove?.();
    next.parentElement = this;
    next.isConnected = this.isConnected;
    this.children[index] = next;
    next.children?.forEach?.(connectTree);
    return previous;
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    if (index >= 0) siblings.splice(index, 1);
    this.parentElement = null;
    this.isConnected = false;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() { return true; }
  contains(node) {
    if (node === this) return true;
    return this.children.some((child) => child.contains?.(node));
  }
  querySelectorAll(selector) {
    const out = [];
    const visit = (node) => {
      if (selector === ".panel-cell" && node.classList?.contains("panel-cell")) out.push(node);
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return out;
  }
}

// Attach synthetic descendants to the document before testing placement.
export function connectTree(node) {
  node.isConnected = true;
  node.children?.forEach?.(connectTree);
}

export function makeDocument() {
  const body = new FakeElement("body");
  body.isConnected = true;
  return {
    body,
    head: new FakeElement("head"),
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}

