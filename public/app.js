// lookout frontend: vanilla JS, no build.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AGENTS = ['claude-code', 'codex'];
let terminals = [];
let cur = null; // {t, mode}
let chat = { t: null, items: new Map(), says: [] };

// iOS: keep the layout inside the visual viewport so the keyboard never hides the composer.
function fitViewport() { document.documentElement.style.setProperty('--h', (window.visualViewport ? visualViewport.height : innerHeight) + 'px'); }
(window.visualViewport || window).addEventListener('resize', fitViewport);
fitViewport();

// ---- live socket ----
let ws;
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live');
  ws.onopen = () => { $('#conn').classList.add('on'); if (cur && cur.mode === 'chat') ws.send(JSON.stringify({ type: 'watch', t: cur.t })); };
  ws.onclose = () => { $('#conn').classList.remove('on'); setTimeout(connect, 1500); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'terminals') { const first = !terminals.length; terminals = m.terminals; if (first) route(); else { renderList(); renderHeader(); } }
    else if (m.type === 'chat' && cur && m.t === cur.t) loadChat(m);
    else if (m.type === 'items' && cur && m.t === cur.t) { m.items.forEach(upsertItem); }
    else if (m.type === 'say' && cur && m.say.to === cur.t) { const i = chat.says.findIndex((s) => s.id === m.say.id); i < 0 ? chat.says.push(m.say) : (chat.says[i] = m.say); renderSay(m.say); renderPins(); }
  };
}
connect();

// ---- list ----
const home = (p) => (p || '').replace(/^\/home\/[^/]+/, '~');
const findT = (a) => terminals.find((x) => x.address === a || x.name === a);
// Shell titles like "user@host: ~/dir" only repeat the cwd: show the program instead.
const label = (t) => t.name || (t.title && !/^\S+@\S+:/.test(t.title) ? t.title : null) || (AGENTS.includes(t.agent) ? t.agent : t.fg) || t.address;
function statusPill(t) {
  const s = t.state !== 'live' ? 'finished' : t.status || '';
  return s ? `<span class="st ${s}">${s}</span>` : '';
}
function renderList() {
  const groups = new Map();
  for (const t of terminals) {
    const g = t.where ? t.where.split(' / ')[0] : 'no workspace';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(t);
  }
  $('#groups').innerHTML = [...groups].map(([g, ts]) => `<div class="group"><h3>${esc(g)}</h3>${ts
    .sort((a, b) => (a.where || '').localeCompare(b.where || '', undefined, { numeric: true }))
    .map((t) => `<a class="term ${cur && cur.t === t.address ? 'sel' : ''}" href="#/t/${t.address}" data-t="${t.address}">
      <div class="main"><div class="name">${esc(label(t))}</div>
      <div class="meta"><span class="kind">${esc(t.agent)}</span>${esc(t.where ? 'tab ' + t.where.split(' / ')[1] + ' · ' : '')}${esc(home(t.cwd))} · ${t.address}</div></div>
      ${t.says ? `<span class="badge">${t.says}</span>` : ''}${statusPill(t)}</a>`).join('')}</div>`).join('') || '<p style="padding:12px;color:var(--dim)">No live terminals.</p>';
}

// ---- routing ----
function route() {
  const m = location.hash.match(/^#\/t\/([^/]+)(?:\/(chat|term))?/);
  if (!m) { cur = null; document.body.classList.remove('in-pane'); showMode(null); renderList(); return; }
  const t = findT(m[1]);
  const mode = m[2] || (t && !AGENTS.includes(t.agent) && !t.says ? 'term' : 'chat');
  cur = { t: t ? t.address : m[1], mode };
  document.body.classList.add('in-pane');
  renderList(); renderHeader(); showMode(mode);
}
window.addEventListener('hashchange', route);

function renderHeader() {
  if (!cur) return;
  const t = findT(cur.t) || { address: cur.t, agent: '?' };
  $('#ptitle').innerHTML = `${esc(label(t))} ${statusPill(t)}`;
  $('#psub').textContent = `${t.agent} · ${t.where || ''} · ${home(t.cwd)} · ${t.address}`;
  $('#m-chat').href = `#/t/${cur.t}/chat`;
  $('#m-term').href = `#/t/${cur.t}/term`;
  $('#m-chat').className = cur.mode === 'chat' ? 'on' : '';
  $('#m-term').className = cur.mode === 'term' ? 'on' : '';
  updateBanner(t);
}

function showMode(mode) {
  for (const id of ['chat', 'term', 'empty']) $('#' + id).classList.toggle('on', id === (mode || 'empty'));
  if (mode === 'term') openTerm(cur.t); else closeTerm();
  if (mode === 'chat') openChat(cur.t);
  else if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'watch', t: null }));
}

