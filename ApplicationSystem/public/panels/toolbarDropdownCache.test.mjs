// Nodevision/ApplicationSystem/public/panels/toolbarDropdownCache.test.mjs
// This module verifies per-heading invalidation and current-context menu rebuilding without reconstructing unrelated menus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createToolbarDropdownCache } from './toolbarDropdownCache.mjs';
import { createToolbarDropdowns } from './toolbarDropdowns.mjs';

test('only requested stale headings rebuild and unavailable menus do not remain stale', () => {
  const cache = {}, builds = [], removed = [], data = { a:[{heading:'File'},{heading:'Edit'},{heading:'File'}] };
  let context = 'wav';
  const manager = createToolbarDropdownCache({toolbarDataCache:data,prebuiltDropdowns:cache,clearTimer:()=>{},build(item) {
    builds.push(item.heading); if(context==='none' && item.heading==='File')return null;
    return {context,style:{display:'block'},remove(){removed.push(item.heading)}};
  }});
  manager.rebuild(); assert.equal(cache.File.context,'wav'); assert.equal(cache.Edit.context,'wav');
  builds.length=0; context='midi'; manager.invalidate(); assert.equal(cache.File.style.display,'none'); assert.equal(manager.isDirty('File'),true); manager.rebuild('File');
  assert.deepEqual(builds,['File']); assert.equal(cache.File.context,'midi'); assert.equal(cache.Edit.context,'wav');
  assert.equal(manager.isDirty('File'),false); assert.equal(manager.isDirty('Edit'),true);
  context='none'; manager.invalidate(); manager.rebuild('File'); assert.equal(cache.File,undefined); assert.equal(manager.isDirty('File'),false);
  assert.ok(removed.includes('File')); assert.equal(cache.Edit.context,'wav');
});

test('opening a dirty menu uses the refreshed context and removes absent menus', () => {
  globalThis.window={innerWidth:1000}; globalThis.document={documentElement:{clientWidth:1000},addEventListener(){}};
  const menus={}, builds=[], item={dataset:{heading:'File'}, appendChild(node){node.parentElement=this;}, querySelector(){return {setAttribute(){}}}, getBoundingClientRect(){return {left:10,bottom:20,width:10}}};
  let dirty=true, available=true;
  const api=createToolbarDropdowns({prebuiltDropdowns:menus,isDirty:()=>dirty,rebuildPrebuiltDropdowns(heading){builds.push(heading);dirty=false;menus[heading]=available?{style:{},addEventListener(){},getBoundingClientRect(){return {width:100}},remove(){this.removed=true}}:null;}});
  api.showToolbarDropdown(null,item); assert.deepEqual(builds,['File']); assert.equal(menus.File.style.display,'block');
  const old=menus.File;dirty=true;available=false;api.showToolbarDropdown(old,item);assert.equal(old.removed,true);assert.equal(menus.File,null);
  delete globalThis.window; delete globalThis.document;
});

test('closing a visible menu invalidates only its heading for the next open', () => {
  const menus = {}, data = { main: [{ heading: 'File' }, { heading: 'Edit' }] };
  const cache = createToolbarDropdownCache({ toolbarDataCache: data, prebuiltDropdowns: menus,
    build: item => ({ style: { display: 'block' }, parentElement: { dataset: { heading: item.heading }, querySelector: () => null }, remove() {} }),
    clearTimer() {} });
  cache.rebuild();
  const api = createToolbarDropdowns({ prebuiltDropdowns: menus, isDirty: cache.isDirty,
    rebuildPrebuiltDropdowns: cache.rebuild, invalidateHeading: cache.invalidateHeading });
  api.closeToolbarDropdown(menus.File);
  assert.equal(cache.isDirty('File'), true);
  assert.equal(cache.isDirty('Edit'), false);
  cache.rebuild('File');
  menus.File.style.display = 'none';
  api.closeToolbarDropdown(menus.File);
  assert.equal(cache.isDirty('File'), false, 'closing an already hidden menu does not invalidate it');
});

test('nested menus open beside their parent and stay inside a small viewport', () => {
  globalThis.window = { innerWidth: 320, innerHeight: 240 };
  globalThis.document = { documentElement: {}, addEventListener() {} };
  const menus = {};
  const trigger = { setAttribute() {} };
  const anchor = { dataset: { heading: 'Insert Text' }, classList: { contains: () => true },
    getBoundingClientRect: () => ({ left: 220, right: 300, top: 180, bottom: 210 }),
    querySelector: () => trigger };
  const menu = { style: {}, getBoundingClientRect: () => ({ width: 150, height: 200 }) };
  const api = createToolbarDropdowns({ prebuiltDropdowns: menus, isDirty: () => false, rebuildPrebuiltDropdowns() {} });
  api.showToolbarDropdown(menu, anchor);
  assert.equal(menu.style.left, '70px', 'flips to the left when there is no room on the right');
  assert.equal(menu.style.top, '32px', 'clamps the bottom edge to the viewport');
  assert.equal(menu.style.maxHeight, '224px');
  delete globalThis.window; delete globalThis.document;
});
