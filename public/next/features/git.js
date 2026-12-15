// The Changes pane: git status and diff of the space's folder, when it is a git repository. Read-only.
// Registered with AM.paneKind (features/panes.js, "pane kinds"). The data is GET /api/git (lib/routes/git.js).
// While the pane is on screen it asks every few seconds with `since=<sig>`; the server answers `same` unless
// something changed, so the poll is cheap. Folding, the view and the scroll are kept across redraws.
const POLL = 3000;
const WIDE = 600; // the pane's width from which side by side is offered (a desk's half is about 620)

// A patch's lines → rows: { t: 'hunk' | 'ctx' | 'add' | 'del' | 'note', o, n, s }.
export function rowsOf(lines) {
  const rows = [];
  let o = 0, n = 0;
  for (const l of lines || []) {
    const h = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
    if (h) { o = +h[1]; n = +h[2]; rows.push({ t: 'hunk', s: l }); continue; }
    const c = l[0], s = l.slice(1);
    if (c === '+') rows.push({ t: 'add', n: n++, s });
    else if (c === '-') rows.push({ t: 'del', o: o++, s });
    else if (c === '\\') rows.push({ t: 'note', s: l });
    else rows.push({ t: 'ctx', o: o++, n: n++, s });
  }
  return rows;
}
// Rows → pairs for side by side: a run of deletions beside the run of additions that follows it.
export function pairsOf(rows) {
  const out = [];
  for (let i = 0; i < rows.length;) {
    const r = rows[i];
    if (r.t !== 'del' && r.t !== 'add') { out.push(r.t === 'ctx' ? { l: r, r } : { full: r }); i++; continue; }
    const dels = [], adds = [];
    while (i < rows.length && rows[i].t === 'del') dels.push(rows[i++]);
    while (i < rows.length && rows[i].t === 'add') adds.push(rows[i++]);
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push({ l: dels[k] || null, r: adds[k] || null });
  }
  return out;
}

