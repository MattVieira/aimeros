// Schedules (docs/spec/contracts.md, "Schedules"): the header over a run's tab, the sheet that lists every
// schedule across spaces, and the viewer for a past run. The state's `schedules` is all it reads.
// tabs.js and sidebar.js import runOf/runDot to draw a run's tab with a clock.

const FAILED = ['fail', 'timeout'];
const lists = (st) => (st && st.schedules && st.schedules.list) || [];

// The schedule and run a terminal belongs to, or null.
export function runOf(st, terminal) {
  if (!terminal) return null;
  for (const s of lists(st)) for (const r of s.runs) if (r.terminal === terminal) return { sched: s, run: r };
  return null;
}
// The dot a run's tab carries: the agent's own while it runs (blocked shows), then how it ended.
export function runDot(run, conv) {
  if (run.result === 'running') return conv && conv.status === 'blocked' ? 'blocked' : 'working';
  return run.result === 'ok' ? 'done' : FAILED.includes(run.result) ? 'error' : '';
}

const sqClass = (r) => (r.result === 'ok' ? 'ok' : FAILED.includes(r.result) ? 'bad' : r.result === 'running' ? 'run' : 'skip');
const two = (n) => String(n).padStart(2, '0');
const hm = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
function stamp(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  if (d.toDateString() === now.toDateString()) return `Today ${hm(d)}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${hm(d)}`;
}
function rel(ms) {
  if (!ms) return '';
  const m = Math.round((ms - Date.now()) / 60e3);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  if (m < 24 * 60) return `in ${Math.round(m / 60)} h`;
  return stamp(ms);
}
const took = (r) => { if (!r.ended) return ''; const s = Math.round((r.ended - r.started) / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
const RESULT = { ok: 'OK', fail: 'Failed', timeout: 'Timed out', skipped: 'Skipped', running: 'Running' };
const ansi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');

export function mount(AM) {
  const { esc, icon } = AM.ui;
  const $ = (s) => document.querySelector(s);

  const squares = (s, sel) => s.runs.map((r) => `<button class="sq ${sqClass(r)} ${r.id === sel ? 'sel' : ''}" data-run="${esc(r.id)}" data-sched="${esc(s.id)}" title="${esc(`${stamp(r.started)} · ${RESULT[r.result] || r.result}${r.summary ? ` · ${r.summary}` : ''}`)}"></button>`).join('');
  const whenLine = (s) => [s.when || s.every, s.error ? `error: ${s.error}` : s.orphan ? 'no space: paused' : s.paused ? 'paused' : s.running ? 'running now' : s.next ? `next ${rel(s.next)}` : ''].filter(Boolean).join(' · ');
  const pill = (r) => (r ? `<span class="rpill ${sqClass(r)}">${RESULT[r.result] || r.result}</span>` : '');
  const kindIcon = (s) => `<span class="aicon ${s.kind === 'claude' ? 'claude' : 'clock'}">${icon(s.kind === 'claude' ? 'agent' : 'clock')}</span>`;
  const acts = (s) => `<button class="rb" data-act="run" ${s.orphan || s.running || s.error ? 'disabled' : ''}>${icon('play')}Run now</button><button class="rb" data-act="${s.paused ? 'resume' : 'pause'}" ${s.orphan ? 'disabled' : ''}>${icon(s.paused ? 'play' : 'pause')}${s.paused ? 'Resume' : 'Pause'}</button>`;

  // ---- actions, shared by the header and the sheet ----
  let after = null; // a run's terminal to select once a state carries it
  function selectWhenThere() {
    if (!after || !AM.state.spaces.some((s) => s.convs.some((c) => c.address === after.conv))) return;
    const to = after; after = null;
    AM.select(to);
  }
  async function act(name, s) {
    if (name === 'run') {
      const made = await AM.api('/api/schedule/run', { schedule: s.id }).catch(() => null);
      if (!made) return;
      AM.ui.closeOverlays();
      after = { conv: made.terminal, mode: s.kind === 'shell' ? 'term' : 'chat' };
      selectWhenThere();
    } else if (name === 'pause' || name === 'resume') {
      await AM.api(`/api/schedule/${name}`, { schedule: s.id }).catch(() => null);
    } else if (name === 'edit' && s.space) {
      await AM.api('/api/pane/open', { space: s.space, target: s.file }).catch(() => null);
      if (AM.ui.isPhone()) AM.phone('panes');
    }
  }
  const schedById = (id) => lists(AM.state).find((s) => s.id === id) || null;
  // A run whose terminal is still a conversation opens there; one whose tab has closed opens in the viewer.
  function openRun(sched, runId) {
    const r = sched.runs.find((x) => x.id === runId);
    const live = r && r.terminal && AM.state.spaces.some((sp) => sp.convs.some((c) => c.address === r.terminal));
    if (live) { AM.ui.closeOverlays(); AM.select({ conv: r.terminal }); return; }
    view(sched, runId);
  }
  function onClick(e) {
    const sq = e.target.closest('[data-run]');
    if (sq) { const s = schedById(sq.dataset.sched); if (s) openRun(s, sq.dataset.run); return true; }
    const b = e.target.closest('[data-act]');
    if (b) { const s = schedById(b.closest('[data-id]').dataset.id); if (s) act(b.dataset.act, s); return true; }
    return false;
  }

  // ---- the header over a run's tab ----
  const head = document.createElement('div');
  head.id = 'runhead'; head.hidden = true;
  $('#lrow').after(head);
  head.addEventListener('click', onClick);
  let headSig = '';
  function renderHead() {
    const found = runOf(AM.state, AM.sel.conv);
    head.hidden = !found;
    if (!found) { headSig = ''; return; }
    const { sched: s, run } = found;
    const html = `<div class="rh" data-id="${esc(s.id)}">${kindIcon(s)}<div class="grow"><div class="rn">${esc(s.name)} ${pill(run)}</div><div class="rw">${esc(whenLine(s))}</div></div>
      <div class="racts">${acts(s)}<button class="rb" data-act="edit" ${s.space ? '' : 'disabled'}>${icon('edit')}Edit</button></div></div>
      <div class="rsq" data-id="${esc(s.id)}"><span class="rl">Runs</span>${squares(s, run.id)}</div>
      ${run.summary && run.result !== 'running' ? `<div class="rsum">${esc(run.summary)}</div>` : ''}`;
    if (html !== headSig) { headSig = html; head.innerHTML = html; }
  }

  // ---- the sheet: every schedule, failures first ----
  let sheet = null;
  const order = (s) => (s.last && FAILED.includes(s.last.result) ? 0 : s.running ? 1 : s.orphan ? 3 : 2);
  function renderSheet() {
    if (!sheet || !sheet.isConnected) return;
    const all = lists(AM.state).slice().sort((a, b) => order(a) - order(b) || (a.next || Infinity) - (b.next || Infinity) || a.name.localeCompare(b.name));
    const top = sheet.querySelector('.mb') ? sheet.querySelector('.mb').scrollTop : 0;
    sheet.innerHTML = `<div class="grab"></div><div class="mh"><span class="grow">Schedules</span><button class="ib sm" data-dismiss aria-label="Close">${icon('x')}</button></div>
      <div class="mb">${all.length ? all.map((s) => `<div class="srow ${order(s) === 0 ? 'bad' : ''} ${s.orphan ? 'orphan' : ''}" data-id="${esc(s.id)}">
        <div class="sl">${kindIcon(s)}<div class="grow"><div class="rn">${esc(s.name)}</div><div class="rw"><span class="spc">${s.orphan ? 'no space' : esc(AM.ui.label(s.spaceName) || s.spaceName)}</span> · ${esc(whenLine(s))}</div></div>${pill(s.running ? { result: 'running' } : s.last)}</div>
        ${s.last && s.last.summary ? `<div class="rsum">${esc(s.last.summary)}</div>` : ''}
        <div class="rsq">${squares(s) || '<span class="rl">No runs yet</span>'}</div>
        <div class="racts">${acts(s)}</div></div>`).join('') : `<div class="none">No schedules yet. Put a <code>.sh</code> or <code>.md</code> in a space's <code>.aimeros/schedules/</code> folder.</div>`}</div>`;
    sheet.querySelector('.mb').scrollTop = top;
  }
  AM.on('schedules.open', () => {
    sheet = document.createElement('div');
    sheet.id = 'schedules'; sheet.className = 'msheet dyn';
    sheet.onclick = (e) => { if (e.target.closest('[data-dismiss]')) return AM.ui.closeOverlays(); onClick(e); };
    AM.ui.sheet(sheet, { clear: true });
    renderSheet();
    // Seen: the failures stop counting on the badge. The GET rescans the folders, so a file just written shows.
    if (AM.state.schedules && AM.state.schedules.failures) AM.api('/api/schedule/ack', {}).catch(() => {});
    AM.get('/api/schedules').catch(() => {});
  });

  // ---- a past run: its captured screen, or its transcript ----
  async function view(s, runId) {
    const el = document.createElement('div');
    el.id = 'runview'; el.className = 'msheet dyn';
    el.innerHTML = `<div class="grab"></div><div class="mh"><span class="grow">${esc(s.name)}</span><button class="ib sm" data-dismiss aria-label="Close">${icon('x')}</button></div><div class="mb"><div class="none">Loading…</div></div>`;
    el.onclick = (e) => { if (e.target.closest('[data-dismiss]')) AM.ui.closeOverlays(); };
    AM.ui.sheet(el, { clear: true });
    const out = await AM.get(`/api/schedule/output?run=${encodeURIComponent(runId)}`).catch(() => null);
    if (!out || !el.isConnected) return;
    const r = out.run;
    const meta = `<div class="vmeta">${pill(r.ended ? r : { result: 'running' })}<span>${esc(stamp(r.started))}${r.ended ? ` · ${took(r)}` : ''}${r.exit != null ? ` · exit ${r.exit}` : ''}</span></div>${r.summary ? `<div class="rsum">${esc(r.summary)}</div>` : ''}`;
    const md = (t) => (window.marked && window.DOMPurify ? DOMPurify.sanitize(marked.parse(String(t || ''))) : esc(t));
    const body = out.kind === 'text'
      ? `<pre class="vout">${esc(ansi(out.text)) || 'No output was kept.'}</pre>`
      : out.items.length ? `<div class="vchat">${out.items.map((i) => i.role === 'tool' ? `<div class="vtool">${esc(i.name)} ${esc(i.summary || '')}</div>` : i.role === 'event' ? `<div class="vev">${esc(i.text)}</div>` : `<div class="vmsg ${i.role === 'user' ? 'u' : ''}">${md(i.text)}</div>`).join('')}</div>` : '<div class="none">No transcript was found for this run.</div>';
    el.querySelector('.mb').innerHTML = meta + body;
  }

  AM.on('state', () => { selectWhenThere(); renderHead(); renderSheet(); });
  AM.on('select', renderHead);
  // "next in 2 h" moves on its own.
  setInterval(() => { headSig = ''; renderHead(); }, 60e3);
  renderHead();
}
