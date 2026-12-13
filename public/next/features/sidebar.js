// The sidebar: every space in its own theme, the current one open on its conversation tree, the terminals
// that belong to no space, and Settings in the foot. On the phone it is the drawer.
// Rows carry data-rid / data-rename so the gesture engine can rename and reorder them once a kind is registered.
export function mount(AM) {
  const { esc, icon, glyph, label, themeVars, themeOf } = AM.ui;
  const $ = (s) => document.querySelector(s);
  const tree = $('#tree'), loose = $('#loose'), side = $('#side');

  // aimeros keeps no status of its own: a space reads as blocked or working when herdr says one of its conversations is.
  const stateOf = (sp) => (sp.convs.some((c) => c.status === 'blocked') ? 'blocked' : sp.convs.some((c) => c.status === 'working') ? 'working' : 'idle');
  const pill = (sp) => { const st = stateOf(sp); return st === 'idle' ? '' : `<span class="stl ${st}">${st}</span>`; };
  const tile = (sp) => `<span class="stile"><span class="sg">${esc(glyph(sp.name))}</span><i class="sd ${stateOf(sp)}"></i></span>`;
  const spaceRow = (sp) => `<div class="sprow ${stateOf(sp)} ${sp.id === AM.sel.space ? 'cur' : ''}" role="button" tabindex="0" data-space="${esc(sp.id)}" data-rn style="${themeVars(themeOf(sp))}">${tile(sp)}<div class="grow"><div class="at" data-rename="space:${esc(sp.id)}">${esc(label(sp.name) || 'Untitled')}</div>${sp.aim ? `<div class="as">${esc(sp.aim)}</div>` : ''}</div>${pill(sp)}</div>`;

  const kind = (c) => (c.agent === 'claude-code' ? 'claude' : c.agent === 'codex' ? 'codex' : 'shell');
  const agentIcon = (c) => `<span class="aicon ${kind(c)}">${icon(c.agent === 'codex' ? 'codex' : c.agent ? 'agent' : 'term')}<span class="sd ${esc(c.status || '')}"></span></span>`;
  const right = (c) => (c.says ? `<span class="badge">${c.says}</span>` : '')
    + (c.status === 'working' ? '<span class="pulse"><i></i><i></i><i></i></span>' : c.status === 'blocked' ? '<span class="stl blocked">blocked</span>' : c.status === 'error' ? '<span class="stl error">error</span>' : '');
  const convRow = (c) => `<div class="crow ${c.depth ? '' : 'root'} ${c.address === AM.sel.conv ? 'sel' : ''}" role="button" tabindex="0" data-conv="${esc(c.address)}" data-depth="${c.depth}" data-rn style="--d:${c.depth}">${agentIcon(c)}<span class="ct" data-rename="conv:${esc(c.address)}">${esc(c.title)}</span><span class="cr">${right(c)}</span></div>`;

  function render() {
    const st = AM.state;
    if (!st || AM.ui.busy(side)) return;
    const top = side.querySelector('.sidescroll').scrollTop;
    tree.dataset.reorder = 'spaces';
    tree.innerHTML = st.spaces.map((sp) => {
      const cur = sp.id === AM.sel.space;
      const kids = cur ? `<div class="kids" data-nodrag>${sp.convs.map(convRow).join('') || '<div class="none">No conversations</div>'}</div>` : '';
      return `<div class="spblk ${cur ? 'cur' : ''}" data-rid="${esc(sp.id)}">${spaceRow(sp)}${kids}</div>`;
    }).join('') || '<div class="none">No spaces in herdr yet</div>';
    loose.innerHTML = st.loose.length ? `<div class="sec">Other terminals</div><div class="kids flat">${st.loose.map(convRow).join('')}</div>` : '';
    side.querySelector('.sidescroll').scrollTop = top;
  }

  // The foot is static: build it once so nothing in it is redrawn under a click.
  $('#sidefoot').innerHTML = `<button id="settings-btn">${icon('sliders')}Settings</button>`;
  $('#settings-btn').onclick = () => { drawer(false); AM.emit('settings.open'); };

  // ----- the drawer (phone) -----
  const drawer = (open) => document.body.classList.toggle('drawer', open);
  $('#hamb').onclick = () => drawer(true);
  $('#sscrim').onclick = $('#dclose').onclick = () => drawer(false);
  // A pick closes the drawer and lands on the chat, whichever of the two the phone was showing.
  const picked = () => { drawer(false); if (AM.ui.isPhone()) AM.phone('chat'); };

  side.addEventListener('click', (e) => {
    if (e.target.closest('.editing')) return;
    const cv = e.target.closest('[data-conv]');
    if (cv) { AM.select({ conv: cv.dataset.conv }); return picked(); }
    const sp = e.target.closest('[data-space]');
    if (sp) { AM.select({ space: sp.dataset.space }); return picked(); }
  });

  AM.on('state', render);
  AM.on('select', render);
  render();
}
