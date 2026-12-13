// Shared behaviour for the split-view mockups (MNC-346, reworked for MNC-352): spaces and their
// optional aim line, the conversation tree, lookout's chat, panes, the add-pane picker, themes,
// rename, reorder and the divider. Each option's index.html only lays these out. Everything is
// canned data; nothing talks to a server.
// Words: a pane is one artifact open beside the chat. herdr keeps "tab" for terminals, so the UI
// never says tab. In the markup a pane's handle in the strip is .tab and its content is .pane.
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
    sliders: '<path d="M4 7h9M19 7h1M4 12h3M13 12h7M4 17h9M19 17h1"/><circle cx="16" cy="7" r="2.4"/><circle cx="10" cy="12" r="2.4"/><circle cx="16" cy="17" r="2.4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    aim: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" class="f"/>',
    gh: '<path class="f" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>',
  };
  const icon = (n, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${ICONS[n] || ''}</svg>`;
  // Full Draw, the identity from MNC-351 (public/logo/full-draw/mark.svg). It keeps its own gold in
  // every theme, with the darker cut on light ones: the same pair the favicon switches between.
  const logo = () => `<svg class="logo" viewBox="0 0 16 16" style="stroke-width:0;stroke-linecap:butt;stroke-linejoin:miter;color:var(--brand);fill:var(--brand)"><path fill="none" stroke="currentColor" stroke-width=".72" d="M4 .6L1 8L4 15.4"/><path fill-rule="evenodd" d="M3 0Q16 8 3 16Q11 8 3 0"/><path fill-rule="evenodd" d="M0 7H11L10 4.5L16 8L10 11.5L11 9H0Z"/><path fill-rule="evenodd" transform="translate(13.5 2) scale(.45)" d="M0 -4Q.6 -.6 4 0Q.6 .6 0 4Q-.6 .6 -4 0Q-.6 -.6 0 -4"/></svg>`;

  // ---------- canned data ----------
  const CONVS = [
    { id: 'root', d: 0, title: 'Faster export', kind: 'claude', state: 'working', model: 'Fable 5.2', eff: 'high' },
    { id: 'profile', d: 1, title: 'Profile export worker', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '2h' },
    { id: 'stream', d: 1, title: 'Stream the zip', kind: 'codex', state: 'done', model: 'gpt-5.5-codex', eff: 'high', ago: '41m' },
    { id: 'fetch', d: 1, title: 'Parallel image fetch', kind: 'claude', state: 'working', model: 'Fable 5.2', eff: 'high' },
    { id: 'explore', d: 2, title: 'Explore: callers of fetchImage', kind: 'sub', state: 'finished', model: 'Haiku 5.5', eff: '', ago: '6m' },
    { id: 'bench', d: 1, title: '50k benchmark', kind: 'claude', state: 'blocked', model: 'Sonnet 5.5', eff: 'medium', says: 1 },
  ];
  const al = (tab, label, small) => `<span class="alink" data-open="${tab}">${icon(tab === 'pr' ? 'link' : tab === 'plan' ? 'file' : 'code')}${label}${small ? `<small>${small}</small>` : ''}</span>`;
  const MSGS = {
    root: [
      { u: 'Exporting the 50k-image dataset should finish in under 30 s. Today it takes 2 min 10 s. Keep a status page I can watch while you work.' },
      { tg: 'Read 6 files, ran 2 commands', ic: 'search' },
      { tg: 'Opened panes status.html and plan.md', ic: 'tabs' },
      { a: `<p>Plan written. Profiling, the streaming zip and the fetch pool each run as a child conversation. I opened the status page beside you and I keep it current.</p><p>${al('status', 'status.html', 'live')}${al('plan', 'plan.md')}</p>` },
      { from: 'profile', u: 'Done. 71% of wall time is the zip buffered in memory, 22% is fetching images one at a time. Flamegraph is in bench/report.html.' },
      { a: '<p>The profile confirms the order. Spawned <strong>Stream the zip</strong> on codex and <strong>Parallel image fetch</strong> here.</p>' },
      { from: 'stream', u: 'PR #482 is open: the archive streams straight to the bucket. 50k run went from 2:10 to 0:52.' },
      { a: `<p>52 s with streaming alone. Parallel fetch should cover the rest.</p><p>${al('pr', 'PR #482', 'github.com')}</p>` },
      { said: 'The 50k benchmark is blocked: it needs a staging bucket it can write to. Which one should it use?', t: '14:02' },
      { tg: 'Editing fetch/pool.js', ic: 'edit', run: 1 },
    ],
    profile: [
      { from: 'root', u: 'Profile the export worker on the 10k fixture. Report where the wall time goes.' },
      { tg: 'Ran 4 commands', ic: 'term' },
      { a: '<p>Wall time on 10k: <strong>26.1 s</strong>.</p><ul><li>71% zip buffered in memory before upload</li><li>22% sequential image fetch</li><li>7% manifest and everything else</li></ul><p>Flamegraph written to <code>bench/report.html</code>.</p>' },
    ],
    stream: [
      { from: 'root', u: 'Replace the in-memory zip with a streaming archive piped to the bucket upload. Open a PR.' },
      { tg: 'Edited 3 files, ran the export suite', ic: 'edit' },
      { a: `<p>Opened the PR. The archive now streams; peak memory dropped from 6.1 GB to 240 MB.</p><p>${al('pr', 'PR #482', 'github.com')}</p>` },
    ],
    fetch: [
      { from: 'root', u: 'Fetch images with a bounded pool (start at 32). Keep the manifest order stable.' },
      { tg: 'Explore: callers of fetchImage', ic: 'sub' },
      { a: '<p>Three callers; only the exporter needs ordering. Building the pool behind <code>EXPORT_FETCH_POOL</code>.</p>' },
      { tg: 'Editing fetch/pool.js', ic: 'edit', run: 1 },
    ],
    explore: [
      { from: 'fetch', u: 'Find every caller of fetchImage and say which ones depend on result order.' },
      { a: '<p><code>exporter/build.js</code> depends on order. <code>thumbs/warm.js</code> and <code>search/index.js</code> do not.</p>' },
    ],
    bench: [
      { from: 'root', u: 'Run the export on the 50k dataset three times and record p50/p95 on the status page.' },
      { tg: 'Ran 2 commands', ic: 'term' },
      { said: 'Blocked: I need a staging bucket I can write to. Which one should I use?', t: '14:02' },
    ],
  };
  const PLAN = `<h1>Export under 30 s</h1>
<p>Exporting the 50k-image dataset takes <strong>2 min 10 s</strong>. The aim is <strong>under 30 s</strong> at p95, without raising worker memory.</p>
<h2>Approach</h2>
<ul><li>Profile the export worker to see where the time goes</li><li>Stream the zip to the bucket and drop the in-memory buffer</li><li>Fetch images through a bounded pool</li><li>Benchmark on the 50k dataset before the flag flips</li></ul>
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
<div class="tbl"><table><tr><th>Action</th><th>Draft</th><th>Clash</th></tr><tr><td>Accept</td><td><code>A</code></td><td></td></tr><tr><td>Reject</td><td><code>Ctrl+W</code></td><td>closes the browser tab</td></tr><tr><td>Tag</td><td><code>Ctrl+T</code></td><td>opens a browser tab</td></tr><tr><td>Next / previous</td><td><code>J</code> / <code>K</code></td><td></td></tr><tr><td>Zoom to box</td><td><code>Z</code></td><td></td></tr></table></div>
<blockquote>Open question: <code>X</code> and <code>T</code> instead of the two that clash, or keep them behind a setting.</blockquote>`;
  const RUNS = `<h1>Soak runs</h1>
<p>Seven clean nights in a row, no drift and flat memory.</p>
<div class="tbl"><table><tr><th>Night</th><th>Rows</th><th>Peak memory</th><th>Drift</th></tr><tr><td>Mon</td><td>200k</td><td>412 MB</td><td>0</td></tr><tr><td>Tue</td><td>200k</td><td>409 MB</td><td>0</td></tr><tr><td>Wed</td><td>200k</td><td>415 MB</td><td>0</td></tr></table></div>`;
  // One space, one problem. A space has a name (herdr's), an optional aim line, an optional theme,
  // its conversations, and its panes. Panes belong to the space, not to a conversation.
  const SPACES = [
    { id: 'export', name: '📦 Export', aim: 'Export 50k images in under 30 s', theme: null,
      repo: 'exporter', convs: CONVS, msgs: MSGS, files: FILES, conv: 'root', active: 'status',
      panes: [
        { id: 'status', kind: 'html', title: '📊 status', path: 'docs/aim/status.html', src: 'status.html' },
        { id: 'plan', kind: 'md', title: 'plan.md', path: 'docs/aim/plan.md', html: PLAN },
        { id: 'pr', kind: 'url', title: 'Stream zip, drop the buffer #482', url: 'https://github.com/acme/exporter/pull/482', blocked: true },
      ] },
    { id: 'review', name: '⌨️ Review', aim: 'Review 500 images without touching the mouse', theme: 'dracula',
      repo: 'labeler', conv: 'root', active: 'shortcuts',
      convs: [
        { id: 'root', d: 0, title: 'Keyboard review', kind: 'claude', state: 'blocked', model: 'Fable 5.2', eff: 'high', says: 1 },
        { id: 'map', d: 1, title: 'Shortcut map', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '1d' },
        { id: 'clash', d: 2, title: 'Explore: browser key clashes', kind: 'sub', state: 'finished', model: 'Haiku 5.5', eff: '', ago: '1d' },
      ],
      msgs: {
        root: [
          { u: 'I want to review a 500-image batch without touching the mouse. Start with a map of what the review screen can do.' },
          { tg: 'Read 9 files', ic: 'search' },
          { a: '<p><strong>Shortcut map</strong> is running as a child conversation. The key handler waits for it.</p>' },
          { from: 'map', u: 'Done. 14 actions, 9 with no key today. Draft bindings are in docs/review/shortcuts.md. Two of them clash with the browser.' },
          { a: `<p>The map is in. I need you on the two clashes before the handler gets built.</p><p><span class="alink" data-open="shortcuts">${icon('file')}shortcuts.md</span><span class="alink" data-open="figma">${icon('link')}Review screen<small>figma.com</small></span></p>` },
          { said: 'Ctrl+W (reject) and Ctrl+T (tag) belong to the browser. Use X and T instead, or keep the originals behind a setting?', t: '11:47' },
        ],
        map: [
          { from: 'root', u: 'List every action on the review screen and draft a key for each. Flag anything the browser already owns.' },
          { tg: 'Explore: browser key clashes', ic: 'sub' },
          { a: '<p>14 actions mapped. Two drafts clash: <code>Ctrl+W</code> and <code>Ctrl+T</code>. Written to <code>docs/review/shortcuts.md</code>.</p>' },
        ],
        clash: [
          { from: 'map', u: 'Which of these 14 key combos does Chrome or Safari reserve?' },
          { a: '<p><code>Ctrl+W</code> and <code>Ctrl+T</code> are reserved in both and cannot be overridden from a page.</p>' },
        ],
      },
      files: [['docs/review/', [['shortcuts.md', 'shortcuts'], ['handler.md']]], ['', [['README.md']]]],
      panes: [
        { id: 'shortcuts', kind: 'md', title: 'shortcuts.md', path: 'docs/review/shortcuts.md', html: SHORTCUTS },
        { id: 'figma', kind: 'url', title: 'Review screen', url: 'https://figma.com/design/labeler-review', blocked: true },
      ] },
    // no aim line: it is optional
    { id: 'soak', name: '🌙 Soak', aim: '', theme: 'solarized-light',
      repo: 'importer', conv: 'root', active: 'soak',
      convs: [
        { id: 'root', d: 0, title: 'Nightly soak', kind: 'claude', state: 'done', model: 'Fable 5.2', eff: 'high', ago: '1d' },
        { id: 'harness', d: 1, title: 'Soak harness', kind: 'codex', state: 'done', model: 'gpt-5.5-codex', eff: 'high', ago: '9d' },
        { id: 'leak', d: 1, title: 'Batch leak', kind: 'claude', state: 'done', model: 'Sonnet 5.5', eff: 'medium', ago: '8d' },
      ],
      msgs: {
        root: [
          { u: 'Run the nightly import on 200k rows for seven nights. I want no drift and flat memory.' },
          { from: 'leak', u: 'Fixed. The batch cursor was never closed; peak memory is flat at 410 MB now.' },
          { a: `<p>Seventh clean night. No drift, memory flat at 410 MB.</p><p><span class="alink" data-open="soak">${icon('code')}soak.html<small>live</small></span><span class="alink" data-open="runs">${icon('file')}runs.md</span></p>` },
        ],
        harness: [
          { from: 'root', u: 'Write a harness that imports the 200k fixture and records rows, peak memory and drift.' },
          { tg: 'Edited 5 files, ran the import suite', ic: 'edit' },
          { a: '<p>Harness is in <code>soak/run.js</code> and runs nightly in CI.</p>' },
        ],
        leak: [
          { from: 'root', u: 'Memory climbs about 90 MB a night. Find the leak.' },
          { tg: 'Ran 6 commands', ic: 'term' },
          { a: '<p>The batch cursor was never closed. One line, and memory is flat.</p>' },
        ],
      },
      files: [['soak/', [['soak.html', 'soak'], ['runs.md', 'runs']]], ['', [['README.md']]]],
      panes: [
        { id: 'soak', kind: 'html', title: 'soak.html', path: 'soak/soak.html', srcdoc: '' },
        { id: 'runs', kind: 'md', title: 'runs.md', path: 'soak/runs.md', html: RUNS },
      ] },
  ];
  // Colour-only themes. The window takes the current space's theme (its own, or the global one),
  // and every space in the list is drawn in its own, so colour says where you are.
  const THEMES = {
    aimeros: { name: 'Aimeros', bg: '#111216', bg2: '#0c0d10', s1: '#1a1b21', s2: '#23252d', s3: '#2c2f39', fg: '#ececf1', fg2: '#a6a9b6', fg3: '#6e717d', acc: '#8b9bff', ink: '#0d0f1a', ok: '#4ade80', warn: '#fbbf24', bad: '#f87171' },
    dracula: { name: 'Dracula', bg: '#282a36', bg2: '#21222c', s1: '#303241', s2: '#3a3c4e', s3: '#44475a', fg: '#f8f8f2', fg2: '#c3c6d6', fg3: '#7f8bb5', acc: '#bd93f9', ink: '#1b1c25', ok: '#50fa7b', warn: '#ffb86c', bad: '#ff5555' },
    nord: { name: 'Nord', bg: '#2e3440', bg2: '#272c36', s1: '#353c4a', s2: '#3b4252', s3: '#4c566a', fg: '#eceff4', fg2: '#c5cddb', fg3: '#8591a8', acc: '#88c0d0', ink: '#1f242d', ok: '#a3be8c', warn: '#ebcb8b', bad: '#bf616a' },
    'tokyo-night': { name: 'Tokyo Night', bg: '#1a1b26', bg2: '#16161e', s1: '#1f2335', s2: '#24283b', s3: '#343a55', fg: '#c0caf5', fg2: '#a9b1d6', fg3: '#636da6', acc: '#7aa2f7', ink: '#15161e', ok: '#9ece6a', warn: '#e0af68', bad: '#f7768e' },
    'catppuccin-mocha': { name: 'Catppuccin Mocha', bg: '#1e1e2e', bg2: '#181825', s1: '#26273a', s2: '#313244', s3: '#45475a', fg: '#cdd6f4', fg2: '#a6adc8', fg3: '#7f849c', acc: '#f5c2e7', ink: '#1e1e2e', ok: '#a6e3a1', warn: '#f9e2af', bad: '#f38ba8' },
    'gruvbox-dark': { name: 'Gruvbox Dark', bg: '#282828', bg2: '#1d2021', s1: '#32302f', s2: '#3c3836', s3: '#504945', fg: '#ebdbb2', fg2: '#d5c4a1', fg3: '#928374', acc: '#fe8019', ink: '#1d2021', ok: '#b8bb26', warn: '#fabd2f', bad: '#fb4934' },
    'one-dark': { name: 'One Dark', bg: '#282c34', bg2: '#21252b', s1: '#2c313a', s2: '#353b45', s3: '#3e4451', fg: '#dcdfe4', fg2: '#abb2bf', fg3: '#737a88', acc: '#61afef', ink: '#1b1f25', ok: '#98c379', warn: '#e5c07b', bad: '#e06c75' },
    monokai: { name: 'Monokai', bg: '#272822', bg2: '#1e1f1c', s1: '#2f302a', s2: '#3e3d32', s3: '#49483e', fg: '#f8f8f2', fg2: '#cfcfc2', fg3: '#8f8b76', acc: '#66d9ef', ink: '#1e1f1c', ok: '#a6e22e', warn: '#e6db74', bad: '#f92672' },
    'solarized-dark': { name: 'Solarized Dark', bg: '#002b36', bg2: '#00212b', s1: '#073642', s2: '#0b4554', s3: '#1b5868', fg: '#eee8d5', fg2: '#93a1a1', fg3: '#657b83', acc: '#2aa198', ink: '#002b36', ok: '#859900', warn: '#b58900', bad: '#dc322f' },
    'solarized-light': { name: 'Solarized Light', light: 1, bg: '#fdf6e3', bg2: '#f4edd9', s1: '#eee8d5', s2: '#e6dfca', s3: '#d6ceb7', fg: '#073642', fg2: '#586e75', fg3: '#8a9a9c', acc: '#268bd2', ink: '#ffffff', ok: '#859900', warn: '#b58900', bad: '#dc322f' },
    'github-light': { name: 'GitHub Light', light: 1, bg: '#ffffff', bg2: '#f6f8fa', s1: '#f3f5f7', s2: '#eaeef2', s3: '#d0d7de', fg: '#1f2328', fg2: '#59636e', fg3: '#8c959f', acc: '#0969da', ink: '#ffffff', ok: '#1a7f37', warn: '#9a6700', bad: '#d1242f' },
  };
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  // every colour token the stylesheet reads, as one inline style: on :root it themes the window, on a row it themes that row
  const themeVars = (k) => { const t = THEMES[k], l = t.light; return `--bg:${t.bg};--bg-2:${t.bg2};--surface:${t.s1};--surface-2:${t.s2};--surface-3:${t.s3};--fg:${t.fg};--fg-2:${t.fg2};--fg-3:${t.fg3};--hi:${l ? '#000' : '#fff'};--acc:${t.acc};--acc-ink:${t.ink};--acc-soft:${rgba(t.acc, 0.14)};--acc-line:${rgba(t.acc, 0.45)};--ok:${t.ok};--warn:${t.warn};--bad:${t.bad};--brand:${l ? '#996114' : '#f3bf60'};--line:${l ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.07)'};--line-2:${l ? 'rgba(0,0,0,.17)' : 'rgba(255,255,255,.12)'};color-scheme:${l ? 'light' : 'dark'}`; };

  // Hosts known to send X-Frame-Options / frame-ancestors. The real build asks the server to
  // check the response headers; the mock only needs to show both outcomes.
  const BLOCKED = /(^|\.)(github\.com|google\.com|notion\.so|linear\.app|x\.com|twitter\.com|facebook\.com|slack\.com|atlassian\.net|figma\.com|youtube\.com|stackoverflow\.com)$/;

  // panes, the active pane and the open conversation belong to the current space, so each space
  // comes back the way you left it. theme is the global one; a space may carry its own.
  const S = {
    space: 'export', theme: 'aimeros', scope: 'global', on: {}, n: 0,
    get panes() { return space().panes; },
    get active() { return space().active; }, set active(v) { space().active = v; },
    get conv() { return space().conv; }, set conv(v) { space().conv = v; },
  };
  const space = () => SPACES.find((a) => a.id === S.space);
  const themeOf = (sp) => sp.theme || S.theme;
  const params = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const isPhone = () => matchMedia('(max-width: 899px)').matches;
  const paneOf = (id) => S.panes.find((t) => t.id === id);
  const convOf = (id) => space().convs.find((c) => c.id === id);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function toast(text) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = text; document.body.appendChild(d); setTimeout(() => d.remove(), 1600); }

  // ---------- the space and its aim ----------
  // A leading emoji in a name becomes the space's glyph; without one it is the first letter.
  const EMO = /^((?:\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]{2})(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*)\s*/u;
  const glyph = (name) => { const m = name.match(EMO); return m ? m[1] : (name.trim()[0] || '·').toUpperCase(); };
  const label = (name) => { const m = name.match(EMO); return (m && name.slice(m[0].length).trim()) || name; };
  // aimeros keeps no status of its own: a space reads as blocked or working when herdr says one of its conversations is
  const stateOf = (sp) => (sp.convs.some((c) => c.state === 'blocked') ? 'blocked' : sp.convs.some((c) => c.state === 'working') ? 'working' : 'idle');
  const pill = (sp) => { const st = stateOf(sp); return st === 'idle' ? '' : `<span class="stl ${st}">${st}</span>`; };
  const tile = (sp, size = 30, themed) => `<span class="stile" style="--sz:${size}px;${themed ? themeVars(themeOf(sp)) : ''}"><span class="sg">${esc(glyph(sp.name))}</span><i class="sd ${stateOf(sp)}"></i></span>`;
  // One row per space, drawn in that space's theme: glyph, name, the aim line if it has one. Tapping it switches.
  const spaceRow = (x, rid = true) => `<div class="sprow ${stateOf(x)} ${x.id === S.space ? 'cur' : ''}" role="button" tabindex="0" data-space="${x.id}" ${rid ? `data-rid="${x.id}"` : ''} data-rn style="${themeVars(themeOf(x))}">${tile(x, 30)}<div class="grow"><div class="at" data-rename="space:${x.id}">${esc(label(x.name))}</div>${x.aim ? `<div class="as">${esc(x.aim)}</div>` : ''}</div>${pill(x)}</div>`;
  // The same space as a tile with its name under it, for a rail or a strip.
  const spaceTile = (x, size) => `<div class="tilebtn ${stateOf(x)} ${x.id === S.space ? 'cur' : ''}" role="button" tabindex="0" data-space="${x.id}" data-rid="${x.id}" data-rn title="${esc(x.name)}${x.aim ? ' · ' + esc(x.aim) : ''}">${tile(x, size, true)}<span class="ak" data-rename="space:${x.id}">${esc(label(x.name))}</span></div>`;
  const agentIcon = (c, dot = true) => `<span class="aicon ${c.kind}">${icon(c.kind === 'codex' ? 'codex' : c.kind === 'sub' ? 'sub' : 'agent')}${dot ? `<span class="sd ${c.state}"></span>` : ''}</span>`;
  const right = (c) => (c.says ? `<span class="badge">${c.says}</span>` : '') + (c.state === 'working' ? '<span class="pulse"><i></i><i></i><i></i></span>' : c.state === 'blocked' ? '<span class="stl blocked">blocked</span>' : `<span>${c.ago || ''}</span>`);
  function applyTheme() {
    const k = themeOf(space()), r = document.documentElement;
    themeVars(k).split(';').forEach((d) => { const i = d.indexOf(':'); r.style.setProperty(d.slice(0, i), d.slice(i + 1)); });
    const m = $('meta[name="theme-color"]'); if (m) m.content = THEMES[k].bg;
  }
  function renderSpace() {
    const sp = space(); applyTheme();
    // the tile already shows the emoji, so the name beside it drops it; renaming edits the whole name
    $$('[data-space-name]').forEach((e) => { e.textContent = label(sp.name); e.dataset.rename = 'space:' + sp.id; });
    $$('[data-space-tile]').forEach((e) => (e.innerHTML = tile(sp, +e.dataset.spaceTile || 30)));
    // the aim is one optional line; with none, the slot offers to add one
    $$('[data-aim-line]').forEach((e) => { e.textContent = sp.aim || 'Add an aim'; e.classList.toggle('empty', !sp.aim); e.dataset.rename = 'aim'; });
    $$('[data-space-status]').forEach((e) => (e.innerHTML = pill(sp)));
    $$('[data-logo]').forEach((e) => (e.innerHTML = logo()));
    $$('[data-spaces]').forEach((e) => { e.dataset.reorder = 'spaces'; e.innerHTML = SPACES.map((x) => (e.dataset.spaces === 'tiles' ? spaceTile(x, +e.dataset.size || 34) : spaceRow(x))).join(''); });
  }
  function renderTree() {
    const sp = space();
    $$('[data-tree]').forEach((el) => {
      if (el.dataset.tree === 'strip') {
        el.innerHTML = sp.convs.map((c, i) => `${i === 1 ? `<span class="sep">${icon('chev')}</span>` : ''}<span class="chip ${c.kind === 'sub' ? 'subc' : ''} ${c.id === S.conv ? 'sel' : ''}" data-conv="${c.id}" data-rn>${c.kind === 'sub' ? icon('sub') : `<span class="sd dot ${c.state}"></span>`}<span data-rename="conv:${c.id}">${esc(c.title)}</span>${c.says ? `<span class="badge">${c.says}</span>` : ''}</span>`).join('');
        return;
      }
      const kids = `<div class="kids" data-nodrag>${sp.convs.map((c) => `<div class="crow ${c.d ? '' : 'root'} ${c.id === S.conv ? 'sel' : ''}" data-conv="${c.id}" data-rn style="--d:${c.d}">${agentIcon(c)}<span class="ct" data-rename="conv:${c.id}">${esc(c.title)}</span><span class="cr">${right(c)}</span></div>`).join('')}</div>`;
      // "kids" renders only the current space's conversations; "tree" renders every space with the current one open
      if (el.dataset.tree === 'kids') { el.innerHTML = kids; return; }
      el.dataset.reorder = 'spaces';
      el.innerHTML = SPACES.map((a) => `<div class="spblk ${a.id === S.space ? 'cur' : ''}" data-rid="${a.id}">${spaceRow(a, false)}${a.id === S.space ? kids : ''}</div>`).join('');
    });
  }

  // ---------- chat ----------
  function msgHTML(m) {
    if (m.tg) return `<div class="tg">${icon(m.ic || 'tool')}<span>${esc(m.tg)}</span>${m.run ? '<span class="run"></span>' : ''}${icon('chev', 'chev')}</div>`;
    if (m.said) return `<div class="said"><div class="sl">Said<time>${m.t}</time></div><div class="a"><p>${esc(m.said)}</p></div></div>`;
    if (m.u) return `<div class="u ${m.from ? 'agentmsg' : ''}">${m.from ? `<div class="from">from <b>${esc((convOf(m.from) || {}).title || m.from)}</b></div>` : ''}<div class="bubble">${esc(m.u)}</div></div>`;
    return `<div class="a">${m.a}</div>`;
  }
  function renderChat(stick = true) {
    const c = convOf(S.conv);
    const box = $('#msgs'); if (!box) return;
    const msgs = space().msgs[c.id], sp = space();
    box.innerHTML = msgs.map(msgHTML).join('');
    const w = $('#working'); if (w) w.hidden = c.state !== 'working';
    $$('[data-conv-title]').forEach((e) => { e.textContent = c.title; if (!e.closest('button, [role="button"]')) e.dataset.rename = 'conv:' + c.id; });
    $$('[data-conv-aim]').forEach((e) => (e.textContent = c.title + (sp.aim ? ' · ' + sp.aim : '')));
    $$('[data-conv-sub]').forEach((e) => (e.textContent = !c.d ? 'started by you' : `${c.kind === 'sub' ? 'subagent' : 'child'} of ${parentOf(c).title}`));
    $$('[data-conv-icon]').forEach((e) => (e.innerHTML = agentIcon(c)));
    $$('[data-conv-last]').forEach((e) => { const l = [...msgs].reverse().find((m) => m.said || m.a || m.u); e.textContent = l.said || l.u || l.a.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); });
    const chip = $('.mchip'); if (chip) chip.innerHTML = `${icon(c.kind === 'codex' ? 'codex' : 'agent')}<span>${esc(c.model)}</span>${c.eff ? `<span class="eff">· ${c.eff}</span>` : ''}`;
    const sc = $('.scroller'); if (sc && stick) sc.scrollTop = sc.scrollHeight;
  }
  const parentOf = (c) => { const cs = space().convs; for (let i = cs.indexOf(c) - 1; i >= 0; i--) if (cs[i].d < c.d) return cs[i]; return cs[0]; };
  function renderAll() { renderSpace(); renderTree(); renderChat(false); renderPanes(); renderView(); drawSettings(); }
  function selectSpace(id) {
    if (id !== S.space) { S.space = id; renderSpace(); renderTree(); renderChat(); renderPanes(); renderView(); drawSettings(); }
    S.on.space && S.on.space(id);
  }
  function selectConv(id) { S.conv = id; renderTree(); renderChat(); S.on.conv && S.on.conv(id); }
  const composerHTML = () => `<div class="card"><textarea id="input" rows="1" placeholder="Message…" enterkeyhint="send" autocomplete="off"></textarea>
    <div class="crowc"><button class="ib sm" aria-label="Attach">${icon('plus')}</button><button class="ib sm" aria-label="Record voice">${icon('mic')}</button><span class="grow"></span><span class="mchip"></span>
    <svg class="ctx" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" class="track"/><circle cx="12" cy="12" r="8" class="val" transform="rotate(-90 12 12)"/></svg><button class="sendb" id="send" aria-label="Send">${icon('up')}</button></div></div>`;
  // Agents drive the screen as freely as you do: a canned reply opens a pane, the next switches
  // you to another, the next closes the one it opened.
  function agentAct(sp) {
    const n = (sp.acts = (sp.acts || 0) + 1), mine = sp.panes.find((p) => p.byAgent);
    const free = sp.files.flatMap(([dir, fs]) => fs.map(([name, known]) => ({ dir, name, known }))).filter((f) => !sp.panes.some((p) => p.path === f.dir + f.name));
    if (n % 3 === 1 && free.length) { const f = free[0]; openFile(f.dir, f.name, f.known, 'agent'); paneOf(S.active).byAgent = true; return [`Opened pane ${f.name}`, `<p>I opened <code>${esc(f.dir + f.name)}</code> beside you.</p>`]; }
    if (n % 3 === 2 && sp.panes.length > 1) { const nx = sp.panes[(sp.panes.findIndex((p) => p.id === sp.active) + 1) % sp.panes.length]; activate(nx.id, 'agent'); return [`Switched to pane ${nx.title}`, `<p>I switched you to <strong>${esc(nx.title)}</strong>.</p>`]; }
    if (mine) { closePane(mine.id, 'agent'); return [`Closed pane ${mine.title}`, `<p>I closed <strong>${esc(mine.title)}</strong>. Say so if you want it back.</p>`]; }
    return [null, '<p>On it.</p>'];
  }
  function send() {
    const i = $('#input'), text = i.value.trim(); if (!text) return;
    const sp = space(), log = sp.msgs[S.conv]; log.push({ u: text }); i.value = ''; renderChat();
    setTimeout(() => {
      const here = space() === sp, [did, said] = here ? agentAct(sp) : [null, '<p>On it.</p>'];
      if (did) { log.push({ tg: did, ic: 'tabs' }); toast(did); }
      log.push({ a: said }); if (here && sp.msgs[S.conv] === log) renderChat();
    }, 900);
  }

  // ---------- panes ----------
  const favicon = (t) => (host(t.url) === 'github.com' ? icon('gh') : `<img src="https://icons.duckduckgo.com/ip3/${esc(host(t.url))}.ico" alt="" onerror="this.outerHTML=AM.icon('globe')">`);
  const tabIcon = (t) => (t.kind === 'url' ? favicon(t) : icon(t.kind === 'html' ? 'code' : 'file'));
  const source = (t) => (t.kind === 'url' ? host(t.url) : `${space().repo}/${t.path}`);
  function renderPanes() {
    $$('[data-tabs]').forEach((el) => {
      el.dataset.reorder = 'panes';
      // On the phone, option B treats the chat as the first handle of the same strip.
      const chat = el.hasAttribute('data-chat-tab') ? `<div class="tab chatt ${S.phoneChat ? 'on' : ''}" data-tab="__chat"><span class="ti">${icon('chat')}</span><span class="tt">Chat</span></div>` : '';
      el.innerHTML = chat + S.panes.map((t) => `<div class="tab ${t.id === S.active && !(chat && S.phoneChat) ? 'on' : ''}" data-tab="${t.id}" data-rid="${t.id}" data-rn role="tab" title="${esc(source(t))}"><span class="ti ${t.kind}">${tabIcon(t)}</span><span class="tt" data-rename="pane:${t.id}">${esc(t.title)}</span><span class="ts">${esc(source(t))}</span><button class="tx" data-close aria-label="Close pane">${icon('x')}</button></div>`).join('');
      const on = $('.tab.on', el); if (on && el.scrollWidth > el.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    $$('[data-pane-count]').forEach((e) => (e.textContent = S.panes.length));
    $$('[data-pane-title]').forEach((e) => { const t = paneOf(S.active); e.textContent = t ? t.title : 'No pane'; });
    $$('[data-pane-icon]').forEach((e) => { const t = paneOf(S.active); e.className = 'ti ' + (t ? t.kind : ''); e.innerHTML = t ? tabIcon(t) : ''; });
  }
  function paneHTML(t) {
    if (t.kind === 'md') return `<div class="doc a">${t.html}</div>`;
    if (t.kind === 'html') return t.src ? `<iframe src="${esc(t.src)}" title="${esc(t.title)}" sandbox="allow-scripts allow-forms allow-popups"></iframe>` : `<iframe srcdoc="${esc(t.srcdoc)}" title="${esc(t.title)}" sandbox="allow-scripts"></iframe>`;
    if (!t.blocked) return `<iframe src="${esc(t.url)}" title="${esc(t.title)}" referrerpolicy="no-referrer"></iframe>`;
    return `<div class="bcard"><div class="fav">${favicon(t).replace(/onerror="[^"]*"/, `onerror="this.replaceWith('${esc(host(t.url)[0].toUpperCase())}')"`)}</div><h3>${esc(t.title)}</h3><div class="burl">${esc(t.url.replace(/^https?:\/\//, ''))}</div>
      <div class="why">${icon('shield')}${esc(host(t.url))} blocks embedding</div>
      <div class="acts"><a class="btn primary" href="${esc(t.url)}" target="_blank" rel="noopener">Open in browser${icon('ext')}</a><button class="btn" data-copyurl="${esc(t.url)}">${icon('copy')}Copy link</button></div></div>`;
  }
  // One DOM node per pane, kept alive across switches, so an interactive page keeps its state.
  function renderView() {
    const view = $('#view'); if (!view) return;
    // panes of the other spaces stay in the DOM too, parked, so switching spaces loses nothing
    $$('.pane', view).forEach((p) => { if (!SPACES.some((a) => a.panes.some((t) => t.id === p.dataset.pane))) p.remove(); else p.classList.toggle('off', !paneOf(p.dataset.pane)); });
    S.panes.forEach((t, i) => {
      let p = $(`.pane[data-pane="${t.id}"]`, view);
      if (!p) { p = document.createElement('div'); p.className = `pane ${t.kind === 'url' && t.blocked ? 'blocked' : t.kind}`; p.dataset.pane = t.id; p.innerHTML = paneHTML(t); view.appendChild(p); }
      // a reorder moves the pane with CSS order, never in the DOM: moving an iframe reloads it
      p.classList.toggle('on', t.id === S.active); p.classList.remove('off'); p.style.order = i + 1;
    });
    const t = paneOf(S.active);
    $$('[data-addr]').forEach((el) => {
      el.innerHTML = t ? `<div class="src">${icon(t.kind === 'url' ? 'globe' : 'folder')}<span>${t.kind === 'url' ? esc(t.url.replace(/^https?:\/\//, '')) : `<b>${space().repo}/</b>${esc(t.path)}`}</span>${t.kind === 'url' ? '' : '<span class="live">live</span>'}</div>
        <button class="ib sm" data-reload aria-label="Reload">${icon('reload')}</button><button class="ib sm" data-popout aria-label="Open in browser">${icon('ext')}</button>` : '';
    });
  }
  // why: 'tab' (you picked it), 'link', 'add', 'close', or 'agent' (an agent did it; the phone layouts leave you where you are)
  function activate(id, why) { S.active = id; if (why !== 'agent') S.phoneChat = false; renderPanes(); renderView(); S.on.pane && S.on.pane(id, why); }
  function closePane(id, why = 'close') {
    const i = S.panes.findIndex((t) => t.id === id); S.panes.splice(i, 1);
    if (S.active === id) S.active = (S.panes[i] || S.panes[i - 1] || {}).id;
    renderPanes(); renderView(); S.on.pane && S.on.pane(S.active, why === 'agent' ? 'agent' : 'close');
  }
  const miniPage = (title) => `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:32px;background:#0f1115;color:#e7e9ee;font:15px/1.5 system-ui}h1{font-size:22px;margin:0 0 18px}.b{display:flex;align-items:flex-end;gap:10px;height:220px}.b i{flex:1;background:#34d399;border-radius:6px 6px 0 0;opacity:.85;cursor:pointer}.b i:hover{opacity:1}p{color:#8b90a0}</style><h1>${title}</h1><div class=b>${[92, 71, 55, 38, 30, 26, 22].map((h) => `<i style="height:${h}%"></i>`).join('')}</div><p id=o>Click a bar.</p><script>document.querySelectorAll('i').forEach((b,i)=>b.onclick=()=>o.textContent='Run '+(i+1)+': '+b.style.height.replace('%','')+' s')<\/script>`;
  SPACES[2].panes[0].srcdoc = miniPage('Nightly import soak');
  function openFile(dir, name, known, why = 'add') {
    if (known && paneOf(known)) return activate(known, why);
    const path = dir + name, ex = S.panes.find((t) => t.path === path); if (ex) return activate(ex.id, why);
    const id = 't' + (++S.n), md = name.endsWith('.md');
    S.panes.push(md ? { id, kind: 'md', title: name, path, html: `<h1>${esc(name.replace('.md', ''))}</h1><p>Rendered from <code>${esc(path)}</code> in the <strong>${space().repo}</strong> repo. It reloads when the file changes on disk.</p>` } : { id, kind: 'html', title: name, path, srcdoc: miniPage(name) });
    activate(id, why);
  }
  function openURL(raw) {
    let u = raw.trim(); if (!u) return; if (!/^https?:\/\//.test(u)) u = 'https://' + u;
    const h = host(u); if (!h) return toast('Not a URL');
    const id = 't' + (++S.n);
    S.panes.push({ id, kind: 'url', title: h + (new URL(u).pathname.length > 1 ? new URL(u).pathname : ''), url: u, blocked: BLOCKED.test(h) });
    activate(id, 'add');
  }

  // ---------- add-pane picker ----------
  function scrim(onClose, clear) { const s = document.createElement('div'); s.id = 'scrim'; if (clear) s.className = 'clear'; s.onclick = onClose; document.body.appendChild(s); return s; }
  function closeOverlays() { $$('#scrim, #adder, .msheet.dyn').forEach((e) => e.remove()); $$('.msheet:not(.dyn)').forEach((e) => (e.hidden = true)); }
  function openAdder(anchor) {
    closeOverlays(); scrim(closeOverlays, !isPhone());
    const d = document.createElement('div'); d.id = 'adder';
    const list = (q) => space().files.map(([dir, fs]) => { const hit = fs.filter(([n]) => (dir + n).toLowerCase().includes(q)); return hit.length ? `<div class="dir">${icon('folder')}${space().repo}/${dir}</div>${hit.map(([n, known]) => `<button class="file ${n.endsWith('.html') ? 'html' : ''} ${known && paneOf(known) ? 'open' : ''}" data-dir="${dir}" data-name="${n}" data-known="${known || ''}">${icon(n.endsWith('.html') ? 'code' : 'file')}${n}<small>${known && paneOf(known) ? 'open' : n.endsWith('.html') ? 'live html' : 'markdown'}</small></button>`).join('')}` : ''; }).join('') || '<div class="dir">No files match.</div>';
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

  // ---------- settings: themes ----------
  // One global theme, and an optional one per space. The scrim is clear so the recolour shows behind the panel.
  function openSettings(scope) {
    closeOverlays(); scrim(closeOverlays, true);
    const d = document.createElement('div'); d.id = 'settings'; d.className = 'msheet dyn';
    document.body.appendChild(d); S.scope = scope === 'space' ? 'space' : 'global'; drawSettings();
  }
  function drawSettings() {
    const d = $('#settings'); if (!d) return;
    const sp = space(), sc = S.scope, cur = sc === 'global' ? S.theme : sp.theme, top = $('.themes', d) ? $('.mb', d).scrollTop : 0;
    const card = (k, name, on) => `<button class="th ${on ? 'on' : ''}" data-theme="${k}" style="${themeVars(k || S.theme)}"><span class="pv"><i></i><i></i><i></i></span><span class="tn">${name}</span>${icon('check', 'ck')}</button>`;
    d.innerHTML = `<div class="grab"></div><div class="mh"><span class="grow">Settings</span><button class="ib sm" data-dismiss aria-label="Close">${icon('x')}</button></div>
      <div class="mb"><div class="sec">Theme</div>
      <div class="seg"><button data-scope="global" class="${sc === 'global' ? 'on' : ''}">Global</button><button data-scope="space" class="${sc === 'space' ? 'on' : ''}">${esc(sp.name)}</button></div>
      <div class="themes">${sc === 'space' ? card('', 'Same as global', !cur) : ''}${Object.keys(THEMES).map((k) => card(k, THEMES[k].name, cur === k)).join('')}</div></div>`;
    $('.mb', d).scrollTop = top;
  }
  function setTheme(k) {
    if (S.scope === 'global') S.theme = k; else space().theme = k || null;
    renderSpace(); renderTree(); drawSettings();
  }

  // ---------- rename ----------
  // Names take any text, emoji included. Where the new value goes follows who owns the thing:
  // spaces and conversations are herdr's, the aim line and panes are aimeros's.
  function renameTarget(key) {
    const [k, id] = key.split(':');
    if (k === 'space') { const x = SPACES.find((a) => a.id === id); return { get: () => x.name, set: (v) => v && (x.name = v), to: 'to herdr' }; }
    if (k === 'pane') { const x = paneOf(id); return { get: () => x.title, set: (v) => v && (x.title = v), to: 'in aimeros' }; }
    if (k === 'conv') { const x = convOf(id); return { get: () => x.title, set: (v) => v && (x.title = v), to: 'to herdr' }; }
    return { get: () => space().aim, set: (v) => (space().aim = v), to: 'in aimeros' };
  }
  function startRename(el, how) {
    if (!el || !el.isConnected || el.classList.contains('editing')) return;
    const tg = renameTarget(el.dataset.rename), old = tg.get();
    // a tile's name is too small to type in, and its strip clips: lift the field out beside the tile
    if (el.matches('.tilebtn .ak')) { const r = el.parentElement.getBoundingClientRect(), side = r.left < 80 && !isPhone(); el.style.cssText = `position:fixed;left:${Math.max(6, side ? r.right + 6 : r.left)}px;top:${side ? r.top + 8 : r.bottom + 4}px`; }
    el.textContent = old; el.classList.remove('empty'); el.classList.add('editing');
    S.on.rename && S.on.rename(el, how);
    el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.spellcheck = false; el.focus();
    const r = document.createRange(); r.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = el.textContent.replace(/\s+/g, ' ').trim();
      // some names sit in elements that outlive a render, so the field has to be taken back off them
      el.classList.remove('editing'); el.removeAttribute('contenteditable'); el.onkeydown = el.onblur = el.onclick = el.ondblclick = null; el.blur();
      if (save && v !== old) { tg.set(v); if (tg.get() !== old) toast('Saved ' + tg.to); }
      renderAll(); S.on.order && S.on.order('rename');
    };
    el.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); };
    el.onblur = () => finish(true);
    el.onclick = el.ondblclick = (e) => e.stopPropagation();
  }
  const renameEl = (t) => { const el = t.closest('[data-rename]'); if (el) return el; const row = t.closest('[data-rn]'); return row && $('[data-rename]', row); };

  // ---------- press: reorder and rename ----------
  // Mouse: drag an item to reorder it, double-click a name to rename it.
  // Touch: hold an item until it lifts, then drag to reorder it or let go to rename it.
  let press = null, swallow = 0;
  function endPress(commit) {
    const p = press; press = null; if (!p) return;
    clearTimeout(p.timer); document.body.classList.remove('reordering');
    (p.item || p.ren) && (p.item || p.ren).classList.remove('lift', 'drag');
    if (!p.drag) return;
    swallow = Date.now();
    if (commit) {
      const ids = $$(':scope > [data-rid]', p.cont).map((c) => c.dataset.rid), list = p.cont.dataset.reorder === 'spaces' ? SPACES : S.panes;
      const moved = ids.some((id, i) => list[i].id !== id);
      list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      if (moved) toast(list === SPACES ? 'Order saved to herdr' : 'Order saved in aimeros');
    }
    renderAll(); S.on.order && S.on.order(p.cont.dataset.reorder);
  }
  function pressWiring() {
    document.addEventListener('pointerdown', (e) => {
      if (press) endPress(false);
      if (e.button || e.target.closest('.editing, [data-close], input, textarea')) return;
      let item = e.target.closest('[data-rid]');
      if (item && (!item.parentElement.dataset.reorder || e.target.closest('[data-nodrag]'))) item = null;
      const ren = renameEl(e.target); if (!item && !ren) return;
      const touch = e.pointerType !== 'mouse';
      press = { item, cont: item && item.parentElement, ren, x: e.clientX, y: e.clientY, touch, lifted: !touch };
      if (touch) press.timer = setTimeout(() => { if (!press) return; press.lifted = true; (item || ren).classList.add('lift'); navigator.vibrate && navigator.vibrate(8); }, 380);
    });
    document.addEventListener('pointermove', (e) => {
      const p = press; if (!p) return;
      const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6;
      if (!p.lifted) { if (far) endPress(false); return; }
      if (!p.drag && far && p.item) { p.drag = true; p.item.classList.add('drag'); document.body.classList.add('reordering'); const k = $$(':scope > [data-rid]', p.cont).map((c) => c.getBoundingClientRect()); p.horiz = k.length > 1 && Math.abs(k[1].left - k[0].left) > Math.abs(k[1].top - k[0].top); }
      if (!p.drag) return;
      // the slot is the number of siblings whose middle the pointer has passed
      const sibs = $$(':scope > [data-rid]', p.cont).filter((c) => c !== p.item), at = p.horiz ? e.clientX : e.clientY;
      const ref = sibs[sibs.filter((c) => { const r = c.getBoundingClientRect(); return (p.horiz ? r.left + r.width / 2 : r.top + r.height / 2) < at; }).length] || null;
      if (ref ? p.item.nextElementSibling !== ref : p.cont.lastElementChild !== p.item) p.cont.insertBefore(p.item, ref);
    });
    document.addEventListener('pointerup', () => {
      const p = press; if (!p) return;
      if (!p.drag && p.touch && p.lifted && p.ren) { swallow = Date.now(); endPress(false); return startRename(p.ren); }
      endPress(true);
    });
    document.addEventListener('pointercancel', () => endPress(false));
    // once an item has lifted, the page under the finger must not scroll
    document.addEventListener('touchmove', (e) => { if (press && press.touch && press.lifted) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (press && press.touch) e.preventDefault(); });
    document.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('[data-rid]')) e.preventDefault(); });
    // The click that ends a drag or a hold is not a click on the item. And a double-click is read
    // here, from two clicks, because the first click may redraw the row and then no dblclick fires.
    let last = { t: 0, x: 0, y: 0 };
    document.addEventListener('click', (e) => {
      if (Date.now() - swallow < 150) { e.stopPropagation(); e.preventDefault(); return; }
      const now = Date.now(), dbl = now - last.t < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 8;
      last = { t: dbl ? 0 : now, x: e.clientX, y: e.clientY };
      const el = dbl && e.target.closest && !e.target.closest('[data-close], .editing, input, textarea') && renameEl(e.target);
      if (el) { e.stopPropagation(); e.preventDefault(); startRename(el, 'dbl'); }
    }, true);
  }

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
    const want = params.space || params.aimid; if (SPACES.some((a) => a.id === want)) S.space = want;
    if (THEMES[params.theme]) S.theme = params.theme;
    const pn = params.pane || params.tab; if (pn && paneOf(pn)) S.active = pn;
    if (params.conv && convOf(params.conv)) S.conv = params.conv;
    renderSpace(); renderTree(); renderChat(); renderPanes(); renderView(); dividers(); pressWiring();
    document.addEventListener('click', (e) => {
      const t = e.target;
      const close = t.closest('[data-close]'); if (close && close.closest('.tab')) return closePane(close.closest('.tab').dataset.tab);
      const tab = t.closest('.tab'); if (tab) { if (tab.dataset.tab === '__chat') { S.phoneChat = true; renderPanes(); return S.on.chat && S.on.chat(); } return activate(tab.dataset.tab, 'tab'); }
      const add1 = t.closest('[data-aim-line].empty'); if (add1) return startRename(add1);
      const cv = t.closest('[data-conv]'); if (cv) return selectConv(cv.dataset.conv);
      const th = t.closest('.th[data-theme]'); if (th) return setTheme(th.dataset.theme);
      const sc = t.closest('[data-scope]'); if (sc) { S.scope = sc.dataset.scope; return drawSettings(); }
      const am = t.closest('[data-space]'); if (am) return selectSpace(am.dataset.space);
      const op = t.closest('[data-open]'); if (op) return paneOf(op.dataset.open) ? activate(op.dataset.open, 'link') : toast('Pane was closed');
      const add = t.closest('[data-add]'); if (add) return openAdder(add);
      if (t.closest('[data-settings]')) return openSettings();
      if (t.closest('[data-reload]')) { const f = $('.pane.on iframe'); if (f) { const s = f.getAttribute('src'); if (s) f.src = s; else f.srcdoc = f.srcdoc; } return toast('Reloaded'); }
      if (t.closest('[data-popout]')) { const a = paneOf(S.active); return a && (a.url || a.src) ? window.open(a.url || a.src, '_blank', 'noopener') : toast('Opens the file in the browser'); }
      const cp = t.closest('[data-copyurl]'); if (cp) { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copyurl).catch(() => {}); return toast('Link copied'); }
      const sh = t.closest('[data-sheet]'); if (sh) return sheet($('#' + sh.dataset.sheet));
      if (t.closest('[data-dismiss]')) return closeOverlays();
      if (t.closest('#send')) return send();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeOverlays();
      if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'input') { e.preventDefault(); send(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); }
    });
    if (params.add) openAdder($('[data-add]'));
    if (params.settings) openSettings(params.settings);
  }
  window.AM = { init, icon, S, params, isPhone, activate, selectConv, selectSpace, openAdder, openSettings, closeOverlays, sheet, renderPanes, paneOf, toast };
})();
