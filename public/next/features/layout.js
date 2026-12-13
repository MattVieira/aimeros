// Layout modes on the desk: the divider, hidden panes, a maximized half. And the nudge when an agent
// touches the panes while you cannot see them, on the desk or on the phone.
// The state is per browser (localStorage), so the phone and the desk do not fight. Under 900 px none of it
// applies: the stored state is left alone and ignored, and shell.css hides the two tool slots.
const KEY = 'aimeros.layout';
const DEF = { split: 46, panes: true, max: null };
const MIN = 26, MAX = 72;

export function mount(AM) {
  const { icon, isPhone } = AM.ui;
  const $ = (s) => document.querySelector(s);
  const root = document.documentElement, body = document.body, divider = $('#divider'), count = $('#mseg-count');

  function load() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
    const split = Number(v.split), max = v.max === 'left' || v.max === 'right' ? v.max : null;
    const s = { split: split >= MIN && split <= MAX ? split : DEF.split, panes: v.panes !== false, max };
    // The right half cannot be both hidden and the only thing on screen.
    if (!s.panes && s.max === 'right') s.max = null;
    return s;
  }
  let s = load();

  const button = (id, label) => {
    const b = document.createElement('button');
    b.id = id; b.className = 'ib sm'; b.title = label; b.setAttribute('aria-label', label);
    return b;
  };
  const panesBtn = button('lay-panes', 'Show panes'), maxL = button('lay-maxl', ''), hideBtn = button('lay-hide', 'Hide panes'), maxR = button('lay-maxr', '');
  panesBtn.className = 'lay-panes';
  hideBtn.innerHTML = icon('hide');
  $('#lhead-tools').append(panesBtn, maxL);
  $('#rtools').append(hideBtn, maxR);

  const nudged = [panesBtn, maxL, count];
  const calm = () => nudged.forEach((el) => el.classList.remove('lay-pulse'));

  function apply() {
    const desk = !isPhone();
    if (desk) root.style.setProperty('--split', s.split + '%'); else root.style.removeProperty('--split');
    body.classList.toggle('panes-off', desk && !s.panes);
    body.classList.toggle('max-left', desk && s.max === 'left');
    body.classList.toggle('max-right', desk && s.max === 'right');
    for (const [b, side] of [[maxL, 'left'], [maxR, 'right']]) {
      const on = s.max === side, label = on ? 'Restore' : 'Maximize';
      b.innerHTML = icon(on ? 'restore' : 'max'); b.title = label; b.setAttribute('aria-label', label);
    }
    panesBtn.hidden = s.panes;
    const sp = AM.space();
    panesBtn.innerHTML = `${icon('tabs')}<span>Panes (${sp ? sp.panes.length : 0})</span>`;
    // The right half is back in sight: nothing left to point at.
    if (s.panes && s.max !== 'left') { panesBtn.classList.remove('lay-pulse'); maxL.classList.remove('lay-pulse'); }
  }
  function set(patch) {
    s = { ...s, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
    apply();
    AM.emit('layout', { ...s });
  }

  // ----- the divider -----
  divider.onpointerdown = (e) => {
    if (e.button) return;
    e.preventDefault();
    divider.setPointerCapture(e.pointerId);
    body.classList.add('lay-drag'); // layout.css lays a cover over #view while this is on
    const r = divider.parentElement.getBoundingClientRect();
    divider.onpointermove = (ev) => set({ split: +Math.min(MAX, Math.max(MIN, (ev.clientX - r.left) / r.width * 100)).toFixed(2) });
    divider.onpointerup = divider.onpointercancel = () => { divider.onpointermove = null; body.classList.remove('lay-drag'); };
  };
  divider.ondblclick = () => set({ split: DEF.split });

  // ----- the buttons -----
  // Hiding the panes from a maximized right half lands on sidebar and left, and bringing them back from a
  // maximized left half lands on the split: either way the click shows what it promised.
  hideBtn.onclick = () => set({ panes: false, max: null });
  panesBtn.onclick = () => set({ panes: true, max: null });
  maxL.onclick = () => set({ max: s.max === 'left' ? null : 'left' });
  maxR.onclick = () => set({ max: s.max === 'right' ? null : 'right' });

  // Esc restores, unless it belongs to something else: an open sheet or picker, a field, the terminal
  // (xterm types into a textarea). Capture phase, because core.js closes the sheets on the same key.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !s.max || isPhone() || e.defaultPrevented) return;
    if ([...$('#overlays').children].some((el) => el.getClientRects().length)) return;
    const a = document.activeElement;
    if (a && a.matches('input, textarea, select, [contenteditable], .editing')) return;
    set({ max: null });
  }, true);

  // ----- an agent touched the panes -----
  // The layout never moves on its own. What you cannot see gets a pulse on the control that shows it.
  AM.on('act', (act) => {
    if (!act || (act.kind !== 'pane.open' && act.kind !== 'pane.switch') || act.by === 'user' || act.space !== AM.sel.space) return;
    if (isPhone()) { if (body.dataset.m === 'chat') count.classList.add('lay-pulse'); return; }
    if (!s.panes) panesBtn.classList.add('lay-pulse');
    else if (s.max === 'left') maxL.classList.add('lay-pulse');
  });
  AM.on('phone', (m) => { if (m === 'panes') count.classList.remove('lay-pulse'); });
  let seen = AM.sel.space; // the pulse is about one space's panes
  AM.on('select', (sel) => { if (sel.space !== seen) { seen = sel.space; calm(); } apply(); });
  AM.on('state', apply);
  matchMedia('(max-width: 899px)').addEventListener('change', apply);
  apply();
}