export function mount(AM) {
  const { esc, icon } = AM.ui;
  const spaceOfPane = (id) => AM.state.spaces.find((s) => s.panes.some((p) => p.id === id)) || null;
  // Per pane: the last answer, what is folded, the view.
  const mem = new Map(); // pane id -> { data, sig, open: Map(key -> bool), split, loading, error }
  const memOf = (id) => { if (!mem.has(id)) mem.set(id, { data: null, sig: null, open: new Map(), split: false, loading: false, error: null }); return mem.get(id); };

  const SECTIONS = [['staged', 'Staged'], ['unstaged', 'Changes'], ['untracked', 'Untracked']];
  const fileCount = (d) => SECTIONS.reduce((a, [k]) => a + ((d && d[k]) || []).length, 0);
  // A file starts open when there are few of them and it has a diff to show.
  const startsOpen = (d, f) => fileCount(d) <= 12 && !!(f.lines && f.lines.length);

  const num = (v) => (v == null ? '' : v);
  const code = (s) => esc(s).replace(/\t/g, '    ') || ' ';
  function unified(rows) {
    return `<table class="gd uni"><tbody>${rows.map((r) => r.t === 'hunk' || r.t === 'note'
      ? `<tr class="${r.t}"><td class="ln" colspan="2"></td><td class="cd">${esc(r.s)}</td></tr>`
      : `<tr class="${r.t}"><td class="ln">${num(r.o)}</td><td class="ln">${num(r.n)}</td><td class="cd"><span class="mk">${r.t === 'add' ? '+' : r.t === 'del' ? '-' : ' '}</span>${code(r.s)}</td></tr>`).join('')}</tbody></table>`;
  }
  function split(rows) {
    const side = (x, which) => (x ? `<td class="ln ${x.t}">${num(which === 'l' ? x.o : x.n)}</td><td class="cd ${x.t}">${code(x.s)}</td>` : '<td class="ln none"></td><td class="cd none"></td>');
    return `<table class="gd sbs"><colgroup><col class="lnc"><col><col class="lnc"><col></colgroup><tbody>${pairsOf(rows).map((p) => p.full
      ? `<tr class="${p.full.t}"><td class="ln"></td><td class="cd" colspan="3">${esc(p.full.s)}</td></tr>`
      : `<tr>${side(p.l, 'l')}${side(p.r, 'r')}</tr>`).join('')}</tbody></table>`;
  }
  const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  function body(f, d, wide, st) {
    if (f.binary) return `<div class="gnote">Binary file${f.size ? ` (${kb(f.size)})` : ''}: no diff shown.</div>`;
    if (f.tooBig) return `<div class="gnote">Too big to show here${f.size ? ` (${kb(f.size)})` : f.added != null ? ` (${(f.added || 0) + (f.removed || 0)} lines changed)` : ''}. Over ${d.limits.fileLines} changed lines or ${kb(d.limits.untrackedBytes)}.</div>`;
    if (f.skipped) return `<div class="gnote">Not shown: the diffs above already reach the limit of ${d.limits.totalLines} lines.</div>`;
    if (!f.lines || !f.lines.length) return `<div class="gnote">${f.code === 'R' ? 'Renamed, content unchanged.' : f.code === 'T' ? 'Type changed.' : 'No content changes.'}</div>`;
    const rows = rowsOf(f.lines);
    return `<div class="gscroll">${wide && st.split ? split(rows) : unified(rows)}</div>${f.truncated ? `<div class="gnote">Showing the first ${f.lines.length} of ${f.truncated} lines.</div>` : ''}${f.note ? `<div class="gnote">${esc(f.note)}</div>` : ''}`;
  }
  function fileRow(sec, f, d, wide, st) {
    const key = `${sec}:${f.path}`;
    const on = st.open.has(key) ? st.open.get(key) : startsOpen(d, f);
    const slash = f.path.lastIndexOf('/');
    const dir = slash >= 0 ? f.path.slice(0, slash + 1) : '', name = f.path.slice(slash + 1);
    const gone = f.code === 'D';
    const counts = f.binary ? '<span class="gbin">bin</span>' : f.added != null ? `<span class="gadd">+${f.added}</span><span class="gdel">−${f.removed}</span>` : '';
    return `<div class="gfile ${on ? 'open' : ''}" data-key="${esc(key)}">
      <div class="gfh" data-fold role="button" tabindex="0" aria-expanded="${on}">${icon(on ? 'chevdown' : 'chev')}<span class="gst s-${esc(f.code === '?' ? 'u' : f.code)}" title="${esc(f.status)}">${esc(f.code === '?' ? 'U' : f.code)}</span>
        <span class="gpath" title="${esc(f.orig ? `${f.orig} → ${f.path}` : f.path)}">${f.orig ? `<span class="gdir">${esc(f.orig)} → </span>` : ''}<span class="gdir">${esc(dir)}</span>${gone ? `<span class="gname">${esc(name)}</span>` : `<button class="lnk gname" data-openfile="${esc(f.path)}" title="Open ${esc(name)} as a pane">${esc(name)}</button>`}</span>
        <span class="gcount">${counts}</span></div>
      ${on ? `<div class="gfb">${body(f, d, wide, st)}</div>` : ''}</div>`;
  }
  function list(d, wide, st) {
    if (!fileCount(d)) return '<div class="gempty">No changes. The working tree is clean.</div>';
    return SECTIONS.filter(([k]) => d[k].length).map(([k, label]) =>
      `<section class="gsec"><h3>${label} <span class="gn">${d[k].length}</span></h3>${d[k].map((f) => fileRow(k, f, d, wide, st)).join('')}</section>`).join('')
      + (d.total > d.shown ? `<div class="gnote">Showing ${d.shown} of ${d.total} changed files.</div>` : '');
  }
  function head(d, wide, st) {
    const br = d.detached ? `detached at ${esc(d.oid || '?')}` : esc(d.branch || '?');
    const ab = d.upstream
      ? `<span class="gup" title="${esc(d.upstream)}">${esc(d.upstream)}</span>${d.ahead || d.behind ? `${d.ahead ? `<span class="gab" title="ahead of upstream">↑${d.ahead}</span>` : ''}${d.behind ? `<span class="gab" title="behind upstream">↓${d.behind}</span>` : ''}` : '<span class="gab even">up to date</span>'}`
      : '<span class="gup none">no upstream</span>';
    const n = fileCount(d);
    return `<div class="gbr">${icon('branch')}<b>${br}</b>${ab}</div>
      <div class="gtools"><span class="gsum">${n} file${n === 1 ? '' : 's'} changed</span><span class="grow"></span>
        ${n ? `<button class="rb" data-all="1">Expand all</button><button class="rb" data-all="0">Collapse all</button>` : ''}
        ${wide ? `<div class="gseg" role="group" aria-label="Diff view"><button class="${st.split ? '' : 'on'}" data-view="uni" aria-pressed="${!st.split}">Unified</button><button class="${st.split ? 'on' : ''}" data-view="split" aria-pressed="${st.split}">Side by side</button></div>` : ''}</div>`;
  }

  function paint(n) {
    const st = memOf(n.dataset.pane);
    let root = n.querySelector('.gitp');
    if (!root) { n.innerHTML = '<div class="gitp"><div class="ghead"></div><div class="gbody"></div></div>'; root = n.querySelector('.gitp'); }
    const d = st.data, wide = n.clientWidth >= WIDE;
    root.classList.toggle('wide', wide);
    let h = '', b = '';
    if (st.error && !d) b = `<div class="gempty bad">Could not read the changes: ${esc(st.error)}</div>`;
    else if (!d) b = '<div class="gempty">Reading the changes…</div>';
    else if (!d.repo) b = `<div class="gnorepo">${icon('branch')}<h3>Not a git repository</h3><p><code>${esc(d.folder || 'This space')}</code> is ${esc(d.reason || 'not a git repository')}. There are no changes to show.</p></div>`;
    else { h = head(d, wide, st); b = list(d, wide, st); }
    const hd = root.querySelector('.ghead'), bd = root.querySelector('.gbody');
    const sig = `${wide}|${h}`;
    if (hd.dataset.sig !== sig) { hd.dataset.sig = sig; hd.innerHTML = h; hd.hidden = !h; }
    if (bd.dataset.sig !== `${wide}|${b}`) { const top = n.scrollTop; bd.dataset.sig = `${wide}|${b}`; bd.innerHTML = b; n.scrollTop = top; }
  }

  async function load(n, force) {
    const id = n.dataset.pane, sp = spaceOfPane(id), st = memOf(id);
    if (!sp || st.loading) return;
    st.loading = true;
    try {
      const q = `/api/git?space=${encodeURIComponent(sp.id)}${!force && st.sig ? `&since=${st.sig}` : ''}`;
      const d = await AM.get(q);
      st.error = null;
      if (!d.same) { st.data = d; st.sig = d.sig || null; }
    } catch (e) { st.error = e.message || 'failed'; }
    finally { st.loading = false; }
    if (n.isConnected) paint(n);
  }

  AM.paneKind('git', {
    title: 'Changes', icon: 'branch', blurb: 'git status and diff of the folder', order: 2,
    draw(n) {
      if (n.querySelector('.gitp')) return; // the poll keeps it fresh; a state push changes nothing here
      paint(n);
      load(n, true);
    },
    reload(n) { load(n, true); },
    count(p) { const d = (mem.get(p.id) || {}).data; return d && d.repo ? fileCount(d) : null; },
  });

  const view = document.querySelector('#view');
  view.addEventListener('click', (e) => {
    const n = e.target.closest('.pane.git');
    if (!n) return;
    const st = memOf(n.dataset.pane);
    const of = e.target.closest('[data-openfile]');
    if (of) {
      const sp = spaceOfPane(n.dataset.pane), d = st.data;
      if (sp && d && d.root) AM.api('/api/pane/open', { space: sp.id, target: `${d.root}/${of.dataset.openfile}` }).catch(() => {});
      return;
    }
    const fold = e.target.closest('[data-fold]');
    if (fold) {
      const key = fold.closest('[data-key]').dataset.key;
      st.open.set(key, !fold.closest('.gfile').classList.contains('open'));
      return paint(n);
    }
    const all = e.target.closest('[data-all]');
    if (all && st.data) {
      for (const [k] of SECTIONS) for (const f of st.data[k] || []) st.open.set(`${k}:${f.path}`, all.dataset.all === '1');
      return paint(n);
    }
    const v = e.target.closest('[data-view]');
    if (v) { st.split = v.dataset.view === 'split'; paint(n); }
  });
  view.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.pane.git [data-fold]')) { e.preventDefault(); e.target.click(); }
  });

  // The poll: only the pane on screen, only while the page is visible.
  setInterval(() => {
    if (document.hidden) return;
    for (const n of document.querySelectorAll('#view .pane.git.on')) if (n.offsetParent || n.getClientRects().length) load(n);
  }, POLL);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const n of document.querySelectorAll('#view .pane.git.on')) load(n); });
  // Wide or narrow decides whether side by side is offered.
  const ro = new ResizeObserver((es) => { for (const e of es) if (e.target.querySelector('.gitp')) paint(e.target); });
  const watchSize = () => { for (const n of document.querySelectorAll('#view .pane.git')) if (!n.dataset.ro) { n.dataset.ro = 1; ro.observe(n); } };
  new MutationObserver(watchSize).observe(view, { childList: true });
  watchSize();
  // A pane that left the state: forget it.
  AM.on('state', () => { for (const id of mem.keys()) if (!spaceOfPane(id)) mem.delete(id); });
}