// ---- chat ----
function openChat(t) {
  if (chat.t !== t) { chat = { t, items: new Map(), says: [] }; $('#msgs').innerHTML = ''; $('#pins').innerHTML = ''; $('#mapinfo').textContent = 'loading…'; }
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'watch', t }));
}
function loadChat(m) {
  chat = { t: m.t, items: new Map(), says: m.says || [] };
  const mp = m.map || {};
  $('#mapinfo').innerHTML = `${mp.path ? `<span class="${mp.exact ? '' : 'guess'}">${mp.exact ? 'transcript' : '⚠ guessed transcript'}</span> <span title="${esc(mp.path)}">${esc(mp.how)}</span>` : esc(mp.how || 'no transcript')}
    <label><input type="checkbox" id="showhidden" ${document.body.classList.contains('show-hidden') ? 'checked' : ''}> thinking</label>`;
  $('#showhidden').onchange = (e) => document.body.classList.toggle('show-hidden', e.target.checked);
  $('#msgs').innerHTML = '';
  const all = [...m.items.map((i) => ({ ...i, k: 'i' })), ...chat.says.map((s) => ({ ...s, k: 's' }))].sort((a, b) => (a.ts || '').localeCompare(b.ts || ''));
  for (const x of all) x.k === 's' ? renderSay(x, true) : upsertItem(x, true);
  renderPins();
  scrollEnd(true);
}
function md(s) {
  const parts = String(s).split(/```[^\n]*\n?/);
  return parts.map((p, i) => (i % 2 ? `<pre>${esc(p.replace(/\n$/, ''))}</pre>` : esc(p)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'))).join('');
}
function itemHtml(i) {
  if (i.role === 'tool') {
    const out = i.output == null ? '<span class="pending">…running</span>' : '';
    return `<details class="tool ${i.error ? 'err' : ''}"><summary><b>${esc(i.name)}</b> ${esc(i.summary)} ${out}</summary>
      <pre>${esc(i.input)}</pre>${i.output != null ? `<pre>${esc(i.output)}</pre>` : ''}</details>`;
  }
  return `<div class="msg ${i.role}">${md(i.text)}</div>`;
}
function upsertItem(i, bulk) {
  const old = chat.items.get(i.id);
  chat.items.set(i.id, i);
  const box = $('#msgs');
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const tmp = document.createElement('div');
  tmp.innerHTML = itemHtml(i);
  const el = tmp.firstElementChild;
  el.dataset.id = i.id;
  const prev = old && box.querySelector(`[data-id="${CSS.escape(i.id)}"]`);
  if (prev) { if (prev.open) el.open = true; prev.replaceWith(el); } else box.appendChild(el);
  if (!bulk && near) scrollEnd();
}
function sayHtml(s) {
  return `<div class="say" data-say="${s.id}"><div class="hd">📣 said <span class="time">${new Date(s.ts).toLocaleTimeString()}</span>
    <button data-pin="${s.id}">${s.pinned ? 'Unpin' : 'Pin'}</button></div>${md(s.text)}</div>`;
}
function renderSay(s, bulk) {
  const box = $('#msgs');
  const prev = box.querySelector(`[data-say="${s.id}"]`);
  const tmp = document.createElement('div');
  tmp.innerHTML = sayHtml(s);
  prev ? prev.replaceWith(tmp.firstElementChild) : box.appendChild(tmp.firstElementChild);
  if (!bulk && !prev) scrollEnd();
}
function renderPins() { $('#pins').innerHTML = chat.says.filter((s) => s.pinned).map(sayHtml).join(''); }
document.addEventListener('click', async (e) => {
  const id = e.target.dataset && e.target.dataset.pin;
  if (!id) return;
  const s = chat.says.find((x) => x.id === id);
  await fetch('/api/pin', { method: 'POST', body: JSON.stringify({ id, pinned: !s.pinned }) });
});
function scrollEnd(now) { const b = $('#msgs'); requestAnimationFrame(() => { b.scrollTop = b.scrollHeight; }); if (now) b.scrollTop = b.scrollHeight; }

// ---- composer ----
const input = $('#input');
input.addEventListener('input', autosize);
function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, innerHeight * 0.4) + 'px'; }
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } });
$('#send').onclick = () => send();
function banner(text, cls, action) {
  const b = $('#banner');
  if (!text) { b.hidden = true; return; }
  b.hidden = false;
  b.className = cls || '';
  b.innerHTML = `<span>${esc(text)}</span>`;
  if (action) { const btn = document.createElement('button'); btn.textContent = action.label; btn.onclick = action.run; b.appendChild(btn); }
}
let pendingBanner = null;
function updateBanner(t) {
  if (pendingBanner) return;
  if (t.state && t.state !== 'live') banner('This terminal has finished.', 'bad');
  else if (t.status === 'blocked') banner('Waiting on a dialog or menu. Answer it in Terminal mode.', 'bad', { label: 'Terminal', run: () => (location.hash = `#/t/${cur.t}/term`) });
  else if (t.status === 'working') banner('Working on a turn. A message now gets queued.');
  else banner(null);
}
async function send(text = input.value, force = false) {
  text = text.trim();
  if (!text || !cur) return;
  $('#send').disabled = true;
  try {
    const r = await fetch('/api/send', { method: 'POST', body: JSON.stringify({ t: cur.t, text, force }) });
    const out = await r.json();
    if (r.status === 409 && out.reason === 'working') {
      pendingBanner = true;
      banner(out.message, '', { label: 'Send anyway', run: () => { pendingBanner = null; send(text, true); } });
      input.value = text; autosize();
      return;
    }
    pendingBanner = null;
    if (!r.ok) { banner(out.message || out.error || 'send failed', 'bad'); input.value = text; autosize(); return; }
    input.value = ''; autosize();
    renderHeader();
  } catch (e) { banner('send failed: ' + e.message, 'bad'); }
  finally { $('#send').disabled = false; }
}

// ---- voice ----
const LANGS = ['auto', 'pt', 'en'];
let lang = localStorage.lang || 'auto';
$('#lang').textContent = lang;
$('#lang').onclick = () => { lang = LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]; localStorage.lang = lang; $('#lang').textContent = lang; };
let rec = null;
$('#mic').onclick = () => (rec ? stopRec('text') : startRec());
$('#rec-text').onclick = () => stopRec('text');
$('#rec-send').onclick = () => stopRec('send');
$('#rec-cancel').onclick = () => stopRec('cancel');
function pickMime() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
async function startRec() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mime = pickMime();
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
    const chunks = [];
    mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec = { mr, stream, chunks, t0: Date.now(), mode: 'text' };
    mr.onstop = () => finishRec(rec);
    mr.start(500);
    $('#rec').hidden = false; $('#row').hidden = true;
    rec.timer = setInterval(() => { const s = Math.floor((Date.now() - rec.t0) / 1000); $('#rectime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 250);
  } catch (e) { banner('Mic unavailable: ' + e.message, 'bad'); rec = null; }
}
function stopRec(mode) { if (!rec) return; rec.mode = mode; clearInterval(rec.timer); rec.mr.stop(); }
async function finishRec(r) {
  r.stream.getTracks().forEach((t) => t.stop());
  rec = null;
  $('#rec').hidden = true; $('#row').hidden = false; $('#rectime').textContent = '0:00';
  if (r.mode === 'cancel') return;
  const blob = new Blob(r.chunks, { type: (r.mr.mimeType || 'audio/webm') });
  $('#mic').classList.add('busy'); $('#mic').textContent = '⏳';
  try {
    const res = await fetch('/api/transcribe' + (lang !== 'auto' ? `?lang=${lang}` : ''), { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
    const out = await res.json();
    if (!res.ok) throw new Error(out.detail || out.error || res.status);
    const text = (input.value ? input.value.replace(/\s*$/, ' ') : '') + out.text;
    if (r.mode === 'send') await send(text);
    else { input.value = text; autosize(); input.focus(); }
  } catch (e) { banner('Transcription failed: ' + e.message, 'bad'); }
  finally { $('#mic').classList.remove('busy'); $('#mic').textContent = '🎤'; }
}

// ---- terminal ----
let term = null, fit = null, pws = null, termT = null, ro = null;
function openTerm(t) {
  if (termT === t && pws && pws.readyState <= 1) { setTimeout(() => fit.fit(), 0); return; }
  closeTerm();
  termT = t;
  term = new Terminal({ fontSize: innerWidth < 600 ? 12 : 14, fontFamily: 'ui-monospace, Menlo, monospace', cursorBlink: true, scrollback: 5000, theme: { background: '#000000' } });
  fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open($('#xterm'));
  fit.fit();
  pws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/pty?t=${encodeURIComponent(t)}&cols=${term.cols}&rows=${term.rows}`);
  pws.onmessage = (e) => term.write(e.data);
  pws.onclose = () => term && term.write('\r\n\x1b[2m[detached]\x1b[0m\r\n');
  term.onData((d) => pws.readyState === 1 && pws.send(JSON.stringify({ type: 'in', data: d })));
  term.onResize(({ cols, rows }) => pws.readyState === 1 && pws.send(JSON.stringify({ type: 'resize', cols, rows })));
  ro = new ResizeObserver(() => { try { fit.fit(); } catch {} });
  ro.observe($('#xterm'));
}
function closeTerm() {
  if (ro) ro.disconnect();
  if (pws) { pws.onclose = null; pws.close(); }
  if (term) term.dispose();
  term = fit = pws = termT = ro = null;
  $('#xterm').innerHTML = '';
}
const KEYS = { esc: '\x1b', ctrlc: '\x03', tab: '\t', enter: '\r', up: 'A', down: 'B', right: 'C', left: 'D' };
$('#keys').addEventListener('pointerdown', (e) => e.preventDefault()); // keep the soft keyboard open
$('#keys').addEventListener('click', (e) => {
  const k = e.target.dataset.k;
  if (!k || !term) return;
  if (k === 'kbd') return term.focus();
  let d = KEYS[k];
  if (d.length === 1 && /[A-D]/.test(d)) d = (term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[') + d;
  pws.readyState === 1 && pws.send(JSON.stringify({ type: 'in', data: d }));
});

route();
