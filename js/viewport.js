// iOS (app instalada en inicio): al abrir y cerrar el teclado, Safari deja desplazado el "layout viewport" y los
// elementos fijos (menú de abajo, avisos) quedan flotando a media pantalla hasta que haces scroll.
// Solución: mientras se escribe se oculta el menú de abajo y, al cerrar el teclado, se fuerza a Safari a
// recolocar los elementos fijos.
const EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable=true]';

export function installViewportFix(doc = document, win = window) {
  const body = doc.body;
  let timer = null;
  const relayout = () => {
    // Un scroll "a la misma posición" obliga a iOS a recalcular la posición de lo fijo.
    win.scrollTo(win.scrollX, win.scrollY);
    body.style.transform = 'translateZ(0)';
    win.requestAnimationFrame(() => { body.style.transform = ''; });
  };
  const setOpen = (open) => {
    if (body.classList.contains('kb-open') === open) return;
    body.classList.toggle('kb-open', open);
    if (!open) { relayout(); win.setTimeout(relayout, 250); }
  };
  doc.addEventListener('focusin', (e) => { if (e.target?.matches?.(EDITABLE)) { win.clearTimeout(timer); setOpen(true); } });
  doc.addEventListener('focusout', () => {
    win.clearTimeout(timer);
    // Si el foco pasa a otro campo (siguiente serie), el teclado sigue abierto: esperar un momento.
    timer = win.setTimeout(() => { if (!doc.activeElement?.matches?.(EDITABLE)) setOpen(false); }, 120);
  });
  const vv = win.visualViewport;
  if (vv) {
    const check = () => {
      const kb = vv.height < win.innerHeight * 0.78 && doc.activeElement?.matches?.(EDITABLE);
      if (!kb && body.classList.contains('kb-open') && !doc.activeElement?.matches?.(EDITABLE)) setOpen(false);
      if (!kb && vv.offsetTop === 0) relayoutIfShifted();
    };
    const relayoutIfShifted = () => {
      const nav = doc.querySelector('.bottom-nav');
      if (!nav || body.classList.contains('kb-open')) return;
      const r = nav.getBoundingClientRect();
      if (Math.abs(r.bottom - win.innerHeight) > 2) relayout();
    };
    vv.addEventListener('resize', check);
    vv.addEventListener('scroll', check);
  }
  win.addEventListener('orientationchange', () => win.setTimeout(relayout, 300));
  win.addEventListener('pageshow', () => relayout());
}
