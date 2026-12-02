// Nodevision/ApplicationSystem/public/panels/PanelTabsDomFixtures.mjs
// This module provides lightweight DOM doubles for panel lifecycle tests.

class FakeClassList {
  constructor(owner) { this.owner = owner; this.values = new Set(); }
  add(...items) { items.filter(Boolean).forEach((item) => this.values.add(item)); this.owner._className = [...this.values].join(" "); }
  remove(...items) { items.forEach((item) => this.values.delete(item)); this.owner._className = [...this.values].join(" "); }
  contains(item) { return this.values.has(item); }
  toggle(item, force) {
    const next = force === undefined ? !this.values.has(item) : Boolean(force);
    if (next) this.add(item); else this.remove(item);
    return next;
  }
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
    this.classList = new FakeClassList(this);
    this._className = "";
    this.hidden = false;
    this.textContent = "";
    this.cleanup = null;
    this.eventLog = [];
  }
  get className() { return this._className; }
  set className(value) { this.classList.setFromString(value); }
  get parentNode() { return this.parentElement; }
  get isConnected() {
    let node = this;
    while (node) {
      if (node === globalThis.document) return true;
      node = node.parentElement;
    }
    return false;
  }
  get innerHTML() { return ""; }
  set innerHTML(value) { this.children = []; this.textContent = String(value || ""); }
  appendChild(child) {
    if (!child) return child;
    child.remove?.();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  insertBefore(child, before = null) {
    if (!child) return child;
    child.remove?.();
    child.parentElement = this;
    const index = before ? this.children.indexOf(before) : -1;
    if (index >= 0) this.children.splice(index, 0, child);
    else this.children.push(child);
    return child;
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    if (index >= 0) siblings.splice(index, 1);
    this.parentElement = null;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === "id") this.id = String(value); }
  getAttribute(name) { return this.attributes[name] || ""; }
  removeAttribute(name) { delete this.attributes[name]; if (name === "id") delete this.id; }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent(event) { this.eventLog.push(event); return true; }
  getClientRects() { return [{ width: 100, height: 20 }]; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20 }; }
  matches(selector) {
    if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    return false;
  }
  closest(selector) {
    let node = this;
    while (node) {
      if (selector === ".panel-cell" && node.classList?.contains("panel-cell")) return node;
      if (selector === ".nv-panel-tab-content" && node.classList?.contains("nv-panel-tab-content")) return node;
      if (selector === ".panel" && node.classList?.contains("panel")) return node;
      node = node.parentElement;
    }
    return null;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const selectors = selector.split(",").map((part) => part.trim()).filter(Boolean);
    const out = [];
    const visit = (node) => {
      for (const part of selectors) {
        if (part === ".nv-panel-tab" && node.classList?.contains("nv-panel-tab")) out.push(node);
        else if (part === ".panel-cell" && node.classList?.contains("panel-cell")) out.push(node);
        else if (part === ".panel" && node.classList?.contains("panel")) out.push(node);
        else if (part === ".nv-panel-tab-content[data-id]" && node.classList?.contains("nv-panel-tab-content") && node.dataset?.id) out.push(node);
        else if (part.startsWith("#") && node.id === part.slice(1)) out.push(node);
      }
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return [...new Set(out)];
  }
}

export class FakeDocument extends FakeElement {
  constructor() { super("document"); this.body = new FakeElement("body"); this.appendChild(this.body); }
  createElement(tagName) { return new FakeElement(tagName); }
  getElementById(id) { return this.querySelector(`#${id}`); }
  elementsFromPoint() { return []; }
}
