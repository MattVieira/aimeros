// The aim line: one optional line per space, under the left header. It edits in place through the rename
// engine (double-click, or hold on touch), and with none it offers "Add an aim", which one click opens.
export function mount(AM) {
  const { esc, icon } = AM.ui;
  const box = document.querySelector('#aim');

  // The space is read when the edit is saved, not when it started: the blur that saves it comes before the
  // click that would select another space.
  AM.ui.rename.register('aim', {
    get: () => (AM.space() || {}).aim || '',
    set: (_, aim) => AM.api('/api/space/aim', { space: AM.sel.space, aim }),
    to: 'in aimeros',
  });

  function render() {
    if (AM.ui.busy(box)) return;
    const sp = AM.space();
    // A terminal in no space has no aim to show. Empty, the slot takes no room.
    box.innerHTML = sp ? `<div class="aimline">${icon('aim')}<span class="t${sp.aim ? '' : ' empty'}" data-rename="aim">${esc(sp.aim || 'Add an aim')}</span></div>` : '';
  }

  box.addEventListener('click', () => {
    const t = box.querySelector('.t.empty');
    if (t) AM.ui.rename.start(t);
  });

  AM.on('state', render);
  AM.on('select', render);
  render();
}
