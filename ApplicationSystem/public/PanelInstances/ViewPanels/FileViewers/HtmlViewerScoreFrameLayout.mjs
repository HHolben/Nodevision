// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerScoreFrameLayout.mjs
// Track verified score anchors from the host when the preview itself cannot run scripts.
export function observeInspectableScoreLayout(frame, scores, apply) {
  let disposed = false, cleanup = () => {}, queued = 0;
  function attach() {
    cleanup();
    const doc = frame.contentDocument, view = frame.contentWindow;
    if (disposed || !doc?.documentElement || !view) return;
    const anchors = scores.map(score => ({ id: score.id, element: doc.querySelector(`[data-nv-view-score="${score.id}"]`) })).filter(item => item.element);
    for (const {element} of anchors) if (element.getBoundingClientRect().height < 160) element.style.minHeight = '180px';
    const schedule = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        if (disposed || frame.contentDocument !== doc) return;
        apply(anchors.map(({id, element}) => { const r = element.getBoundingClientRect(); return {id,x:r.x,y:r.y,width:r.width,height:r.height}; }));
      });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(doc.documentElement);
    for (const {element} of anchors) observer.observe(element);
    view.addEventListener('scroll', schedule, true);
    view.addEventListener('resize', schedule);
    window.addEventListener('resize', schedule);
    cleanup = () => { observer.disconnect(); view.removeEventListener('scroll', schedule, true); view.removeEventListener('resize', schedule); window.removeEventListener('resize', schedule); };
    schedule();
  }
  frame.addEventListener('load', attach);
  return () => { disposed = true; frame.removeEventListener('load', attach); cleanup(); if (queued) cancelAnimationFrame(queued); };
}
