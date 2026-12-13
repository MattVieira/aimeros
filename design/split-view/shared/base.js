// Shared behaviour for the MNC-346 split-view mockups: the aim, its conversation tree, lookout's
// chat, artifact tabs, the add-artifact picker and the divider. Each option's index.html only
// lays these out. Everything is canned data; nothing talks to a server.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- icons (lookout's set, plus a few for the artifact side) ----------
  const ICONS = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    dots: '<circle cx="5" cy="12" r="1.6" class="f"/><circle cx="12" cy="12" r="1.6" class="f"/><circle cx="19" cy="12" r="1.6" class="f"/>',
    term: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M8 10l2.5 2L8 14M12.5 15h3.5"/>',
    chat: '<path d="M20 11.5a7.5 7.5 0 0 1-11.2 6.5L4.5 19.5l1.4-3.9A7.5 7.5 0 1 1 20 11.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    chevdown: '<path d="M6 9l6 6 6-6"/>',
    chevup: '<path d="M6 15l6-6 6 6"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    file: '<path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.5 3.5V9H19"/>',
    code: '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
    folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    ext: '<path d="M14 5h5v5M19 5l-8 8M11 6H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4"/>',
    reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
    shield: '<path d="M12 3.5l7 2.5v5.5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6z"/><path d="M9 9l6 6M15 9l-6 6"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5v-.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h.5"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
    tool: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5"/>',
    edit: '<path d="M15 5l4 4L9 19H5v-4z"/>',
    agent: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M6 18l2.1-2.1M15.9 8.1L18 6"/>',
    codex: [0, 60, 120].map((r) => `<rect x="9.2" y="3" width="5.6" height="18" rx="2.8" transform="rotate(${r} 12 12)"/>`).join(''),
    sub: '<path d="M6 4v9a3 3 0 0 0 3 3h9M14.5 12.5L18 16l-3.5 3.5"/>',
    tabs: '<rect x="3.5" y="7.5" width="13" height="12" rx="2.5"/><path d="M7.5 7.5v-1a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2"/>',
    aim: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" class="f"/>',
    gh: '<path class="f" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>',
  };
  const icon = (n, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${ICONS[n] || ''}</svg>`;
  let lid = 0;
  const logo = () => { const m = 'lm' + (++lid); return `<svg class="logo" viewBox="0 0 64 64" style="stroke-width:0"><defs><mask id="${m}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="M27 37L54 10" stroke="#000" stroke-width="11" stroke-linecap="butt"/></mask></defs><circle cx="27" cy="37" r="19" fill="none" stroke="#8b9bff" stroke-width="5.5" mask="url(#${m})"/><circle cx="27" cy="37" r="7" fill="#8b9bff"/><path d="M27 37L54 10M47 8v9h9" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="#ececf1" stroke-width="4.6"/></svg>`; };

  // ---------- canned data ----------
  const STEPS = [
    { t: 'Profile the export worker', s: 'done', short: 'Profile' },
    { t: 'Stream the zip, drop the buffer', s: 'done', short: 'Stream zip' },
    { t: 'Fetch images in parallel', s: 'working', short: 'Parallel fetch' },
    { t: 'Benchmark on the 50k dataset', s: 'blocked', short: 'Benchmark' },
    { t: 'Ship behind a flag', s: '', short: 'Ship' },
  ];
  const CONVS = [
    { id: 'lead', d: 0, title: 'Lead', kind: 'claude', state: 'working', model: 'Fable 5.2', eff: 'high', sub: 'aim conversation' },
    { id: 'profile', d: 1, title: 'Profile export worker', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '2h' },
    { id: 'stream', d: 1, title: 'Stream the zip', kind: 'codex', state: 'done', model: 'gpt-5.5-codex', eff: 'high', ago: '41m' },
    { id: 'fetch', d: 1, title: 'Parallel image fetch', kind: 'claude', state: 'working', model: 'Fable 5.2', eff: 'high' },
    { id: 'explore', d: 2, title: 'Explore: callers of fetchImage', kind: 'sub', state: 'finished', model: 'Haiku 5.5', eff: '', ago: '6m' },
    { id: 'bench', d: 1, title: '50k benchmark', kind: 'claude', state: 'blocked', model: 'Sonnet 5.5', eff: 'medium', says: 1 },
  ];
  const al = (tab, label, small) => `<span class="alink" data-open="${tab}">${icon(tab === 'pr' ? 'link' : tab === 'plan' ? 'file' : 'code')}${label}${small ? `<small>${small}</small>` : ''}</span>`;
  const MSGS = {
    lead: [
      { u: 'Aim: exporting the 50k-image dataset finishes in under 30 s. Today it takes 2 min 10 s. Keep a status page I can watch while you work.' },
      { tg: 'Read 6 files, ran 2 commands', ic: 'search' },
      { a: `<p>Plan written. Five steps; the first three run as child conversations, and the status page updates as each one reports.</p><p>${al('status', 'status.html', 'live')}${al('plan', 'plan.md')}</p>` },
      { from: 'Profile export worker', u: 'Done. 71% of wall time is the zip buffered in memory, 22% is fetching images one at a time. Flamegraph is in bench/report.html.' },
      { a: '<p>The profile confirms the order. Spawned <strong>Stream the zip</strong> on codex and <strong>Parallel image fetch</strong> here.</p>' },
      { from: 'Stream the zip', u: 'PR #482 is open: the archive streams straight to the bucket. 50k run went from 2:10 to 0:52.' },
      { a: `<p>52 s with streaming alone. Parallel fetch should cover the rest.</p><p>${al('pr', 'PR #482', 'github.com')}</p>` },
      { said: 'The 50k benchmark is blocked: it needs a staging bucket it can write to. Which one should it use?', t: '14:02' },
      { tg: 'Editing fetch/pool.js', ic: 'edit', run: 1 },
    ],
    profile: [
      { from: 'Lead', u: 'Profile the export worker on the 10k fixture. Report where the wall time goes.' },
      { tg: 'Ran 4 commands', ic: 'term' },
      { a: '<p>Wall time on 10k: <strong>26.1 s</strong>.</p><ul><li>71% zip buffered in memory before upload</li><li>22% sequential image fetch</li><li>7% manifest and everything else</li></ul><p>Flamegraph written to <code>bench/report.html</code>.</p>' },
    ],
    stream: [
      { from: 'Lead', u: 'Replace the in-memory zip with a streaming archive piped to the bucket upload. Open a PR.' },
      { tg: 'Edited 3 files, ran the export suite', ic: 'edit' },
      { a: `<p>Opened the PR. The archive now streams; peak memory dropped from 6.1 GB to 240 MB.</p><p>${al('pr', 'PR #482', 'github.com')}</p>` },
    ],
    fetch: [
      { from: 'Lead', u: 'Fetch images with a bounded pool (start at 32). Keep the manifest order stable.' },
      { tg: 'Explore: callers of fetchImage', ic: 'sub' },
      { a: '<p>Three callers; only the exporter needs ordering. Building the pool behind <code>EXPORT_FETCH_POOL</code>.</p>' },
      { tg: 'Editing fetch/pool.js', ic: 'edit', run: 1 },
    ],
    explore: [
      { from: 'Parallel image fetch', u: 'Find every caller of fetchImage and say which ones depend on result order.' },
      { a: '<p><code>exporter/build.js</code> depends on order. <code>thumbs/warm.js</code> and <code>search/index.js</code> do not.</p>' },
    ],
    bench: [
      { from: 'Lead', u: 'Run the export on the 50k dataset three times and record p50/p95 on the status page.' },
      { tg: 'Ran 2 commands', ic: 'term' },
      { said: 'Blocked: I need a staging bucket I can write to. Which one should I use?', t: '14:02' },
    ],
  };
  const PLAN = `<h1>Export under 30 s</h1>
<p>Exporting the 50k-image dataset takes <strong>2 min 10 s</strong>. The aim is <strong>under 30 s</strong> at p95, without raising worker memory.</p>
<h2>Steps</h2>
<ul class="task"><li class="x"><i></i>Profile the export worker</li><li class="x"><i></i>Stream the zip, drop the buffer</li><li><i></i>Fetch images in parallel</li><li><i></i>Benchmark on the 50k dataset</li><li><i></i>Ship behind a flag</li></ul>
<h2>Where the time goes</h2>
<div class="tbl"><table><tr><th>Stage</th><th>Before</th><th>After streaming</th><th>Target</th></tr><tr><td>Build zip</td><td>92 s</td><td>14 s</td><td>12 s</td></tr><tr><td>Fetch images</td><td>29 s</td><td>29 s</td><td>9 s</td></tr><tr><td>Manifest</td><td>9 s</td><td>9 s</td><td>6 s</td></tr></table></div>
<h2>Parallel fetch</h2>
<p>A bounded pool keeps the bucket happy and the manifest order stable.</p>
<div class="cb"><div class="cbh">js</div><pre><code>const pool = new FetchPool({ size: 32 });
for await (const img of pool.ordered(manifest.images)) {
  archive.append(img.stream, { name: img.path });
}</code></pre></div>
<blockquote>Open question: which staging bucket the 50k benchmark may write to.</blockquote>`;
  const FILES = [
    ['docs/aim/', [['status.html', 'status'], ['plan.md', 'plan'], ['decisions.md']]],
    ['bench/', [['report.html'], ['runs.md']]],
    ['', [['README.md'], ['CHANGELOG.md']]],
  ];
  const SHORTCUTS = `<h1>Review shortcuts</h1>
<p>The review screen has <strong>14 actions</strong>. Nine have no key today.</p>
<div class="tbl"><table><tr><th>Action</th><th>Draft</th><th>Clash</th></tr><tr><td>Accept</td><td><code>A</code></td><td></td></tr><tr><td>Reject</td><td><code>Ctrl+W</code></td><td>closes the tab</td></tr><tr><td>Tag</td><td><code>Ctrl+T</code></td><td>opens a tab</td></tr><tr><td>Next / previous</td><td><code>J</code> / <code>K</code></td><td></td></tr><tr><td>Zoom to box</td><td><code>Z</code></td><td></td></tr></table></div>
<blockquote>Open question: <code>X</code> and <code>T</code> instead of the two that clash, or keep them behind a setting.</blockquote>`;
  const RUNS = `<h1>Soak runs</h1>
<p>Seven clean nights in a row. The aim was hit on the seventh.</p>
<div class="tbl"><table><tr><th>Night</th><th>Rows</th><th>Peak memory</th><th>Drift</th></tr><tr><td>Mon</td><td>200k</td><td>412 MB</td><td>0</td></tr><tr><td>Tue</td><td>200k</td><td>409 MB</td><td>0</td></tr><tr><td>Wed</td><td>200k</td><td>415 MB</td><td>0</td></tr></table></div>`;
  // Every aim is a whole world: its own steps, conversations, artifact tabs and repo.
  const AIMS = [
    { id: 'export', short: 'Export', title: 'Export 50k images in under 30 s', state: 'working', done: 2, total: 5, note: 'now 52 s · was 2:10',
      repo: 'exporter', steps: STEPS, convs: CONVS, msgs: MSGS, files: FILES, conv: 'lead', active: 'status',
      tabs: [
        { id: 'status', kind: 'html', title: 'status.html', path: 'docs/aim/status.html', src: 'status.html' },
        { id: 'plan', kind: 'md', title: 'plan.md', path: 'docs/aim/plan.md', html: PLAN },
        { id: 'pr', kind: 'url', title: 'Stream zip, drop the buffer #482', url: 'https://github.com/acme/exporter/pull/482', blocked: true },
      ] },
    { id: 'review', short: 'Review', title: 'Keyboard-first label review', state: 'blocked', done: 1, total: 4, note: 'waiting on you',
      repo: 'labeler', conv: 'lead', active: 'shortcuts',
      steps: [
        { t: 'Map every action on the review screen', s: 'done', short: 'Map actions' },
        { t: 'Pick the key bindings', s: 'blocked', short: 'Bindings' },
        { t: 'Build the key handler', s: '', short: 'Handler' },
        { t: 'Review a 500-image batch, no mouse', s: '', short: 'Dogfood' },
      ],
      convs: [
        { id: 'lead', d: 0, title: 'Lead', kind: 'claude', state: 'blocked', model: 'Fable 5.2', eff: 'high', sub: 'aim conversation', says: 1 },
        { id: 'map', d: 1, title: 'Shortcut map', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '1d' },
        { id: 'clash', d: 2, title: 'Explore: browser key clashes', kind: 'sub', state: 'finished', model: 'Haiku 5.5', eff: '', ago: '1d' },
      ],
      msgs: {
        lead: [
          { u: 'Aim: I review a 500-image batch without touching the mouse. Start with a map of what the review screen can do.' },
          { tg: 'Read 9 files', ic: 'search' },
          { a: '<p>Four steps. <strong>Shortcut map</strong> is running as a child conversation.</p>' },
          { from: 'Shortcut map', u: 'Done. 14 actions, 9 with no key today. Draft bindings are in docs/review/shortcuts.md. Two of them clash with the browser.' },
          { a: `<p>The map is in. I need you on the two clashes before the handler gets built.</p><p><span class="alink" data-open="shortcuts">${icon('file')}shortcuts.md</span><span class="alink" data-open="figma">${icon('link')}Review screen<small>figma.com</small></span></p>` },
          { said: 'Ctrl+W (reject) and Ctrl+T (tag) belong to the browser. Use X and T instead, or keep the originals behind a setting?', t: '11:47' },
        ],
        map: [
          { from: 'Lead', u: 'List every action on the review screen and draft a key for each. Flag anything the browser already owns.' },
          { tg: 'Explore: browser key clashes', ic: 'sub' },
          { a: '<p>14 actions mapped. Two drafts clash: <code>Ctrl+W</code> and <code>Ctrl+T</code>. Written to <code>docs/review/shortcuts.md</code>.</p>' },
        ],
        clash: [
          { from: 'Shortcut map', u: 'Which of these 14 key combos does Chrome or Safari reserve?' },
          { a: '<p><code>Ctrl+W</code> and <code>Ctrl+T</code> are reserved in both and cannot be overridden from a page.</p>' },
        ],
      },
      files: [['docs/review/', [['shortcuts.md', 'shortcuts'], ['handler.md']]], ['', [['README.md']]]],
      tabs: [
        { id: 'shortcuts', kind: 'md', title: 'shortcuts.md', path: 'docs/review/shortcuts.md', html: SHORTCUTS },
        { id: 'figma', kind: 'url', title: 'Review screen', url: 'https://figma.com/design/labeler-review', blocked: true },
      ] },
    { id: 'soak', short: 'Soak', title: 'Nightly import soak test', state: 'done', done: 6, total: 6, note: 'hit yesterday',
      repo: 'importer', conv: 'lead', active: 'soak',
      steps: [
        { t: 'Write the soak harness', s: 'done', short: 'Harness' },
        { t: 'Seed 200k rows', s: 'done', short: 'Seed' },
        { t: 'Run nightly in CI', s: 'done', short: 'Nightly' },
        { t: 'Alert on drift', s: 'done', short: 'Alerts' },
        { t: 'Fix the batch leak', s: 'done', short: 'Leak' },
        { t: 'Seven clean nights', s: 'done', short: '7 nights' },
      ],
      convs: [
        { id: 'lead', d: 0, title: 'Lead', kind: 'claude', state: 'done', model: 'Fable 5.2', eff: 'high', sub: 'aim conversation', ago: '1d' },
        { id: 'harness', d: 1, title: 'Soak harness', kind: 'codex', state: 'done', model: 'gpt-5.5-codex', eff: 'high', ago: '9d' },
        { id: 'leak', d: 1, title: 'Batch leak', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '8d' },
      ],
      msgs: {
        lead: [
          { u: 'Aim: the nightly import runs 200k rows for seven nights with no drift and flat memory.' },
          { from: 'Batch leak', u: 'Fixed. The batch cursor was never closed; peak memory is flat at 410 MB now.' },
          { a: `<p>Seventh clean night. The aim is hit.</p><p><span class="alink" data-open="soak">${icon('code')}soak.html<small>live</small></span><span class="alink" data-open="runs">${icon('file')}runs.md</span></p>` },
        ],
        harness: [
          { from: 'Lead', u: 'Write a harness that imports the 200k fixture and records rows, peak memory and drift.' },
          { tg: 'Edited 5 files, ran the import suite', ic: 'edit' },
          { a: '<p>Harness is in <code>soak/run.js</code> and runs nightly in CI.</p>' },
        ],
        leak: [
          { from: 'Lead', u: 'Memory climbs about 90 MB a night. Find the leak.' },
          { tg: 'Ran 6 commands', ic: 'term' },
          { a: '<p>The batch cursor was never closed. One line, and memory is flat.</p>' },
        ],
      },
      files: [['soak/', [['soak.html', 'soak'], ['runs.md', 'runs']]], ['', [['README.md']]]],
      tabs: [
        { id: 'soak', kind: 'html', title: 'soak.html', path: 'soak/soak.html', srcdoc: '' },
        { id: 'runs', kind: 'md', title: 'runs.md', path: 'soak/runs.md', html: RUNS },
      ] },
  ];
  // Hosts known to send X-Frame-Options / frame-ancestors. The real build asks the server to
  // check the response headers; the mock only needs to show both outcomes.
  const BLOCKED = /(^|\.)(github\.com|google\.com|notion\.so|linear\.app|x\.com|twitter\.com|facebook\.com|slack\.com|atlassian\.net|figma\.com|youtube\.com|stackoverflow\.com)$/;

  // tabs, the active tab and the open conversation belong to the current aim, so each aim comes
  // back the way you left it
  const S = {
    aim: 'export', on: {}, n: 0,
    get tabs() { return aim().tabs; },
    get active() { return aim().active; }, set active(v) { aim().active = v; },
    get conv() { return aim().conv; }, set conv(v) { aim().conv = v; },
  };
  const aim = () => AIMS.find((a) => a.id === S.aim);
  const params = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const isPhone = () => matchMedia('(max-width: 899px)').matches;
  const tabOf = (id) => S.tabs.find((t) => t.id === id);
  const convOf = (id) => aim().convs.find((c) => c.id === id);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function toast(text) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = text; document.body.appendChild(d); setTimeout(() => d.remove(), 1600); }

  // ---------- the aim ----------
  function ring(a, size = 30) {
    const c = 2 * Math.PI * 13, off = c * (1 - a.done / a.total);
    return `<svg class="ring ${a.state}" viewBox="0 0 34 34" style="width:${size}px;height:${size}px"><circle class="tr" cx="17" cy="17" r="13"/><circle class="pr" cx="17" cy="17" r="13" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 17 17)" stroke-linecap="round"/><circle class="eye" cx="17" cy="17" r="4.5"/></svg>`;
  }
  const stepsHTML = (short) => aim().steps.map((s) => `<span class="step ${s.s}" title="${esc(s.t)}"><i></i><span>${esc(short ? s.short : s.t)}</span></span>`).join('');
  const agentIcon = (c, dot = true) => `<span class="aicon ${c.kind}">${icon(c.kind === 'codex' ? 'codex' : c.kind === 'sub' ? 'sub' : 'agent')}${dot ? `<span class="sd ${c.state}"></span>` : ''}</span>`;
  const right = (c) => (c.says ? `<span class="badge">${c.says}</span>` : '') + (c.state === 'working' ? '<span class="pulse"><i></i><i></i><i></i></span>' : c.state === 'blocked' ? '<span class="stl blocked">blocked</span>' : `<span>${c.ago || ''}</span>`);
  function renderAim() {
    const a = aim();
    $$('[data-aim-title]').forEach((e) => (e.textContent = a.title));
    $$('[data-aim-note]').forEach((e) => (e.textContent = `${a.done} of ${a.total} · ${a.note}`));
    $$('[data-aim-count]').forEach((e) => (e.textContent = `${a.done} of ${a.total}`));
    $$('[data-aim-brief]').forEach((e) => (e.textContent = a.note));
    $$('[data-aim-short]').forEach((e) => (e.textContent = a.short));
    $$('[data-aim-ring]').forEach((e) => (e.innerHTML = ring(a, +e.dataset.aimRing || 30)));
    $$('[data-aim-status]').forEach((e) => (e.innerHTML = `<span class="stl ${a.state}">${a.state}</span>`));
    $$('[data-aim-steps]').forEach((e) => (e.innerHTML = stepsHTML(e.dataset.aimSteps === 'short')));
    $$('[data-logo]').forEach((e) => (e.innerHTML = logo()));
    $$('[data-aims]').forEach((e) => (e.innerHTML = AIMS.map((x) => aimRow(x, +e.dataset.aims || 30)).join('')));
  }
  // One row per aim, the same everywhere a list of aims shows: ring, name, status. Tapping it switches.
  const aimRow = (x, size) => `<button class="aimrow ${x.state} ${x.id === S.aim ? 'cur' : ''}" data-aim="${x.id}" title="${esc(x.title)} · ${x.state}">${ring(x, size)}<span class="ak">${x.short}</span><div class="grow"><div class="at">${esc(x.title)}</div><div class="as"><span class="stl ${x.state}">${x.state}</span>${x.done} of ${x.total} · ${esc(x.note)}</div></div></button>`;
  function renderTree() {
    $$('[data-tree]').forEach((el) => {
      if (el.dataset.tree === 'strip') {
        el.innerHTML = aim().convs.map((c, i) => `${i === 1 ? `<span class="sep">${icon('chev')}</span>` : ''}<span class="chip ${c.kind === 'sub' ? 'subc' : ''} ${c.id === S.conv ? 'sel' : ''}" data-conv="${c.id}">${c.kind === 'sub' ? icon('sub') : `<span class="sd dot ${c.state}"></span>`}${esc(c.title)}${c.says ? `<span class="badge">${c.says}</span>` : ''}</span>`).join('');
        return;
      }
      const kids = `<div class="kids">${aim().convs.map((c) => `<div class="crow ${c.d ? '' : 'lead'} ${c.id === S.conv ? 'sel' : ''}" data-conv="${c.id}" style="--d:${c.d}">${agentIcon(c)}<span class="ct">${esc(c.title)}</span><span class="cr">${right(c)}</span></div>`).join('')}</div>`;
      // "kids" renders only the current aim's conversations; "tree" renders every aim with the current one open
      el.innerHTML = el.dataset.tree === 'kids' ? kids : AIMS.map((a) => `<div class="aimblk ${a.id === S.aim ? 'cur' : ''}">${aimRow(a, 30)}${a.id === S.aim ? kids : ''}</div>`).join('');
    });
  }

  // ---------- chat ----------
  function msgHTML(m) {
    if (m.tg) return `<div class="tg">${icon(m.ic || 'tool')}<span>${esc(m.tg)}</span>${m.run ? '<span class="run"></span>' : ''}${icon('chev', 'chev')}</div>`;
    if (m.said) return `<div class="said"><div class="sl">Said<time>${m.t}</time></div><div class="a"><p>${esc(m.said)}</p></div></div>`;
    if (m.u) return `<div class="u ${m.from ? 'agentmsg' : ''}">${m.from ? `<div class="from">from <b>${esc(m.from)}</b></div>` : ''}<div class="bubble">${esc(m.u)}</div></div>`;
    return `<div class="a">${m.a}</div>`;
  }
  function renderChat(stick = true) {
    const c = convOf(S.conv);
    const box = $('#msgs'); if (!box) return;
    const msgs = aim().msgs[c.id];
    box.innerHTML = msgs.map(msgHTML).join('');
    const w = $('#working'); if (w) w.hidden = c.state !== 'working';
    $$('[data-conv-title]').forEach((e) => (e.textContent = c.title));
    $$('[data-conv-sub]').forEach((e) => (e.textContent = c.sub || (c.d === 2 ? `subagent of ${parentOf(c).title}` : 'child of Lead')));
    $$('[data-conv-icon]').forEach((e) => (e.innerHTML = agentIcon(c)));
    $$('[data-conv-last]').forEach((e) => { const l = [...msgs].reverse().find((m) => m.said || m.a || m.u); e.textContent = l.said || l.u || l.a.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); });
    const chip = $('.mchip'); if (chip) chip.innerHTML = `${icon(c.kind === 'codex' ? 'codex' : 'agent')}<span>${esc(c.model)}</span>${c.eff ? `<span class="eff">· ${c.eff}</span>` : ''}`;
    const sc = $('.scroller'); if (sc && stick) sc.scrollTop = sc.scrollHeight;
  }
  const parentOf = (c) => { const cs = aim().convs; for (let i = cs.indexOf(c) - 1; i >= 0; i--) if (cs[i].d < c.d) return cs[i]; return cs[0]; };
  function selectAim(id) {
    if (id !== S.aim) { S.aim = id; renderAim(); renderTree(); renderChat(); renderTabs(); renderView(); }
    S.on.aim && S.on.aim(id);
  }
  function selectConv(id) { S.conv = id; renderTree(); renderChat(); S.on.conv && S.on.conv(id); }
  const composerHTML = () => `<div class="card"><textarea id="input" rows="1" placeholder="Message…" enterkeyhint="send" autocomplete="off"></textarea>
    <div class="crowc"><button class="ib sm" aria-label="Attach">${icon('plus')}</button><button class="ib sm" aria-label="Record voice">${icon('mic')}</button><span class="grow"></span><span class="mchip"></span>
    <svg class="ctx" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" class="track"/><circle cx="12" cy="12" r="8" class="val" transform="rotate(-90 12 12)"/></svg><button class="sendb" id="send" aria-label="Send">${icon('up')}</button></div></div>`;
  function send() {
    const i = $('#input'), text = i.value.trim(); if (!text) return;
    const a = aim(), log = a.msgs[S.conv]; log.push({ u: text }); i.value = ''; renderChat();
    setTimeout(() => { log.push({ a: '<p>On it. The status page will show the change as soon as it lands.</p>' }); if (aim() === a && a.msgs[S.conv] === log) renderChat(); }, 900);
  }

  // ---------- artifacts ----------
  const favicon = (t) => (host(t.url) === 'github.com' ? icon('gh') : `<img src="https://icons.duckduckgo.com/ip3/${esc(host(t.url))}.ico" alt="" onerror="this.outerHTML=AM.icon('globe')">`);
  const tabIcon = (t) => (t.kind === 'url' ? favicon(t) : icon(t.kind === 'html' ? 'code' : 'file'));
  const source = (t) => (t.kind === 'url' ? host(t.url) : `${aim().repo}/${t.path}`);
  function renderTabs() {
    $$('[data-tabs]').forEach((el) => {
      // On the phone, option B treats the chat as the first tab of the same strip.
      const chat = el.hasAttribute('data-chat-tab') ? `<div class="tab chatt ${S.phoneChat ? 'on' : ''}" data-tab="__chat"><span class="ti">${icon('chat')}</span><span class="tt">Chat</span></div>` : '';
      el.innerHTML = chat + S.tabs.map((t) => `<div class="tab ${t.id === S.active && !(chat && S.phoneChat) ? 'on' : ''}" data-tab="${t.id}" role="tab" title="${esc(source(t))}"><span class="ti ${t.kind}">${tabIcon(t)}</span><span class="tt">${esc(t.title)}</span><span class="ts">${esc(source(t))}</span><button class="tx" data-close aria-label="Close tab">${icon('x')}</button></div>`).join('');
      const on = $('.tab.on', el); if (on && el.scrollWidth > el.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    $$('[data-tab-count]').forEach((e) => (e.textContent = S.tabs.length));
    $$('[data-tab-title]').forEach((e) => { const t = tabOf(S.active); e.textContent = t ? t.title : 'No artifact'; });
    $$('[data-tab-icon]').forEach((e) => { const t = tabOf(S.active); e.className = 'ti ' + (t ? t.kind : ''); e.innerHTML = t ? tabIcon(t) : ''; });
  }
  function paneHTML(t) {
    if (t.kind === 'md') return `<div class="doc a">${t.html}</div>`;
    if (t.kind === 'html') return t.src ? `<iframe src="${esc(t.src)}" title="${esc(t.title)}" sandbox="allow-scripts allow-forms allow-popups"></iframe>` : `<iframe srcdoc="${esc(t.srcdoc)}" title="${esc(t.title)}" sandbox="allow-scripts"></iframe>`;
    if (!t.blocked) return `<iframe src="${esc(t.url)}" title="${esc(t.title)}" referrerpolicy="no-referrer"></iframe>`;
    return `<div class="bcard"><div class="fav">${favicon(t).replace(/onerror="[^"]*"/, `onerror="this.replaceWith('${esc(host(t.url)[0].toUpperCase())}')"`)}</div><h3>${esc(t.title)}</h3><div class="burl">${esc(t.url.replace(/^https?:\/\//, ''))}</div>
      <div class="why">${icon('shield')}${esc(host(t.url))} blocks embedding</div>
      <div class="acts"><a class="btn primary" href="${esc(t.url)}" target="_blank" rel="noopener">Open in new tab${icon('ext')}</a><button class="btn" data-copyurl="${esc(t.url)}">${icon('copy')}Copy link</button></div></div>`;
  }
  // One DOM node per tab, kept alive across switches, so an interactive page keeps its state.
  function renderView() {
    const view = $('#view'); if (!view) return;
    // panes of the other aims stay in the DOM too, parked, so switching aims loses nothing
    $$('.pane', view).forEach((p) => { if (!AIMS.some((a) => a.tabs.some((t) => t.id === p.dataset.pane))) p.remove(); else p.classList.toggle('off', !tabOf(p.dataset.pane)); });
    S.tabs.forEach((t) => {
      let p = $(`.pane[data-pane="${t.id}"]`, view);
      if (!p) { p = document.createElement('div'); p.className = `pane ${t.kind === 'url' && t.blocked ? 'blocked' : t.kind}`; p.dataset.pane = t.id; p.innerHTML = paneHTML(t); view.appendChild(p); }
      p.classList.toggle('on', t.id === S.active); p.classList.remove('off');
    });
    const t = tabOf(S.active);
    $$('[data-addr]').forEach((el) => {
      el.innerHTML = t ? `<div class="src">${icon(t.kind === 'url' ? 'globe' : 'folder')}<span>${t.kind === 'url' ? esc(t.url.replace(/^https?:\/\//, '')) : `<b>${aim().repo}/</b>${esc(t.path)}`}</span>${t.kind === 'url' ? '' : '<span class="live">live</span>'}</div>
        <button class="ib sm" data-reload aria-label="Reload">${icon('reload')}</button><button class="ib sm" data-popout aria-label="Open in new tab">${icon('ext')}</button>` : '';
    });
  }
  function activate(id, why) { S.active = id; S.phoneChat = false; renderTabs(); renderView(); S.on.tab && S.on.tab(id, why); }
  function closeTab(id) {
    const i = S.tabs.findIndex((t) => t.id === id); S.tabs.splice(i, 1);
    if (S.active === id) S.active = (S.tabs[i] || S.tabs[i - 1] || {}).id;
    renderTabs(); renderView(); S.on.tab && S.on.tab(S.active, 'close');
  }
  const miniPage = (title) => `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:32px;background:#0f1115;color:#e7e9ee;font:15px/1.5 system-ui}h1{font-size:22px;margin:0 0 18px}.b{display:flex;align-items:flex-end;gap:10px;height:220px}.b i{flex:1;background:#34d399;border-radius:6px 6px 0 0;opacity:.85;cursor:pointer}.b i:hover{opacity:1}p{color:#8b90a0}</style><h1>${title}</h1><div class=b>${[92, 71, 55, 38, 30, 26, 22].map((h) => `<i style="height:${h}%"></i>`).join('')}</div><p id=o>Click a bar.</p><script>document.querySelectorAll('i').forEach((b,i)=>b.onclick=()=>o.textContent='Run '+(i+1)+': '+b.style.height.replace('%','')+' s')<\/script>`;
  AIMS[2].tabs[0].srcdoc = miniPage('Nightly import soak');
  function openFile(dir, name, known) {
    if (known && tabOf(known)) return activate(known, 'add');
    const path = dir + name, ex = S.tabs.find((t) => t.path === path); if (ex) return activate(ex.id, 'add');
    const id = 't' + (++S.n), md = name.endsWith('.md');
    S.tabs.push(md ? { id, kind: 'md', title: name, path, html: `<h1>${esc(name.replace('.md', ''))}</h1><p>Rendered from <code>${esc(path)}</code> in the <strong>${aim().repo}</strong> repo. It reloads when the file changes on disk.</p><ul><li>Streaming archive replaces the in-memory zip</li><li>Bounded fetch pool, size 32</li><li>Benchmark gate before the flag flips</li></ul>` } : { id, kind: 'html', title: name, path, srcdoc: miniPage(name) });
    activate(id, 'add');
  }
  function openURL(raw) {
    let u = raw.trim(); if (!u) return; if (!/^https?:\/\//.test(u)) u = 'https://' + u;
    const h = host(u); if (!h) return toast('Not a URL');
    const id = 't' + (++S.n);
    S.tabs.push({ id, kind: 'url', title: h + (new URL(u).pathname.length > 1 ? new URL(u).pathname : ''), url: u, blocked: BLOCKED.test(h) });
    activate(id, 'add');
  }

  // ---------- add-artifact picker ----------
  function scrim(onClose, clear) { const s = document.createElement('div'); s.id = 'scrim'; if (clear) s.className = 'clear'; s.onclick = onClose; document.body.appendChild(s); return s; }
  function closeOverlays() { $$('#scrim, #adder, .msheet.dyn').forEach((e) => e.remove()); $$('.msheet:not(.dyn)').forEach((e) => (e.hidden = true)); }
  function openAdder(anchor) {
    closeOverlays(); scrim(closeOverlays, !isPhone());
    const d = document.createElement('div'); d.id = 'adder';
    const list = (q) => aim().files.map(([dir, fs]) => { const hit = fs.filter(([n]) => (dir + n).toLowerCase().includes(q)); return hit.length ? `<div class="dir">${icon('folder')}${aim().repo}/${dir}</div>${hit.map(([n, known]) => `<button class="file ${n.endsWith('.html') ? 'html' : ''} ${known && tabOf(known) ? 'open' : ''}" data-dir="${dir}" data-name="${n}" data-known="${known || ''}">${icon(n.endsWith('.html') ? 'code' : 'file')}${n}<small>${known && tabOf(known) ? 'open' : n.endsWith('.html') ? 'live html' : 'markdown'}</small></button>`).join('')}` : ''; }).join('') || '<div class="dir">No files match.</div>';
    d.innerHTML = `<div class="urlrow"><label class="field">${icon('link')}<input id="addurl" placeholder="Paste a URL" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label><button class="go" id="addgo">Open</button></div>
      <div class="fhead"><span class="lab">Repo files</span><label class="field">${icon('search')}<input id="addq" placeholder="Filter" autocomplete="off"></label></div><div class="files">${list('')}</div>`;
    document.body.appendChild(d);
    if (!isPhone() && anchor) { const r = anchor.getBoundingClientRect(); d.style.top = r.bottom + 6 + 'px'; d.style.left = Math.max(8, Math.min(r.right - 380, innerWidth - 388)) + 'px'; }
    $('#addq', d).oninput = (e) => ($('.files', d).innerHTML = list(e.target.value.toLowerCase()));
    const go = () => { const v = $('#addurl', d).value; if (v.trim()) { closeOverlays(); openURL(v); } };
    $('#addgo', d).onclick = go; $('#addurl', d).onkeydown = (e) => e.key === 'Enter' && go();
    $('#addurl', d).onpaste = () => setTimeout(go, 0);
    d.onclick = (e) => { const f = e.target.closest('.file'); if (f) { closeOverlays(); openFile(f.dataset.dir, f.dataset.name, f.dataset.known); } };
    if (!isPhone()) $('#addurl', d).focus();
  }
  function sheet(el) { closeOverlays(); scrim(closeOverlays); el.hidden = false; }

  // ---------- divider ----------
  function dividers() {
    $$('[data-divider]').forEach((dv) => {
      dv.onpointerdown = (e) => {
        dv.setPointerCapture(e.pointerId); document.body.classList.add('dragging');
        const r = dv.parentElement.getBoundingClientRect(), flip = dv.dataset.divider === 'chat-right';
        dv.onpointermove = (ev) => { let p = (ev.clientX - r.left) / r.width; if (flip) p = 1 - p; document.documentElement.style.setProperty('--split', Math.min(72, Math.max(26, p * 100)).toFixed(2) + '%'); };
        dv.onpointerup = dv.onpointercancel = () => { dv.onpointermove = null; document.body.classList.remove('dragging'); };
      };
      dv.ondblclick = () => document.documentElement.style.removeProperty('--split');
    });
  }

  // ---------- wiring ----------
  function init(on = {}) {
    S.on = on;
    $$('[data-icon]').forEach((e) => (e.innerHTML = icon(e.dataset.icon)));
    $$('[data-composer]').forEach((e) => (e.innerHTML = composerHTML()));
    if (AIMS.some((a) => a.id === params.aimid)) S.aim = params.aimid;
    if (params.tab && tabOf(params.tab)) S.active = params.tab;
    if (params.conv && convOf(params.conv)) S.conv = params.conv;
    renderAim(); renderTree(); renderChat(); renderTabs(); renderView(); dividers();
    document.addEventListener('click', (e) => {
      const t = e.target;
      const close = t.closest('[data-close]'); if (close && close.closest('.tab')) return closeTab(close.closest('.tab').dataset.tab);
      const tab = t.closest('.tab'); if (tab) { if (tab.dataset.tab === '__chat') { S.phoneChat = true; renderTabs(); return S.on.chat && S.on.chat(); } return activate(tab.dataset.tab, 'tab'); }
      const cv = t.closest('[data-conv]'); if (cv) return selectConv(cv.dataset.conv);
      const am = t.closest('[data-aim]'); if (am) return selectAim(am.dataset.aim);
      const op = t.closest('[data-open]'); if (op) return tabOf(op.dataset.open) ? activate(op.dataset.open, 'link') : toast('Tab was closed');
      const add = t.closest('[data-add]'); if (add) return openAdder(add);
      if (t.closest('[data-reload]')) { const f = $('.pane.on iframe'); if (f) { const s = f.getAttribute('src'); if (s) f.src = s; else f.srcdoc = f.srcdoc; } return toast('Reloaded'); }
      if (t.closest('[data-popout]')) { const a = tabOf(S.active); return a && (a.url || a.src) ? window.open(a.url || a.src, '_blank', 'noopener') : toast('Opens the file in a new tab'); }
      const cp = t.closest('[data-copyurl]'); if (cp) { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copyurl).catch(() => {}); return toast('Link copied'); }
      const sh = t.closest('[data-sheet]'); if (sh) return sheet($('#' + sh.dataset.sheet));
      if (t.closest('[data-dismiss]')) return closeOverlays();
      if (t.closest('#send')) return send();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeOverlays();
      if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'input') { e.preventDefault(); send(); }
    });
    if (params.add) openAdder($('[data-add]'));
  }
  window.AM = { init, icon, S, params, isPhone, activate, selectConv, selectAim, openAdder, closeOverlays, sheet, renderTabs, tabOf, toast };
})();
