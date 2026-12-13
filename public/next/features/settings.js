// Settings: one sheet, colour themes only. A switch between the global theme and the current space's own,
// then a card per theme, each drawn in its own colours. The scrim is clear, so the recolour shows behind it.
export function mount(AM) {
  const { esc, icon, themes, themeVars } = AM.ui;
  let el = null, scope = 'global';

  const open = () => !!(el && el.isConnected);
  const card = (k, name, on) => `<button class="th${on ? ' on' : ''}" data-theme="${esc(k)}" style="${themeVars(k || AM.state.theme)}"><span class="pv"><i></i><i></i><i></i></span><span class="tn">${esc(name)}</span>${icon('check', 'ck')}</button>`;

  function draw() {
    if (!open()) return;
    const sp = AM.space();
    if (!sp) scope = 'global'; // a terminal in no space has only the global theme to change
    // A stored key the table no longer has is drawn as the default, which is what the window shows for it.
    const cur = scope === 'global' ? (themes[AM.state.theme] ? AM.state.theme : 'aimeros') : sp.theme;
    const mb = el.querySelector('.mb'), top = mb ? mb.scrollTop : 0;
    el.innerHTML = `<div class="grab"></div><div class="mh"><span class="grow">Settings</span><button class="ib sm" data-dismiss aria-label="Close">${icon('x')}</button></div>
      <div class="mb"><div class="sec">Theme</div>
      <div class="seg"><button data-scope="global" class="${scope === 'global' ? 'on' : ''}">Global</button>${sp ? `<button data-scope="space" class="${scope === 'space' ? 'on' : ''}">${esc(sp.name)}</button>` : ''}</div>
      <div class="themes">${scope === 'space' ? card('', 'Same as global', !themes[cur]) : ''}${Object.keys(themes).map((k) => card(k, themes[k].name, cur === k)).join('')}</div></div>`;
    el.querySelector('.mb').scrollTop = top;
  }

  function pick(k) {
    // Mark the card now; the window follows on the state push a moment later.
    el.querySelectorAll('.th').forEach((b) => b.classList.toggle('on', b.dataset.theme === k));
    const p = scope === 'space' && AM.space()
      ? AM.api('/api/space/theme', { space: AM.sel.space, theme: k || null })
      : AM.api('/api/theme', { theme: k });
    p.catch(draw);
  }

  AM.on('settings.open', (want) => {
    scope = want === 'space' && AM.space() ? 'space' : 'global';
    el = document.createElement('div');
    el.id = 'settings'; el.className = 'msheet dyn';
    el.onclick = (e) => {
      if (e.target.closest('[data-dismiss]')) return AM.ui.closeOverlays();
      const th = e.target.closest('.th');
      if (th) return pick(th.dataset.theme);
      const sc = e.target.closest('[data-scope]');
      if (sc) { scope = sc.dataset.scope; draw(); }
    };
    AM.ui.sheet(el, { clear: true });
    draw();
  });

  AM.on('state', draw);
  AM.on('select', draw);
}
