// Optional Safari Web Inspector console snippet. Not imported by the app.
// Keeps geometry and event categories in memory only, for at most 10 minutes.
(() => {
  window.cfViewportTrace?.stop();
  const rows = [], subscriptions = [], started = performance.now();
  let frame = 0, timer;
  const snapshot = event => {
    const viewport = window.visualViewport, field = document.activeElement;
    const rect = field?.getBoundingClientRect();
    const n = value => Number.isFinite(value) ? Math.round(value) : null;
    rows.push({
      ms: n(performance.now() - started), event,
      visible: document.visibilityState === 'visible', online: navigator.onLine,
      innerHeight: n(window.innerHeight), scrollY: n(window.scrollY),
      viewportHeight: n(viewport?.height), viewportTop: n(viewport?.offsetTop),
      viewportScale: Number.isFinite(viewport?.scale) ? Math.round(viewport.scale * 100) / 100 : null,
      field: field?.matches('input,textarea,select') ? field.tagName : 'other',
      inputMode: ['numeric','decimal','text','search'].includes(field?.inputMode) ? field.inputMode : 'other',
      fieldTop: n(rect?.top), fieldBottom: n(rect?.bottom),
      scrollLocked: document.body.style.overflow === 'hidden',
    });
    if (rows.length > 300) rows.shift();
  };
  const listen = (target, type, handler) => {
    if (!target) return;
    target.addEventListener(type, handler, { capture: true, passive: true });
    subscriptions.push(() => target.removeEventListener(type, handler, true));
  };
  const coalesce = event => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; snapshot(event.type); });
  };
  for (const type of ['resize','scroll']) listen(window.visualViewport, type, coalesce);
  for (const type of ['resize','scroll']) listen(window, type, coalesce);
  for (const type of ['pageshow','pagehide','orientationchange','online','offline']) listen(window, type, event => snapshot(event.type));
  for (const type of ['focusin','focusout','visibilitychange']) listen(document, type, event => snapshot(event.type));
  window.cfViewportTrace = {
    read: () => rows.map(row => ({ ...row })),
    stop: () => {
      subscriptions.splice(0).forEach(remove => remove());
      cancelAnimationFrame(frame); frame = 0; clearTimeout(timer);
    },
  };
  timer = setTimeout(window.cfViewportTrace.stop, 10 * 60_000);
  snapshot('start');
})();
