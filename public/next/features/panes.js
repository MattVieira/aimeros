// Panes: the right half. A strip with one handle per pane of the space, an address line, and the active pane.
// Everything is drawn from AM.state. The one thing kept here is the DOM node of each pane: it is made the first
// time the pane is active and stays, hidden, until the pane leaves the state, so a page keeps its scroll and
// its state across pane and space switches. A node is never moved either: moving an iframe reloads it.
export function mount(AM) {
  const { esc, icon, toast, isPhone } = AM.ui;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const strip = $('#panestrip'), addr = $('#addr'), view = $('#view');
  // Own instances: the chat configures the global marked and DOMPurify for its own markup.
  const md = new window.marked.Marked({ gfm: true });
  const purify = window.DOMPurify(window);

  // ---------- what to show ----------
  // `local` is what a click just asked for. It is drawn at once and dropped when the next state arrives.
  let local = null;
  function cur() {
    const sp = AM.space();
    if (!sp) return null;
    const mine = local && local.space === sp.id && local.rev === AM.state.rev ? local : sp;
    return { sp, panes: mine.panes, active: mine.active };
  }
  const findPane = (id) => { for (const s of AM.state.spaces) { const p = s.panes.find((x) => x.id === id); if (p) return p; } return null; };
  const spaceOfPane = (id) => AM.state.spaces.find((s) => s.panes.some((p) => p.id === id)) || null;

  const base = (path) => String(path || '').split('/').filter(Boolean).pop() || '';
  const urlOf = (p) => { try { return new URL(p.url); } catch { return null; } };
  const bare = (url) => String(url || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  // The path as the space sees it: its folder's name, then the way down from there.
  function source(p, sp) {
    if (p.kind === 'url') return { text: bare(p.url), html: esc(bare(p.url)) };
    const folder = String((sp && sp.folder) || '').replace(/\/+$/, '');
    if (folder && p.path.startsWith(folder + '/')) {
      const rel = p.path.slice(folder.length + 1);
      return { text: `${base(folder)}/${rel}`, html: `<b>${esc(base(folder))}/</b>${esc(rel)}` };
    }
    return { text: p.path, html: esc(p.path) };
  }
  const fileUrl = (p) => `/pane/${p.id}/f/${encodeURIComponent(base(p.path))}`;
  // An html pane opens on the /f/ address, so the files beside it still resolve in the new tab.
  const outside = (p) => (p.kind === 'url' ? p.url : p.kind === 'html' ? fileUrl(p) : `/pane/${p.id}/raw`);

  // A site's own favicon. One that failed once is not asked for again.
  const noFav = new Set();
  const fav = (p) => { const u = urlOf(p); return u && !noFav.has(u.origin) ? `<img class="fav-img" src="${esc(u.origin)}/favicon.ico" data-origin="${esc(u.origin)}" alt="" referrerpolicy="no-referrer">` : ''; };
  const paneIcon = (p) => (p.kind === 'url' ? fav(p) || icon('globe') : icon(p.kind === 'html' ? 'code' : p.kind === 'image' ? 'image' : 'file'));
  const letter = (p) => { const u = urlOf(p); return ((u && u.host.replace(/^www\./, '')) || p.title || '?')[0].toUpperCase(); };
  // An <img> error does not bubble, so both listeners capture.
  function favFailed(e) {
    const img = e.target;
    if (!img.matches || !img.matches('img.fav-img')) return;
    noFav.add(img.dataset.origin);
    const holder = img.closest('[data-pane]'), p = holder && findPane(holder.dataset.pane);
    if (img.closest('.bcard')) img.replaceWith(p ? letter(p) : '');
    else img.outerHTML = icon('globe');
  }
  strip.addEventListener('error', favFailed, true);
  view.addEventListener('error', favFailed, true);

  // ---------- the strip ----------
  strip.innerHTML = `<div class="ptabs noscroll" data-reorder="panes" role="tablist"></div><button class="ib sm" data-add aria-label="Add a pane">${icon('plus')}</button>`;
  const tabs = $('.ptabs', strip), plus = $('[data-add]', strip);
  let stripHtml = null, stripState = null, stripOn = null;
  function drawStrip(c) {
    if (AM.ui.busy(strip)) return;
    plus.hidden = !c;
    const html = c ? c.panes.map((p) => {
      const src = source(p, c.sp).text;
      return `<div class="ptab ${p.id === c.active ? 'on' : ''}" data-pane="${esc(p.id)}" data-rid="${esc(p.id)}" data-rn role="tab" title="${esc(src)}"><span class="ti ${esc(p.kind)}">${paneIcon(p)}</span><span class="tt" data-rename="pane:${esc(p.id)}">${esc(p.title)}</span><button class="tx" data-close aria-label="Close pane">${icon('x')}</button></div>`;
    }).join('') : '';
    // A push that changes nothing here leaves the handles alone. The same state coming again is the gesture
    // engine asking for a redraw: a name or an order it left on screen has to go back to what the state says.
    const again = AM.state === stripState;
    stripState = AM.state;
    if (html === stripHtml && !again) return;
    tabs.innerHTML = stripHtml = html;
    const on = $('.ptab.on', tabs);
    if (on && c.active !== stripOn && tabs.scrollWidth > tabs.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    stripOn = c ? c.active : null;
  }

  // ---------- one node per pane ----------
  const nodes = new Map(); // pane id -> its node
  // A site that refuses framing, and an http page under an https aimeros (the browser would block it).
  const blocked = (p) => p.frameable === false || (/^http:/i.test(p.url || '') && location.protocol === 'https:');
  const shapeOf = (p) => (p.kind === 'url' ? (blocked(p) ? 'card' : 'frame') : p.kind);

  function card(p) {
    const u = urlOf(p), host = u ? u.host : bare(p.url);
    const why = p.frameable === false ? `${host} blocks embedding` : 'An http:// page cannot show inside https:// aimeros';
    return `<div class="bcard"><div class="fav">${fav(p) || esc(letter(p))}</div><h3>${esc(p.title)}</h3><div class="burl">${esc(bare(p.url))}</div>
      <div class="why" title="${esc(p.reason || '')}">${icon('shield')}<span>${esc(why)}</span></div>${p.frameable === false && p.reason ? `<div class="reason">${esc(p.reason)}</div>` : ''}
      <div class="acts"><a class="primary" href="${esc(p.url)}" target="_blank" rel="noopener">Open in browser${icon('ext')}</a><button data-copyurl="${esc(p.url)}">${icon('copy')}Copy link</button></div></div>`;
  }

  // Links and pictures in a markdown file are relative to the file, not to aimeros.
  function rebase(root, p) {
    const rel = (v) => v && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(v);
    for (const a of $$('a[href]', root)) {
      const h = a.getAttribute('href');
      if (h.startsWith('#')) continue;
      if (rel(h)) a.setAttribute('href', `/pane/${p.id}/f/${h.replace(/^\.\//, '')}`);
      a.target = '_blank'; a.rel = 'noopener';
    }
    for (const im of $$('img[src]', root)) { const s = im.getAttribute('src'); if (rel(s)) im.setAttribute('src', `/pane/${p.id}/f/${s.replace(/^\.\//, '')}`); }
  }

  // Reads the file again and draws it where the reader was.
  async function load(n, p) {
    const seq = n.seq = (n.seq || 0) + 1;
    let text = null, err = '';
    try {
      const r = await fetch(`/pane/${p.id}/raw`, { cache: 'no-store' });
      if (r.ok) text = await r.text(); else err = r.status === 404 ? 'The file is gone from disk.' : `Could not read the file (${r.status}).`;
    } catch { err = 'Could not reach aimeros.'; }
    if (n.seq !== seq || nodes.get(p.id) !== n) return;
    const top = n.scrollTop, left = n.scrollLeft;
    const box = n.firstElementChild;
    if (text == null) { if (!box.childNodes.length) box.innerHTML = `<p class="pnote">${esc(err)}</p>`; return; }
    if (p.kind === 'md') {
      // Built off the page first, so a picture is fetched from its rebased address only.
      const t = document.createElement('template');
      t.innerHTML = purify.sanitize(md.parse(text));
      rebase(t.content, p);
      box.replaceChildren(t.content);
    } else box.textContent = text;
    n.scrollTop = top; n.scrollLeft = left;
    n.dataset.loaded = String(seq);
  }

  function fill(n, p) {
    const shape = shapeOf(p);
    n.dataset.shape = shape;
    n.className = `pane ${shape}${n.classList.contains('on') ? ' on' : ''}`;
    const title = esc(p.title);
    if (shape === 'md') { n.innerHTML = '<div class="doc"></div>'; load(n, p); }
    else if (shape === 'text') { n.innerHTML = '<pre class="txt"></pre>'; load(n, p); }
    else if (shape === 'image') n.innerHTML = `<img src="/pane/${esc(p.id)}/raw" alt="${title}">`;
    else if (shape === 'html') n.innerHTML = `<iframe sandbox="allow-scripts allow-forms allow-popups" src="${esc(fileUrl(p))}" title="${title}"></iframe>`;
    else if (shape === 'frame') n.innerHTML = `<iframe src="${esc(p.url)}" title="${title}" referrerpolicy="no-referrer"></iframe>`;
    else n.innerHTML = card(p);
  }
  function make(p) {
    const n = document.createElement('div');
    n.dataset.pane = p.id;
    view.appendChild(n);
    nodes.set(p.id, n);
    fill(n, p);
    return n;
  }
  function reload(id) {
    const n = nodes.get(id), p = AM.state && findPane(id);
    if (!n || !p) return;
    const shape = n.dataset.shape;
    if (shape === 'md' || shape === 'text') return load(n, p);
    if (shape === 'image') {
      const img = $('img', n), top = n.scrollTop, left = n.scrollLeft;
      img.onload = () => { n.scrollTop = top; n.scrollLeft = left; };
      img.src = `/pane/${p.id}/raw?${Date.now()}`;
    } else if (shape === 'html' || shape === 'frame') {
      // Setting the address again is the one reload a page in another origin allows.
      const f = $('iframe', n);
      f.src = f.getAttribute('src');
    }
  }

  const empty = document.createElement('div');
  empty.className = 'pempty';
  view.appendChild(empty);
  let emptyKey = null;
  function drawEmpty(c) {
    const key = !c ? 'nospace' : !c.panes.length ? 'none' : !c.panes.some((p) => p.id === c.active) ? 'pick' : '';
    empty.hidden = !key;
    if (key === emptyKey) return;
    emptyKey = key;
    empty.innerHTML = key === 'nospace' ? '<h3>No space here</h3><p>Panes belong to a space, and this terminal is in none.</p>'
      : key === 'none' ? `<h3>No panes in this space</h3><p>Open a file or a page beside the conversation. An agent can too, with <code>aimeros pane open</code>.</p><button data-add>${icon('plus')}Add a pane</button>`
      : key === 'pick' ? '<h3>No pane picked</h3><p>Pick one from the strip above.</p>' : '';
  }

  function drawView(c) {
    const all = new Set();
    for (const s of AM.state.spaces) for (const p of s.panes) all.add(p.id);
    for (const [id, n] of nodes) if (!all.has(id)) { n.remove(); nodes.delete(id); }
    const here = new Set(c ? c.panes.map((p) => p.id) : []);
    for (const [id, n] of nodes) if (!here.has(id)) n.classList.remove('on');
    (c ? c.panes : []).forEach((p, i) => {
      let n = nodes.get(p.id);
      if (!n && p.id === c.active) n = make(p);
      if (!n) return;
      if (n.dataset.shape !== shapeOf(p)) fill(n, p); // the framing check came back: the iframe gives way to the card
      n.style.order = i + 1;
      n.classList.toggle('on', p.id === c.active);
    });
    drawEmpty(c);
  }

  // ---------- the address line ----------
  let addrHtml = null;
  function drawAddr(c) {
    const p = c && c.panes.find((x) => x.id === c.active);
    const html = p ? `<div class="src">${icon(p.kind === 'url' ? 'globe' : 'folder')}<span>${source(p, c.sp).html}</span>${p.kind === 'url' ? '' : '<span class="live">live</span>'}</div><button class="ib sm" data-reload="${esc(p.id)}" aria-label="Reload">${icon('reload')}</button><a class="ib sm" data-popout href="${esc(outside(p))}" target="_blank" rel="noopener" aria-label="Open in browser">${icon('ext')}</a>` : '';
    if (html !== addrHtml) addr.innerHTML = addrHtml = html;
  }

  function render() {
    if (!AM.state) return;
    const c = cur();
    drawStrip(c);
    drawView(c);
    drawAddr(c);
  }

  // ---------- clicks ----------
  // The result is drawn before the request goes out. A refusal puts the state back.
  function ask(path, id, next) {
    const c = cur();
    if (!c) return;
    local = { space: c.sp.id, rev: AM.state.rev, ...next(c) };
    render();
    AM.api(path, { space: c.sp.id, pane: id }).catch(() => { local = null; render(); });
  }
  const switchTo = (id) => { const c = cur(); if (c && c.active !== id) ask('/api/pane/switch', id, (x) => ({ panes: x.panes, active: id })); };
  // The same neighbour the store picks: the one to the right, else the one to the left.
  const closePane = (id) => ask('/api/pane/close', id, (c) => {
    const i = c.panes.findIndex((p) => p.id === id), panes = c.panes.filter((p) => p.id !== id);
    return { panes, active: c.active === id ? ((panes[i] || panes[i - 1] || {}).id || null) : c.active };
  });

  strip.addEventListener('click', (e) => {
    if (e.target.closest('.editing')) return;
    if (e.target.closest('[data-add]')) return openAdder();
    const tab = e.target.closest('.ptab');
    if (!tab) return;
    if (e.target.closest('[data-close]')) return closePane(tab.dataset.pane);
    switchTo(tab.dataset.pane);
  });
  addr.addEventListener('click', (e) => { const b = e.target.closest('[data-reload]'); if (b) reload(b.dataset.reload); });
  view.addEventListener('click', (e) => {
    if (e.target.closest('[data-add]')) return openAdder();
    const cp = e.target.closest('[data-copyurl]');
    if (cp) Promise.resolve().then(() => navigator.clipboard.writeText(cp.dataset.copyurl)).then(() => toast('Link copied'), () => toast('Could not copy the link'));
  });

  // ---------- the picker ----------
  async function openTarget(space, target) {
    AM.ui.closeOverlays();
    try { await AM.api('/api/pane/open', { space, target }); } catch { return; }
    // You asked for it, so on the phone you are taken to it. A pane an agent opens leaves you where you are.
    if (isPhone()) AM.phone('panes');
  }
  function openAdder() {
    const sp = AM.space();
    if (!sp) return;
    const d = document.createElement('div');
    d.id = 'adder'; d.className = 'dyn';
    const name = base(sp.folder);
    d.innerHTML = `<div class="urlrow"><label class="field">${icon('link')}<input id="addurl" placeholder="Paste a URL" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label><button class="go" id="addgo">Open</button></div>
      <div class="fhead"><span class="lab">${name ? `Files in ${esc(name)}` : 'Files'}</span><label class="field">${icon('search')}<input id="addq" placeholder="Filter" autocomplete="off" spellcheck="false"></label></div><div class="files"><div class="dir">Looking…</div></div>`;
    AM.ui.sheet(d, { clear: !isPhone() });
    const r = plus.getBoundingClientRect();
    // Under the +, opening to the right so it stays over the panes, and pulled back in at the window's edge.
    if (!isPhone() && r.width) { d.style.top = `${r.bottom + 6}px`; d.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 388))}px`; }
    else if (!isPhone()) { const v = view.getBoundingClientRect(); d.style.top = `${v.top + 12}px`; d.style.left = `${Math.max(8, v.right - 392)}px`; }

    const files = $('.files', d), q = $('#addq', d), urlIn = $('#addurl', d);
    let folder = null, seq = 0;
    async function list() {
      const n = ++seq;
      let out;
      try { out = await AM.get(`/api/files?space=${encodeURIComponent(sp.id)}&q=${encodeURIComponent(q.value.trim())}`); } catch { out = { folder: null, files: [], failed: true }; }
      if (n !== seq || !d.isConnected) return;
      folder = out.folder;
      const now = AM.state.spaces.find((s) => s.id === sp.id);
      const open = new Set((now ? now.panes : []).map((p) => p.path).filter(Boolean));
      const root = String(folder || '').replace(/\/+$/, '');
      let last = null;
      files.innerHTML = out.files.map((f) => {
        const cut = f.lastIndexOf('/'), dir = cut < 0 ? '' : f.slice(0, cut + 1), leaf = f.slice(cut + 1);
        const html = /\.html?$/i.test(leaf), isOpen = open.has(`${root}/${f}`);
        const head = dir === last ? '' : `<div class="dir">${icon('folder')}${esc(base(root))}/${esc(dir)}</div>`;
        last = dir;
        return `${head}<button class="file ${html ? 'html' : ''} ${isOpen ? 'open' : ''}" data-rel="${esc(f)}">${icon(html ? 'code' : 'file')}<span>${esc(leaf)}</span><small>${isOpen ? 'open' : html ? 'live html' : 'markdown'}</small></button>`;
      }).join('') || `<div class="dir">${out.failed ? 'Could not list the files.' : !folder ? 'This space has no folder.' : 'No files match.'}</div>`;
    }
    let timer = 0;
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(list, 120); };
    const go = () => {
      let v = urlIn.value.trim();
      if (!v) return;
      if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      let u = null;
      try { u = new URL(v); } catch {}
      if (!u || !u.host) return toast('Not a URL');
      openTarget(sp.id, u.href);
    };
    $('#addgo', d).onclick = go;
    urlIn.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    urlIn.onpaste = () => setTimeout(go, 0);
    // A file that is already open is switched to: the server answers an open of it with the pane it has.
    files.onclick = (e) => { const f = e.target.closest('.file'); if (f && folder) openTarget(sp.id, `${folder.replace(/\/+$/, '')}/${f.dataset.rel}`); };
    list();
    if (!isPhone()) urlIn.focus();
  }

  // ---------- rename, reorder ----------
  AM.ui.rename.register('pane', {
    get: (id) => (findPane(id) || {}).title,
    set: (id, title) => AM.api('/api/pane/rename', { space: (spaceOfPane(id) || {}).id, pane: id, title }),
    to: 'in aimeros',
  });
  AM.ui.reorder.register('panes', { commit: (ids) => AM.api('/api/pane/order', { space: AM.sel.space, ids }), to: 'in aimeros' });

  // ---------- what an agent did ----------
  const convTitle = (address) => {
    for (const list of [...AM.state.spaces.map((s) => s.convs), AM.state.loose]) { const c = list.find((x) => x.address === address); if (c) return c.title; }
    return address;
  };
  AM.on('act', (a) => {
    if (!a || !a.by || a.by === 'user' || a.space !== AM.sel.space) return;
    const verb = a.kind === 'pane.open' ? (!a.existed ? 'opened' : a.background ? null : 'switched to') : a.kind === 'pane.switch' ? 'switched to' : a.kind === 'pane.close' ? 'closed' : null;
    if (verb) toast(`${convTitle(a.by)} ${verb} ${a.title}`);
  });

  AM.on('pane.changed', (m) => reload(m.id));
  AM.on('panes.add', openAdder); // for another feature that wants to offer the picker
  AM.on('state', render);
  AM.on('select', render);
  render();
}
