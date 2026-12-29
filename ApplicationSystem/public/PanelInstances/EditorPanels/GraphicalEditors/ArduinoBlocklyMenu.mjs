// Host Blockly's real flyout in an application menu. The source flyout still
// targets the editor workspace, so Blockly owns drag gestures and connections.
export function createArduinoBlocklyMenu({ Blockly, workspace, insertFromKeyboard }) {
  let mounted = null;
  function close() {
    if (!mounted) return;
    const { flyout, group, parent, next, methods, host, observer, rendererClasses } = mounted;
    mounted = null;
    observer.disconnect();
    host.removeEventListener('nv-toolbar-close', close);
    flyout.hide();
    for (const [name, method] of Object.entries(methods)) flyout[name] = method;
    if (parent?.isConnected) parent.insertBefore(group, next?.parentNode === parent ? next : null);
    host.replaceChildren();
    host.classList.remove(...rendererClasses);
    host.style.display = 'none';
  }
  function open(category, host) {
    if (mounted?.host === host && mounted.categoryName === category.name) return true;
    close();
    const flyout = workspace.getFlyout(), group = flyout?.svgGroup_, parent = group?.parentNode;
    if (!host || !group || !parent) return false;
    const next = group.nextSibling;
    const methods = { position:flyout.position, positionNewBlock:flyout.positionNewBlock, getFlyoutScale:flyout.getFlyoutScale, createBlock:flyout.createBlock };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const rendererClasses = [...workspace.getInjectionDiv().classList].filter(name => name !== 'injectionDiv' && !host.classList.contains(name));
    host.classList.add(...rendererClasses);
    svg.classList.add('blocklySvg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'display:block;position:relative;overflow:hidden;flex:none';
    host.replaceChildren(svg); svg.appendChild(group);
    flyout.position = () => { group.style.transform = 'translate(0px, 0px)'; };
    flyout.getFlyoutScale = () => 1;
    // Keep the menu visible during the start of a native drag. The owner
    // dismisses it once the pointer actually reaches the target workspace.
    flyout.createBlock = preview => {
      const autoClose=flyout.autoClose; flyout.autoClose=false;
      try { return methods.createBlock.call(flyout,preview); }
      finally { flyout.autoClose=autoClose; }
    };
    flyout.positionNewBlock = (preview, block) => {
      const point = preview.getRelativeToSurfaceXY();
      const from = flyout.getWorkspace().getCanvas().getScreenCTM();
      const to = workspace.getCanvas().getScreenCTM();
      if (!from || !to) return methods.positionNewBlock.call(flyout, preview, block);
      const mapped = new DOMPoint(point.x, point.y).matrixTransform(from).matrixTransform(to.inverse());
      block.moveTo(new Blockly.utils.Coordinate(mapped.x, mapped.y));
    };
    const observer = new MutationObserver(() => { if (!host.isConnected) close(); });
    observer.observe(document.documentElement, {childList:true, subtree:true});
    mounted = { flyout, group, parent, next, methods, host, observer, rendererClasses, categoryName:category.name };
    host.addEventListener('nv-toolbar-close', close);
    try {
      flyout.show(category.contents);
      const blocks = flyout.getWorkspace().getTopBlocks(false);
      let width = 220, height = 24;
      for (const block of blocks) {
        const point = block.getRelativeToSurfaceXY(), size = block.getHeightWidth();
        width = Math.max(width, point.x + size.width + 24);
        height = Math.max(height, point.y + size.height + 20);
      }
      svg.setAttribute('width', String(Math.ceil(width))); svg.setAttribute('height', String(Math.ceil(height)));
      // Blockly's flyout is itself a nested SVG; its original width was set for
      // the empty canvas toolbox and otherwise clips the submenu previews.
      group.setAttribute('width', String(Math.ceil(width))); group.setAttribute('height', String(Math.ceil(height)));
      for (const block of blocks) {
        const option = document.createElement('button'); option.type = 'button';
        option.setAttribute('role', 'menuitem'); option.textContent = block.toString() || block.type;
        option.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
        option.addEventListener('focus', () => { block.addSelect(); block.getSvgRoot()?.scrollIntoView({block:'nearest',inline:'nearest'}); });
        option.addEventListener('blur', () => block.removeSelect());
        option.addEventListener('click', () => insertFromKeyboard(block, flyout));
        host.appendChild(option);
      }
      return true;
    } catch (error) { close(); throw error; }
  }
  return { open, close, isOpen:() => Boolean(mounted), dismiss() { const host=mounted?.host; close(); if (host) { host.style.display='none'; host.dispatchEvent(new Event('nv-toolbar-menu-dismiss', {bubbles:true})); } } };
}
