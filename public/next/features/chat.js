// The left half: the selected conversation as chat, or as a live terminal. Ported from the first UI
// (git show 2d53fd2:public/app.js) with its element ids kept. What the shell owns is gone from here: the
// drawer list, the router, the home screen and the socket. `cur` follows AM.sel, the terminal list is
// AM.terminals, socket messages come in on AM.on('live'), and `watch` goes out through AM.send.
import { SPRITE, HEAD, BODY, OVER } from '/next/features/chat/dom.js';

export function mount(AM) {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Icons come from the sprite below, not AM.ui.icon: the chat uses a dozen the shell's set does not have.
  const icon = (n, cls = '') => `<svg class="${cls}"><use href="#i-${n}"/></svg>`;
  const toast = AM.ui.toast;
  const AGENTS = ['claude-code', 'codex'];
  const fine = matchMedia('(pointer:fine)').matches;
  let cur = null; // {t, mode}, from AM.sel: the terminal address and "chat" or "term"
  let chat = blankChat(null);
  function blankChat(t) { return { t, items: [], byId: new Map(), says: [], meta: null, map: null, local: [] }; }

  // ---------- the DOM ----------
  // #lhead and #lbody are this feature's slots. The sprite, #menu and #sheet sit in #overlays for good:
  // AM.ui.closeOverlays() only takes back what AM.ui.sheet() put up, so it leaves them alone.
  $('#lhead').innerHTML = HEAD;
  $('#lbody').innerHTML = BODY;
  $('#overlays').insertAdjacentHTML('beforeend', SPRITE + OVER);
  $('#empty .logo').outerHTML = AM.ui.logo().replace('class="logo"', 'class="logo big"');

  // iOS: keep the layout inside the visual viewport so the keyboard never hides the composer.
  // chat.css sizes #app from --h.
  function fitViewport() { document.documentElement.style.setProperty('--h', (window.visualViewport ? visualViewport.height : innerHeight) + 'px'); }
  (window.visualViewport || window).addEventListener('resize', fitViewport);
  fitViewport();

  // ---------- live socket ----------
  AM.on('live', (m) => {
    if (m.type === 'terminals') { renderHeader(); renderWorking(); }
    else if (m.type === 'chat' && cur && m.t === cur.t) loadChat(m);
    else if (m.type === 'items' && cur && m.t === cur.t) { m.items.forEach(upsert); renderChat(); }
    else if (m.type === 'meta' && cur && m.t === cur.t) { chat.meta = m.meta; renderMeta(); renderHeader(); }
    else if (m.type === 'say' && cur && m.say.to === cur.t) {
      const i = chat.says.findIndex((s) => s.id === m.say.id);
      i < 0 ? chat.says.push(m.say) : (chat.says[i] = m.say);
      renderChat(); renderPins();
    }
  });
  // The server sends the whole chat again after every watch, and AM.send repeats the last one after a reconnect.
  function watch() { AM.send({ type: 'watch', t: cur && cur.mode === 'chat' ? cur.t : null }); }

  // ---------- helpers ----------
  const home = (p) => (p || '').replace(/^\/home\/[^/]+/, '~');
  const findT = (a) => AM.terminals.find((x) => x.address === a || x.name === a);
  const isAgent = (t) => t && AGENTS.includes(t.agent);
  // Shell titles like "user@host: ~/dir" only repeat the cwd: show the program instead.
  const label = (t) => t.name || (t.title && !/^\S+@\S+:/.test(t.title) ? t.title : null) || (isAgent(t) ? (t.agent === 'codex' ? 'Codex' : 'Claude Code') : t.fg) || t.address;
  // The state's title for a terminal (tab name, aimeros.title, …), else what the terminal list alone can say.
  function titleOf(a) {
    const st = AM.state;
    if (st) for (const c of [...st.spaces.flatMap((s) => s.convs), ...st.loose]) if (c.address === a) return c.title;
    const t = findT(a);
    return t ? label(t) : a;
  }
  function agentIcon(t) {
    const k = t ? t.agent : '';
    const ic = k === 'claude-code' ? 'agent' : k === 'codex' ? 'codex' : 'prompt';
    return { cls: k === 'claude-code' ? 'claude' : k === 'codex' ? 'codex' : 'shell', html: icon(ic) }; // the shell's .aicon kinds
  }
  const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
  const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = 0; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }

  // ---------- markdown ----------
  // A marked and a DOMPurify of the chat's own: the renderer and the hook below must not reach other features.
  const mk = new marked.Marked({
    gfm: true,
    renderer: {
      code({ text, lang }) {
        const l = (lang || '').split(/\s/)[0];
        return `<div class="cb"><div class="cbh"><span>${esc(l || 'text')}</span><button data-copycode>${icon('copy')}Copy</button></div><pre><code>${esc(text)}</code></pre></div>`;
      },
      table(tok) { return `<div class="tbl">${marked.Renderer.prototype.table.call(this, tok)}</div>`; },
    },
  });
  const purify = DOMPurify(window);
  purify.addHook('afterSanitizeAttributes', (n) => { if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); } });
  const mdCache = new Map();
  function md(text) {
    let h = mdCache.get(text);
    if (h == null) {
      h = purify.sanitize(mk.parse(String(text || '')), { ADD_ATTR: ['data-copycode', 'target'] });
      h = h.replace(/<button data-copycode="">/g, `<button data-copycode="">${icon('copy')}`); // DOMPurify drops <use>; add the icon after
      if (mdCache.size > 3000) mdCache.clear();
      mdCache.set(text, h);
    }
    return h;
  }
  const plain = (s) => String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
  const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

  // ---------- selection ----------
  function onSelect() {
    closeMenu(); $('#sheet').hidden = true;
    const s = AM.sel, was = cur && cur.t;
    cur = s.conv ? { t: s.conv, mode: s.mode === 'term' ? 'term' : 'chat' } : null;
    if ((cur && cur.t) !== was) noteSticky = false;
    $('#lhead').classList.toggle('noconv', !cur);
    renderHeader(); showMode(cur ? cur.mode : null);
  }
  AM.on('select', onSelect);
  AM.on('state', () => renderHeader()); // a rename changes the title

  function renderHeader() {
    if (!cur) { document.title = 'aimeros'; return; }
    const t = findT(cur.t) || { address: cur.t, agent: '?' };
    const c = AM.conv();
    const ic = agentIcon(t);
    $('#hicon').className = 'aicon ' + ic.cls; $('#hicon').innerHTML = ic.html;
    // The state's title, as the sidebar and the tab strip show it. When that is only the agent's kind, the
    // transcript's own title says more.
    let title = c ? c.title : label(t);
    if (['Claude Code', 'Codex'].includes(title) && chat.meta && chat.meta.title && cur.t === chat.t) title = chat.meta.title;
    $('#ttl').textContent = title;
    $('#sub').textContent = c && c.parent ? `child of ${titleOf(c.parent)}` : '';
    document.title = `${title} · aimeros`;
    const toTerm = cur.mode === 'chat';
    $('#toggle').innerHTML = icon(toTerm ? 'term' : 'chat');
    $('#toggle').setAttribute('aria-label', toTerm ? 'Terminal' : 'Chat');
    updateNote(t);
  }
  $('#toggle').onclick = () => { if (cur) AM.select({ mode: cur.mode === 'chat' ? 'term' : 'chat' }); };

  function showMode(mode) {
    for (const id of ['chat', 'term', 'empty']) $('#' + id).classList.toggle('on', id === (mode || 'empty'));
    if (mode === 'term') openTerm(cur.t); else closeTerm();
    if (mode === 'chat') openChat(cur.t);
    renderPins();
    watch();
  }

  // ---------- chat ----------
  function openChat(t) {
    if (chat.t !== t) { chat = blankChat(t); $('#msgs').innerHTML = ''; keyed.clear(); renderPins(); renderMeta(); renderWorking(); }
    const k = findT(t);
    $('#input').placeholder = k && k.agent === 'codex' ? 'Message Codex…' : k && k.agent === 'claude-code' ? 'Message Claude…' : 'Send to terminal…';
    $('#input').value = drafts.get(t) || ''; autosize(); renderAtts();
  }
  function loadChat(m) {
    const local = chat.t === m.t ? chat.local : [];
    chat = { ...blankChat(m.t), says: m.says || [], meta: m.meta, map: m.map, local };
    m.items.forEach(upsert);
    renderChat(true); renderPins(); renderMeta(); renderHeader();
    stickBottom(true);
  }
  function upsert(i) {
    if (chat.byId.has(i.id)) Object.assign(chat.byId.get(i.id), i);
    else {
      chat.byId.set(i.id, i); chat.items.push(i);
      // A transcript user message settles the optimistic bubble with the same text.
      if (i.role === 'user') { const n = norm(i.text); const k = chat.local.findIndex((l) => norm(l.text) === n && (l.files || []).length === ((i.files || []).length || i.images || 0)); if (k >= 0) chat.local.splice(k, 1); }
    }
  }
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  const TOOLKIND = (n) => (/^(Bash|shell|exec_command|local_shell_call|BashOutput)$/i.test(n) ? 'cmd' : /^(Read|view|NotebookRead)$/i.test(n) ? 'read' : /^(Edit|Write|MultiEdit|NotebookEdit|apply_patch)$/i.test(n) ? 'edit' : /^(Grep|Glob|LS|search)$/i.test(n) ? 'search' : /^(WebFetch|WebSearch)$/i.test(n) ? 'web' : 'tool');
  const KINDICON = { cmd: 'prompt', read: 'file', edit: 'edit', search: 'search', web: 'globe', tool: 'tool' };
  function groupTitle(tools) {
    const c = {};
    for (const t of tools) c[TOOLKIND(t.name)] = (c[TOOLKIND(t.name)] || 0) + 1;
    const p = (n, one, many) => `${n} ${n > 1 ? many : one}`;
    const parts = [];
    if (c.cmd) parts.push(`ran ${p(c.cmd, 'command', 'commands')}`);
    if (c.read) parts.push(`read ${p(c.read, 'file', 'files')}`);
    if (c.edit) parts.push(`edited ${p(c.edit, 'file', 'files')}`);
    if (c.search) parts.push(`searched ${p(c.search, 'time', 'times')}`);
    if (c.web) parts.push(`browsed ${p(c.web, 'page', 'pages')}`);
    if (c.tool) parts.push(`used ${p(c.tool, 'tool', 'tools')}`);
    const s = parts.join(', ');
    return s[0].toUpperCase() + s.slice(1);
  }
  const openSet = new Set();
  const isOpen = (k) => (openSet.has(k) ? 'open' : '');
  function toolLine(i) {
    const k = 'tl:' + i.id;
    return `<details class="tl ${i.error ? 'err' : ''}" data-k="${esc(k)}" ${isOpen(k)}><summary>${icon(KINDICON[TOOLKIND(i.name)])}<span class="tn">${esc(i.name)}</span><span class="ta">${esc(i.summary)}</span>${i.output == null ? '<span class="run"></span>' : ''}${icon('chev', 'chev')}</summary>
      ${openSet.has(k) ? `<pre>${esc(i.input)}</pre>${i.output != null ? `<pre class="out">${esc(i.output)}</pre>` : ''}` : ''}</details>`;
  }
  function fromLabel(addr) { const a = addr.split(' ')[0]; return findT(a) ? `${titleOf(a)} · ${addr}` : addr; }

  // Visible blocks, each {key, html}: consecutive tool calls fold into one group.
  function blocks() {
    const said = chat.says.filter((s) => !s.pinned).map((s) => ({ ...s, role: 'said' }));
    const all = [...chat.items];
    for (const s of said) { // place each SAID by time among transcript items
      const at = all.findIndex((x) => x.ts && x.ts > s.ts);
      at < 0 ? all.push(s) : all.splice(at, 0, s);
    }
    const out = [];
    for (let n = 0; n < all.length; n++) {
      const i = all[n];
      if (i.role === 'tool') {
        const run = [i];
        while (all[n + 1] && (all[n + 1].role === 'tool' || (all[n + 1].role === 'thinking' && !showThinking))) { n++; if (all[n].role === 'tool') run.push(all[n]); }
        if (run.length === 1) { out.push({ key: 'tl:' + i.id, html: toolLine(i) }); continue; }
        const k = 'tg:' + run[0].id;
        const running = run.some((r) => r.output == null);
        out.push({ key: k, html: `<details class="tg" data-k="${esc(k)}" ${isOpen(k)}><summary>${icon(KINDICON[TOOLKIND(run[run.length - 1].name)])}<span>${esc(groupTitle(run))}</span>${running ? '<span class="run tl"></span>' : ''}${icon('chev', 'chev')}</summary>${openSet.has(k) ? `<div class="gbody">${run.map(toolLine).join('')}</div>` : ''}</details>` });
      } else if (i.role === 'assistant') {
        // The copy row closes a run of assistant output (before the next user message or event).
        let j = n + 1;
        while (all[j] && ['tool', 'thinking', 'meta'].includes(all[j].role)) j++;
        const last = !all[j] || all[j].role !== 'assistant';
        out.push({ key: 'a:' + i.id, html: `<div class="a" data-id="${esc(i.id)}">${md(i.text)}</div>` });
        if (last) out.push({ key: 'af:' + i.id, html: `<div class="afoot"><button data-copy="md" data-id="${esc(i.id)}">${icon('copy')}MD</button><button data-copy="txt" data-id="${esc(i.id)}">${icon('copy')}TXT</button><time>${hhmm(i.ts)}</time></div>` });
      } else if (i.role === 'user') {
        const long = i.text.length > 600 && !openSet.has('u:' + i.id);
        const files = (i.files || []).map((p) => ({ src: '/api/file?p=' + encodeURIComponent(p), name: p.split('/').pop().replace(/^[a-z0-9]+-/, ''), img: isImgName(p) }));
        // A pasted image the TUI got without a path: no file to show, only that it was there.
        for (let n = files.filter((f) => f.img).length; n < (i.images || 0); n++) files.push({ name: 'image', img: false });
        out.push({ key: 'u:' + i.id + ':' + (i.files || []).length, html: `<div class="u ${i.from ? 'agentmsg' : ''}">${i.from ? `<div class="from">from <b>${esc(fromLabel(i.from))}</b></div>` : ''}${thumbs(files)}${i.text ? `<div class="bubble ${long ? 'clamp' : ''}" data-expand="u:${esc(i.id)}">${linkify(i.text)}</div>` : ''}</div>` });
      } else if (i.role === 'event') {
        if (i.kind === 'compact') {
          const k = 'ev:' + i.id;
          out.push({ key: k, html: `<div class="divider"><span>Conversation compacted · ${hhmm(i.ts)}${i.summary ? ` <button data-toggle="${esc(k)}">${openSet.has(k) ? 'Hide' : 'Show'} summary</button>` : ''}</span></div>` });
          if (openSet.has(k) && i.summary) out.push({ key: k + ':s', html: `<div class="sumbox"><div class="a">${md(i.summary)}</div></div>` });
        } else out.push({ key: 'ev:' + i.id, html: `<div class="notice ${i.kind}"><span>${esc(i.text)} · ${hhmm(i.ts)}</span></div>` });
      } else if (i.role === 'said') {
        out.push({ key: 's:' + i.id + (i.pinned ? 'p' : ''), html: sayHtml(i) });
      } else if (i.role === 'thinking') {
        const k = 'th:' + i.id;
        out.push({ key: k, html: `<details class="th tl" data-k="${esc(k)}" ${isOpen(k)}><summary>${icon('brain')}<span class="tn">Thinking</span>${icon('chev', 'chev')}</summary><div class="a">${md(i.text)}</div></details>` });
      } else if (i.role === 'meta') {
        out.push({ key: 'm:' + i.id, html: `<div class="meta">${esc(i.text)}</div>` });
      }
    }
    for (const l of chat.local) {
      const st = l.state === 'failed' ? `<div class="ust failed">Not delivered · <button data-retry="${l.id}">Retry</button></div>` : l.state === 'queued' ? `<div class="ust queued">${icon('chevup')}Queued · delivers after this turn</div>` : l.state === 'sent' ? '<div class="ust">Sent to the terminal</div>' : `<div class="ust">Sending…</div>`;
      out.push({ key: 'l:' + l.id + l.state, html: `<div class="u">${thumbs((l.files || []).map((a) => ({ src: a.url, name: a.file.name, img: a.img })))}${l.text ? `<div class="bubble">${linkify(l.text)}</div>` : ''}${st}</div>` });
    }
    return out;
  }
  function thumbs(files) {
    if (!files.length) return '';
    return `<div class="thumbs">${files.map((f) => (f.img && f.src ? `<a href="${esc(f.src)}" target="_blank" class="th-img"><img src="${esc(f.src)}" alt="${esc(f.name)}" loading="lazy"></a>` : `<${f.src ? `a href="${esc(f.src)}" target="_blank"` : 'span'} class="th-doc">${icon('file')}<span>${esc(f.name)}</span></${f.src ? 'a' : 'span'}>`)).join('')}</div>`;
  }
  function sayHtml(s) {
    return `<div class="said"><div class="sl">Said <time>${hhmm(s.ts)}</time><button data-pin="${esc(s.id)}">${icon('pin')}${s.pinned ? 'Unpin' : 'Pin'}</button></div><div class="a">${md(s.text)}</div></div>`;
  }

  const keyed = new Map(); // key -> {html, el}
  function renderChat(initial) {
    const box = $('#msgs');
    const sc = $('#scroller');
    const atBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
    const bs = blocks();
    const seen = new Set();
    let prev = null;
    let appended = false;
    for (const b of bs) {
      seen.add(b.key);
      let k = keyed.get(b.key);
      if (!k || k.html !== b.html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = b.html;
        const el = tmp.firstElementChild;
        if (k) k.el.replaceWith(el);
        else { if (!initial) el.classList.add('fadein'); appended = true; }
        k = { html: b.html, el };
        keyed.set(b.key, k);
      }
      const want = prev ? prev.nextElementSibling : box.firstElementChild;
      if (want !== k.el) prev ? prev.after(k.el) : box.prepend(k.el);
      prev = k.el;
    }
    for (const [key, k] of keyed) if (!seen.has(key)) { k.el.remove(); keyed.delete(key); }
    renderWorking();
    if (initial || atBottom) stickBottom(initial);
    else if (appended) $('#newpill').hidden = false;
  }
  function stickBottom(now) { const sc = $('#scroller'); if (now) sc.scrollTop = sc.scrollHeight; requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); $('#newpill').hidden = true; }
  $('#scroller').addEventListener('scroll', () => { const sc = $('#scroller'); if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80) $('#newpill').hidden = true; }, { passive: true });
  $('#newpill').onclick = () => { const sc = $('#scroller'); sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' }); $('#newpill').hidden = true; };

  function renderWorking() {
    const t = cur && findT(cur.t);
    const on = !!(t && cur.mode === 'chat' && t.state === 'live' && t.status === 'working');
    const w = $('#working');
    if (on !== !w.hidden) {
      const sc = $('#scroller');
      const atBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
      w.hidden = !on;
      if (atBottom) stickBottom();
    }
    if (on) $('#welapsed').textContent = t.status_ms ? clock(Date.now() - t.status_ms) : '';
  }
  setInterval(renderWorking, 1000);

  // clicks inside the transcript
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.matches || !d.matches('details[data-k]')) return;
    const k = d.dataset.k;
    if (d.open === openSet.has(k)) return;
    d.open ? openSet.add(k) : openSet.delete(k);
    if (d.closest('#msgs')) renderChat();
  }, true);
  $('#msgs').addEventListener('click', async (e) => {
    const b = e.target.closest('button, .bubble.clamp');
    if (!b) return;
    if (b.dataset.copy) {
      const i = chat.byId.get(b.dataset.id);
      const el = $(`#msgs .a[data-id="${CSS.escape(b.dataset.id)}"]`);
      if (await copy(b.dataset.copy === 'md' ? i.text : el.innerText)) { b.classList.add('done'); b.innerHTML = icon('check') + b.dataset.copy.toUpperCase(); setTimeout(() => { b.classList.remove('done'); b.innerHTML = icon('copy') + b.dataset.copy.toUpperCase(); }, 1200); }
    } else if (b.dataset.copycode != null) {
      if (await copy(b.closest('.cb').querySelector('code').innerText)) { b.innerHTML = icon('check') + 'Copied'; setTimeout(() => { b.innerHTML = icon('copy') + 'Copy'; }, 1200); }
    } else if (b.dataset.toggle) { openSet.has(b.dataset.toggle) ? openSet.delete(b.dataset.toggle) : openSet.add(b.dataset.toggle); renderChat(); }
    else if (b.dataset.expand) { openSet.add(b.dataset.expand); renderChat(); }
    else if (b.dataset.retry) { const l = chat.local.find((x) => x.id === b.dataset.retry); if (l) { chat.local.splice(chat.local.indexOf(l), 1); send(l.text, l); } }
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pin]');
    if (!b) return;
    const s = chat.says.find((x) => x.id === b.dataset.pin);
    if (s) await fetch('/api/pin', { method: 'POST', body: JSON.stringify({ id: s.id, pinned: !s.pinned }) });
  });

  // pinned SAID: one slim bar under the header, never duplicated inline
  function renderPins() {
    const p = chat.says.filter((s) => s.pinned);
    const bar = $('#pinbar');
    bar.hidden = !p.length || !cur || cur.mode !== 'chat';
    if (!p.length) return;
    const s = p[p.length - 1];
    bar.innerHTML = `<div class="pb">${icon('pin')}<span class="pt">${esc(plain(s.text))}</span>${p.length > 1 ? `<span class="cnt">+${p.length - 1}</span>` : ''}${icon('chevdown', 'chev')}</div>
      <div class="pfull">${p.map((x) => `<div class="a">${md(x.text)}</div><div class="pact"><time>${hhmm(x.ts)}</time><button data-pin="${esc(x.id)}">Unpin</button></div>`).join('')}</div>`;
  }
  $('#pinbar').addEventListener('click', (e) => { if (e.target.closest('.pb')) $('#pinbar').classList.toggle('open'); });

  // model chip + context ring
  function renderMeta() {
    const m = chat.meta;
    $('#chip').hidden = !(m && m.model);
    $('#ring').hidden = !(m && m.pct != null);
    if (!m) return;
    $('#chip').className = m.kind || '';
    $('#chip').innerHTML = `${icon(m.kind === 'codex' ? 'codex' : 'agent')}<span>${esc(m.model || '')}</span>${m.effort ? `<span class="eff">${esc(m.effort)}</span>` : ''}`;
    if (m.pct != null) {
      $('#ringval').style.strokeDashoffset = 50.27 * (1 - Math.min(m.pct, 100) / 100);
      $('#ring').className = `ib sm ${m.pct >= 90 ? 'hi' : m.pct >= 70 ? 'mid' : ''}`;
      $('#ring').title = `${m.pct}% of context used`;
    }
    if (!$('#tip').hidden) showTip();
  }
  const kfmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
  function showTip() { const m = chat.meta; $('#tip').innerHTML = `${m.pct}% context used<small>${kfmt(m.tokens)} of ${kfmt(m.window)} tokens</small>`; $('#tip').hidden = false; }
  $('#ring').onclick = (e) => { e.stopPropagation(); $('#tip').hidden ? showTip() : ($('#tip').hidden = true); };
  document.addEventListener('click', (e) => { if (!e.target.closest('#ring')) $('#tip').hidden = true; });

  // ---------- composer ----------
  const input = $('#input');
  const drafts = new Map();
  input.addEventListener('input', () => { autosize(); if (cur) drafts.set(cur.t, input.value); syncSend(); });
  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, innerHeight * 0.4) + 'px'; syncSend(); dockHeight(); }
  function syncSend() { $('#send').disabled = !input.value.trim() && !attsOf().length; }
  function dockHeight() { document.documentElement.style.setProperty('--dockh', $('#dock').offsetHeight + 'px'); }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && fine) { e.preventDefault(); send(); } });
  $('#send').onclick = () => send();
  function note(text, cls = '', action) {
    const n = $('#note');
    if (!text) { n.hidden = true; dockHeight(); return; }
    n.hidden = false; n.className = cls;
    n.innerHTML = `<span>${esc(text)}</span>`;
    if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.run; n.appendChild(b); }
    dockHeight();
  }
  let noteSticky = false;
  function updateNote(t) {
    if (noteSticky) return;
    if (t.state && t.state !== 'live') note('This terminal has finished.', 'bad');
    else if (t.status === 'blocked') note('Waiting on a dialog or menu.', 'warn', { label: 'Open terminal', run: () => AM.select({ mode: 'term' }) });
    else note(null);
  }
  // ---------- attachments ----------
  // Picked/pasted files wait in the tray; on send each is uploaded (the server `hc put`s it beside the
  // agent) and the message goes out as the text followed by the landed paths, one per line.
  const isImgName = (n) => /\.(png|jpe?g|gif|webp|heic|avif)$/i.test(n || '');
  const atts = new Map(); // terminal -> [{id, file, url, img}]
  let aid = 0;
  const attsOf = () => (cur ? atts.get(cur.t) || [] : []);
  function addFiles(files) {
    if (!cur) return;
    const list = attsOf();
    for (const f of files) {
      if (f.size > 20 * 1024 * 1024) { note(`${f.name || 'File'} is over 20 MB.`, 'bad'); continue; }
      const img = /^image\//.test(f.type) || isImgName(f.name);
      list.push({ id: ++aid, file: f, img, url: img ? URL.createObjectURL(f) : null });
    }
    atts.set(cur.t, list);
    renderAtts();
  }
  function renderAtts() {
    const list = attsOf();
    const box = $('#atts');
    box.hidden = !list.length;
    box.innerHTML = list.map((a) => `<div class="att ${a.img ? 'img' : 'doc'}">${a.img ? `<img src="${a.url}" alt="">` : `${icon('file')}<span>${esc(a.file.name || 'file')}</span>`}<button data-unatt="${a.id}" aria-label="Remove">${icon('x')}</button></div>`).join('');
    syncSend(); dockHeight();
  }
  $('#atts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-unatt]');
    if (!b) return;
    const list = attsOf(); const k = list.findIndex((a) => a.id === +b.dataset.unatt);
    if (k >= 0) { if (list[k].url) URL.revokeObjectURL(list[k].url); list.splice(k, 1); }
    renderAtts();
  });
  for (const id of ['fphoto', 'fcam', 'ffile']) $('#' + id).addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
  $('#attach').onclick = (e) => {
    e.stopPropagation();
    const m = $('#menu');
    if (!m.hidden) return closeMenu();
    m.innerHTML = `<button data-pick="fphoto">${icon('image')}Photo library</button><button data-pick="fcam">${icon('camera')}Camera</button><button data-pick="ffile">${icon('file')}Files</button>`;
    const r = $('#attach').getBoundingClientRect();
    m.style.top = 'auto'; m.style.right = 'auto';
    m.style.left = Math.max(8, r.left) + 'px';
    m.style.bottom = innerHeight - r.top + 6 + 'px';
    m.classList.add('up');
    m.hidden = false;
  };
  // Desktop paste and the iOS paste menu both arrive as a paste event carrying files.
  input.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  async function upload(t, a) {
    const r = await fetch(`/api/upload?t=${encodeURIComponent(t)}&name=${encodeURIComponent(a.file.name || (a.img ? 'image.png' : 'file'))}`, { method: 'POST', body: a.file });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.message || out.error || 'upload failed');
    return out.path;
  }

  let lid = 0;
  async function send(text = input.value, retry = null) {
    text = text.trim();
    const files = retry ? retry.files : attsOf().slice();
    if ((!text && !files.length) || !cur) return;
    const t = findT(cur.t) || {};
    const l = { id: 'l' + ++lid, text, files, state: t.status === 'working' ? 'queued' : 'sending' };
    chat.local.push(l);
    if (text === input.value.trim()) { input.value = ''; drafts.delete(cur.t); autosize(); }
    if (!retry) { atts.delete(cur.t); renderAtts(); }
    renderChat(); stickBottom();
    const tt = cur.t;
    try {
      let msg = text;
      if (files.length) {
        const paths = [];
        for (const a of files) paths.push(a.path || (a.path = await upload(tt, a)));
        msg = [text, paths.join('\n')].filter(Boolean).join('\n\n');
      }
      const r = await fetch('/api/send', { method: 'POST', body: JSON.stringify({ t: tt, text: msg }) });
      const out = await r.json();
      if (!r.ok) throw new Error(out.message || out.error || 'send failed');
      if (out.queued) l.state = 'queued';
      // A transcript message settles an agent's bubble. A shell has no transcript, so the reply does.
      else if (!isAgent(findT(tt))) l.state = 'sent';
      noteSticky = false;
    } catch (e) {
      l.state = 'failed';
      noteSticky = true; note(e.message, 'bad', { label: 'Dismiss', run: () => { noteSticky = false; note(null); } });
    }
    renderChat();
  }

  // ---------- voice ----------
  const LANGS = ['auto', 'pt', 'en'];
  let lang = localStorage.lang || 'auto';
  let actx = null;
  // iOS only lets audio start inside a user gesture: unlock the AudioContext on the first tap.
  function unlockAudio() {
    if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  function pickMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    // Safari records mp4/aac; Chrome and Firefox record webm/opus. Whisper takes both.
    return ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }
  let rec = null;
  async function startRec(target) {
    if (rec) return;
    unlockAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const mime = pickMime();
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      const chunks = [];
      mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      rec = { mr, stream, chunks, t0: Date.now(), mode: 'edit', target, levels: [] };
      const r = rec;
      mr.onstop = () => finishRec(r);
      mr.start(250);
      if (actx) {
        const src = actx.createMediaStreamSource(stream);
        const an = actx.createAnalyser(); an.fftSize = 1024; src.connect(an);
        r.an = an; r.src = src; r.buf = new Uint8Array(an.fftSize);
      }
      if (target === 'chat') { $('#composer').classList.add('recording'); requestAnimationFrame(drawWave); }
      else $('#tmic').classList.add('on');
      r.timer = setInterval(() => { $('#rtime').textContent = clock(Date.now() - r.t0); }, 250);
    } catch (e) { note('Microphone unavailable: ' + e.message, 'bad'); rec = null; }
  }
  function drawWave() {
    const r = rec;
    if (!r || r.target !== 'chat') return;
    const cv = $('#wave');
    const dpr = devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let lvl = 0;
    if (r.an) { r.an.getByteTimeDomainData(r.buf); let s = 0; for (const v of r.buf) s += (v - 128) ** 2; lvl = Math.min(1, Math.sqrt(s / r.buf.length) / 40); }
    const now = performance.now();
    if (!r.last || now - r.last > 60) { r.levels.push(lvl); r.last = now; }
    const bw = 3, gap = 3, n = Math.floor(w / (bw + gap));
    const lv = r.levels.slice(-n);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(document.documentElement), acc = css.getPropertyValue('--acc'), dim = css.getPropertyValue('--line-2');
    for (let i = 0; i < n; i++) {
      const v = lv[i - (n - lv.length)];
      const bh = v == null ? 2 : Math.max(2, v * (h - 4));
      g.fillStyle = v == null ? dim : acc;
      g.beginPath(); g.roundRect(i * (bw + gap), (h - bh) / 2, bw, bh, 1.5); g.fill();
    }
    requestAnimationFrame(drawWave);
  }
  function stopRec(mode) { if (!rec) return; rec.mode = mode; clearInterval(rec.timer); if (rec.mr.state !== 'inactive') rec.mr.stop(); }
  async function finishRec(r) {
    r.stream.getTracks().forEach((t) => t.stop());
    try { r.src && r.src.disconnect(); } catch {}
    rec = null;
    $('#composer').classList.remove('recording'); $('#tmic').classList.remove('on'); $('#rtime').textContent = '0:00';
    if (r.mode === 'cancel') return;
    const blob = new Blob(r.chunks, { type: (r.mr.mimeType || 'audio/webm').split(';')[0] });
    const busy = r.target === 'chat' ? $('#composer') : null;
    const ph = input.placeholder;
    if (busy) { busy.classList.add('busy'); input.placeholder = 'Transcribing…'; }
    try {
      const res = await fetch('/api/transcribe' + (lang !== 'auto' ? `?lang=${lang}` : ''), { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
      const out = await res.json();
      if (!res.ok) throw new Error(out.detail || out.error || res.status);
      if (!out.text) throw new Error('heard nothing');
      if (r.target === 'term') { const ti = $('#tinput'); ti.value = (ti.value ? ti.value.replace(/\s*$/, ' ') : '') + out.text; ti.focus(); return; }
      const text = (input.value ? input.value.replace(/\s*$/, ' ') : '') + out.text;
      if (r.mode === 'send') { input.value = ''; autosize(); await send(text); }
      else { input.value = text; if (cur) drafts.set(cur.t, text); autosize(); input.focus(); input.setSelectionRange(text.length, text.length); }
    } catch (e) { note('Transcription failed: ' + e.message, 'bad'); setTimeout(() => !noteSticky && cur && updateNote(findT(cur.t) || {}), 4000); }
    finally { if (busy) { busy.classList.remove('busy'); input.placeholder = ph; } }
  }
  $('#mic').onclick = () => startRec('chat');
  $('#rstop').onclick = () => stopRec('edit');
  $('#rsend').onclick = () => stopRec('send');
  $('#rcancel').onclick = () => stopRec('cancel');
  $('#tmic').onclick = () => (rec ? stopRec('edit') : startRec('term'));

  // ---------- ⋯ menu ----------
  let showThinking = localStorage.thinking === '1';
  document.body.classList.toggle('show-thinking', showThinking);
  function closeMenu() { $('#menu').hidden = true; $('#menu').classList.remove('up'); }
  $('#more').onclick = (e) => {
    e.stopPropagation();
    const m = $('#menu');
    if (!m.hidden) return closeMenu();
    const items = [];
    if (cur && cur.mode === 'chat') {
      items.push(`<button data-act="thinking">${icon('brain')}Show thinking<span class="sw ${showThinking ? 'on' : ''}"></span></button>`);
    } else if (cur && cur.mode === 'term') {
      items.push(`<button data-act="select">${icon('select')}Select text</button>`);
    }
    items.push(`<button data-act="lang">${icon('mic')}Voice language<span class="val">${lang}</span></button>`);
    items.push('<hr>');
    items.push(`<button data-act="details">${icon('info')}Details</button>`);
    m.innerHTML = items.join('');
    const r = $('#more').getBoundingClientRect();
    m.style.top = r.bottom + 4 + 'px'; m.style.left = 'auto'; m.style.bottom = 'auto';
    m.style.right = Math.max(8, innerWidth - r.right) + 'px';
    m.hidden = false;
  };
  document.addEventListener('click', (e) => { if (!e.target.closest('#menu')) closeMenu(); });
  $('#menu').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pick) { closeMenu(); return $('#' + b.dataset.pick).click(); }
    const a = b.dataset.act;
    if (a === 'thinking') { showThinking = !showThinking; localStorage.thinking = showThinking ? '1' : '0'; document.body.classList.toggle('show-thinking', showThinking); b.querySelector('.sw').classList.toggle('on', showThinking); renderChat(); return; }
    if (a === 'lang') { lang = LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]; localStorage.lang = lang; b.querySelector('.val').textContent = lang; return; }
    closeMenu(); $('#sheet').hidden = true;
    if (a === 'details') details();
    if (a === 'select') selectText();
  });
  function sheet(title, html) { msel = null; $('#sheetttl').textContent = title; $('#sheetbody').innerHTML = html; $('#sheet').hidden = false; }
  $('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) $('#sheet').hidden = true; });
  function details() {
    const t = findT(cur.t) || {};
    const mp = chat.map || {};
    const m = chat.meta || {};
    const row = (k, v, cls = '') => (v ? `<dt>${k}</dt><dd class="${cls}">${esc(v)}</dd>` : '');
    sheet('Details', `<dl>${row('Terminal', t.address)}${row('Agent', t.agent)}${row('Workspace', t.where)}${row('cwd', home(t.cwd))}${row('Size', t.cols && `${t.cols}×${t.rows}`)}
      ${row('Transcript', mp.path ? (mp.exact ? '' : '⚠ guessed · ') + home(mp.path) : mp.how, mp.exact === false ? 'warn' : '')}${row('Mapping', mp.path ? mp.how : '')}
      ${row('Model', m.model && `${m.model}${m.effort ? ' · ' + m.effort : ''}`)}${row('Context', m.pct != null && `${m.pct}% · ${kfmt(m.tokens)} / ${kfmt(m.window)}`)}</dl>`);
  }

  // ---------- model switch ----------
  // The chip opens a sheet; the switch is typed into the agent's TUI by the server, and the chip
  // changes only when the transcript says the model changed.
  const EFF = { xhigh: 'Extra high' };
  const effName = (e) => EFF[e] || e[0].toUpperCase() + e.slice(1);
  let msel = null;
  async function modelSheet() {
    if (!cur || !isAgent(findT(cur.t))) return;
    sheet('Model', '<div class="mlist muted">Loading…</div>');
    const r = await fetch('/api/models?t=' + encodeURIComponent(cur.t)).then((x) => x.json()).catch(() => null);
    if (!r || !r.models) return sheet('Model', '<div class="muted">Could not load models.</div>');
    const c = r.current || {};
    const curId = r.models.find((m) => m.id === c.model || m.label === c.model)?.id;
    msel = { t: cur.t, kind: r.kind, models: r.models, model: curId || r.models[0].id, effort: (c.effort || '').toLowerCase(), curId, curEff: (c.effort || '').toLowerCase() };
    drawModelSheet();
  }
  function drawModelSheet(status = '') {
    const m = msel.models.find((x) => x.id === msel.model);
    if (!m.efforts.includes(msel.effort)) msel.effort = m.def && m.efforts.includes(m.def) ? m.def : m.efforts.includes('medium') ? 'medium' : m.efforts[0];
    const same = msel.model === msel.curId && msel.effort === msel.curEff;
    $('#sheetbody').innerHTML = `<div class="mlist">${msel.models.map((x) => `<button data-model="${esc(x.id)}" class="${x.id === msel.model ? 'on' : ''}">${icon(msel.kind === 'codex' ? 'codex' : 'agent')}<span>${esc(x.label)}</span>${x.id === msel.curId ? '<small>current</small>' : ''}${x.id === msel.model ? icon('check', 'ck') : ''}</button>`).join('')}</div>
      <div class="msec">Effort</div><div class="effs">${m.efforts.map((e) => `<button data-eff="${esc(e)}" class="${e === msel.effort ? 'on' : ''}">${esc(effName(e))}</button>`).join('')}</div>
      <div class="mfoot"><span class="mstat">${status}</span><button id="mgo" class="primary" ${same || msel.busy ? 'disabled' : ''}>${msel.busy ? 'Switching…' : 'Switch'}</button></div>`;
    $('#sheetttl').textContent = msel.kind === 'codex' ? 'Codex model' : 'Claude model';
  }
  $('#sheetbody').addEventListener('click', async (e) => {
    if (!msel) return;
    const bm = e.target.closest('[data-model]'), be = e.target.closest('[data-eff]');
    if (msel.busy) return;
    if (bm) { msel.model = bm.dataset.model; return drawModelSheet(); }
    if (be) { msel.effort = be.dataset.eff; return drawModelSheet(); }
    if (e.target.closest('#mgo')) {
      msel.busy = true; drawModelSheet('Typing into the terminal…');
      const r = await fetch('/api/model', { method: 'POST', body: JSON.stringify({ t: msel.t, model: msel.model === msel.curId ? null : msel.model, effort: msel.effort }) }).catch(() => null);
      const out = r && (await r.json().catch(() => ({})));
      msel.busy = false;
      if (r && r.ok) $('#sheet').hidden = true;
      else drawModelSheet(`<span class="err">${esc((out && out.message) || 'Switch failed')}</span>`);
    }
  });
  $('#chip').addEventListener('click', (e) => { e.stopPropagation(); modelSheet(); });

  // ---------- terminal ----------
  let term = null, fit = null, pws = null, termT = null, ro = null;
  // Colours follow the window's theme: background, foreground and cursor from bg2, fg and acc, and the 16 ANSI
  // colours from the theme's `ansi` array when it has one, else the first UI's.
  const ANSI = ['#1a1b21', '#f87171', '#4ade80', '#fbbf24', '#7aa2ff', '#c49bff', '#5fd4e0', '#d6d8e0', '#5c606d', '#ff8f8f', '#77eea0', '#ffd666', '#9db8ff', '#d7b8ff', '#8be6ee', '#ffffff'];
  const ANSI_KEYS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];
  const alpha = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  let theme = AM.ui.theme();
  function xtermTheme() {
    const th = theme || {};
    const ansi = Array.isArray(th.ansi) && th.ansi.length >= 16 ? th.ansi : ANSI;
    const out = { background: th.bg2, foreground: th.fg, cursor: th.acc, cursorAccent: th.bg2, selectionBackground: alpha(th.acc, 0.35) };
    ANSI_KEYS.forEach((k, i) => { out[k] = ansi[i]; });
    return out;
  }
  AM.on('theme', (th) => { theme = th; if (term) term.options.theme = xtermTheme(); });
  function openTerm(t) {
    renderPins();
    if (termT === t && pws && pws.readyState <= 1) { setTimeout(refit, 0); return; }
    closeTerm();
    termT = t;
    term = new Terminal({ fontSize: innerWidth < 600 ? 12.5 : 14, lineHeight: 1.12, fontFamily: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace', cursorBlink: true, scrollback: 5000, theme: xtermTheme(), allowProposedApi: true, macOptionIsMeta: true });
    fit = new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open($('#xterm'));
    fit.fit();
    pws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/pty?t=${encodeURIComponent(t)}&cols=${term.cols}&rows=${term.rows}`);
    pws.onmessage = (e) => term.write(e.data);
    pws.onclose = () => term && term.write('\r\n\x1b[2m[detached]\x1b[0m\r\n');
    term.onData((d) => tx(applyMods(d)));
    term.onResize(({ cols, rows }) => pws.readyState === 1 && pws.send(JSON.stringify({ type: 'resize', cols, rows })));
    // The container changes size with the divider, the layout modes, the key bar and the phone's keyboard:
    // one observer covers them all.
    ro = new ResizeObserver(() => refitSoon());
    ro.observe($('#xterm'));
    // Soft keyboard: don't pop it on a mere scroll; the ⌨ key or a tap opens it.
    if (!fine) term.textarea.setAttribute('inputmode', 'text');
  }
  let refitTimer;
  function refitSoon() { clearTimeout(refitTimer); refitTimer = setTimeout(refit, 60); }
  function refit() { const el = $('#xterm'); if (!term || !el.clientWidth || !el.clientHeight) return; try { fit.fit(); term.scrollToBottom(); } catch {} } // hidden: keep the size it had
  function closeTerm() {
    if (ro) ro.disconnect();
    if (pws) { pws.onclose = null; pws.close(); }
    if (term) term.dispose();
    term = fit = pws = termT = ro = null;
    $('#xterm').innerHTML = '';
  }
  const tx = (d) => pws && pws.readyState === 1 && pws.send(JSON.stringify({ type: 'in', data: d }));

  // Touch scrolling: scrollback in the normal buffer, wheel events when the app tracks the mouse.
  (() => {
    const el = $('#xterm');
    let y0 = null, acc = 0, moved = false;
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { y0 = e.touches[0].clientY; acc = 0; moved = false; } }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (y0 == null || !term) return;
      const y = e.touches[0].clientY;
      acc += y0 - y; y0 = y;
      const ch = term._core && term._core._renderService ? term._core._renderService.dimensions.css.cell.height : 16;
      const lines = Math.trunc(acc / ch);
      if (!lines) return;
      acc -= lines * ch; moved = true;
      e.preventDefault();
      if (term.buffer.active.type === 'normal') term.scrollLines(lines);
      else if (term.modes.mouseTrackingMode !== 'none') { const b = lines < 0 ? 64 : 65; tx(`\x1b[<${b};1;1M`.repeat(Math.min(Math.abs(lines), 5))); }
      else tx((lines < 0 ? '\x1b[A' : '\x1b[B').repeat(Math.min(Math.abs(lines), 5)));
    }, { passive: false });
    el.addEventListener('touchend', (e) => { if (moved) e.preventDefault(); y0 = null; }, { passive: false });
  })();

  // Extra keys, after Ovis: sticky Ctrl/Alt/Shift (tap = once, double-tap = lock), a second row on demand.
  const mods = { ctrl: 0, alt: 0, shift: 0 }; // 0 off, 1 once, 2 locked
  let moreKeys = localStorage.moreKeys === '1';
  const K = {
    kbd: { ic: 'kbd', label: 'Show keyboard' }, paste: { ic: 'paste', label: 'Paste into the input line' }, line: { ic: 'line', label: 'Input line' },
    esc: { t: 'Esc', d: '\x1b' }, tab: { t: 'Tab', d: '\t' }, ctrlc: { t: '^C', d: '\x03' }, enter: { ic: 'enter', d: '\r', label: 'Enter' },
    ctrl: { t: 'Ctrl', mod: 1 }, alt: { t: 'Alt', mod: 1 }, shift: { t: 'Shift', mod: 1 },
    pipe: { t: '|', d: '|' }, tilde: { t: '~', d: '~' }, slash: { t: '/', d: '/' }, dash: { t: '-', d: '-' },
    up: { ic: 'up', arrow: 'A', label: 'Up' }, down: { ic: 'down', arrow: 'B', label: 'Down' }, right: { ic: 'chev', arrow: 'C', label: 'Right' }, left: { ic: 'left', arrow: 'D', label: 'Left' },
    more: { ic: 'chevup', label: 'More keys' }, less: { ic: 'chevdown', label: 'Fewer keys' },
  };
  function keyBtn(id) {
    const k = K[id];
    const st = k.mod ? (mods[id] === 2 ? 'locked' : mods[id] === 1 ? 'armed' : '') : id === 'line' && !$('#tline').hidden ? 'on' : '';
    return `<button class="key ${st}" data-key="${id}" aria-label="${esc(k.label || k.t)}">${k.ic ? icon(k.ic) : esc(k.t)}</button>`;
  }
  function renderKeys() {
    const row = (scroll, fixed) => `<div class="krow"><div class="kscroll">${scroll.map(keyBtn).join('')}</div><div class="kfix">${fixed.map(keyBtn).join('')}</div></div>`;
    $('#keys').innerHTML = moreKeys
      ? row(['esc', 'tab', 'pipe', 'tilde', 'slash', 'dash', 'alt', 'shift'], ['up', 'less']) + row(['kbd', 'paste', 'line', 'ctrlc', 'ctrl', 'enter'], ['left', 'down', 'right'])
      : row(['kbd', 'paste', 'line', 'esc', 'tab', 'ctrlc', 'ctrl', 'alt', 'shift', 'enter', 'left', 'up', 'down', 'right'], ['more']);
  }
  renderKeys();
  function applyMods(d) {
    if (!mods.ctrl && !mods.alt && !mods.shift) return d;
    if (d.length === 1) {
      if (mods.shift) d = d.toUpperCase();
      if (mods.ctrl) { const c = d.toUpperCase().charCodeAt(0); if (c >= 64 && c <= 95) d = String.fromCharCode(c - 64); else if (d === ' ') d = '\x00'; }
      if (mods.alt) d = '\x1b' + d;
    }
    for (const m in mods) if (mods[m] === 1) mods[m] = 0;
    renderKeys();
    return d;
  }
  function arrow(a) {
    const m = 1 + (mods.shift ? 1 : 0) + (mods.alt ? 2 : 0) + (mods.ctrl ? 4 : 0);
    const d = m > 1 ? `\x1b[1;${m}${a}` : (term && term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[') + a;
    for (const k in mods) if (mods[k] === 1) mods[k] = 0;
    return d;
  }
  const lastTap = {};
  $('#keys').addEventListener('pointerdown', (e) => { if (e.target.closest('.key')) e.preventDefault(); }); // keep the soft keyboard where it is
  $('#keys').addEventListener('click', async (e) => {
    const b = e.target.closest('.key');
    if (!b || !term) return;
    const id = b.dataset.key;
    const k = K[id];
    if (navigator.vibrate) navigator.vibrate(8);
    if (k.mod) {
      const now = Date.now();
      mods[id] = mods[id] ? (now - (lastTap[id] || 0) < 350 && mods[id] === 1 ? 2 : 0) : 1;
      lastTap[id] = now;
      return renderKeys();
    }
    if (id === 'kbd') { term.focus(); return; }
    if (id === 'more' || id === 'less') { moreKeys = id === 'more'; localStorage.moreKeys = moreKeys ? '1' : '0'; renderKeys(); return; }
    if (id === 'line') { $('#tline').hidden = !$('#tline').hidden; renderKeys(); if (!$('#tline').hidden) $('#tinput').focus(); return; }
    if (id === 'paste') {
      $('#tline').hidden = false; renderKeys();
      try { const t = await navigator.clipboard.readText(); $('#tinput').value += t; } catch { toast('Paste with the keyboard into the line'); }
      $('#tinput').focus(); return;
    }
    if (k.arrow) tx(arrow(k.arrow));
    else tx(k.d.length === 1 && id !== 'enter' && id !== 'ctrlc' && id !== 'esc' && id !== 'tab' ? applyMods(k.d) : (() => { for (const m in mods) if (mods[m] === 1) mods[m] = 0; return mods.alt ? '\x1b' + k.d : k.d; })());
    renderKeys();
    b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 120);
  });
  // Input line: type with autocorrect and dictation, then insert or insert+Enter.
  function lineSend(enter) {
    const v = $('#tinput').value;
    if (!v && !enter) return;
    tx(v.includes('\n') ? `\x1b[200~${v}\x1b[201~` : v);
    if (enter) setTimeout(() => tx('\r'), 30);
    $('#tinput').value = '';
  }
  $('#tins').onclick = () => lineSend(false);
  $('#tenter').onclick = () => lineSend(true);
  $('#tinput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); lineSend(true); } });
  function selectText() {
    if (!term) return;
    const b = term.buffer.active;
    const lines = [];
    for (let i = 0; i < b.length; i++) lines.push(b.getLine(i).translateToString(true));
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    const text = lines.join('\n');
    sheet('Select text', `<div class="sheetact"><button id="copyall">Copy all</button></div><pre class="sel">${esc(text)}</pre>`);
    const body = $('#sheetbody'); body.scrollTop = body.scrollHeight;
    $('#copyall').onclick = async () => { if (await copy(text)) toast('Copied'); };
  }

  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); $('#sheet').hidden = true; } });
  syncSend(); dockHeight();
  onSelect();
}
