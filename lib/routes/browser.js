// The browser: a start page (a built-in pane of kind 'browser') or a url pane moves to another address.
// The pane keeps its id and its place; it becomes (or stays) an ordinary url pane, and the framing check runs again.
// Each space keeps a short list of the addresses it went to, for the start page (docs/internals.md, "Browser").
const fs = require('fs');
const path = require('path');
const frame = require('../frame');

const fail = (status, message) => Object.assign(new Error(message), { status });
const RECENT_KEPT = 12;

// What a person types into an address field → a full http(s) URL, or null.
// No scheme: http for this machine and bare IP addresses (a dev server), https for the rest.
function address(text) {
  let s = String(text || '').trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (/^(localhost|\d+\.\d+\.\d+\.\d+|\[[0-9a-f:]+\])(:|\/|$)/i.test(s) ? 'http://' : 'https://') + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
  // A bare word ("foo") is not a host anyone means; localhost is.
  if (!u.hostname.includes('.') && !u.hostname.includes(':') && u.hostname !== 'localhost') return null;
  return u.href;
}
const titleOf = (href) => { const u = new URL(href); return u.host + (u.pathname === '/' ? '' : u.pathname); };

module.exports = (ctx) => {
  const { store } = ctx;
  const who = (body) => (typeof body.terminal === 'string' && body.terminal) || 'user';
  const panesOf = (spaceId) => (store.state.spaces[spaceId] || { panes: [] }).panes;

  // ---- recent addresses, per space, newest first; a small file beside the state ----
  const FILE = path.join(ctx.STATE, 'browser-recent.json');
  let recent = {};
  try { recent = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch {}
  function remember(spaceId, url, title) {
    const list = (recent[spaceId] || []).filter((r) => r.url !== url);
    recent[spaceId] = [{ url, title, at: Date.now() }, ...list].slice(0, RECENT_KEPT);
    // Not worth failing a navigation over.
    fs.writeFile(FILE, JSON.stringify(recent), () => {});
  }

  // `pane`: an id, or a title that exactly one pane of the space carries (as in lib/routes/panes.js).
  function paneFor(spaceId, ref) {
    const panes = panesOf(spaceId);
    const byId = panes.find((p) => p.id === ref);
    if (byId) return byId;
    const hits = panes.filter((p) => p.title === ref);
    if (hits.length === 1) return hits[0];
    if (!hits.length) throw fail(404, `no pane "${ref}" in this space`);
    throw fail(409, `${hits.length} panes are titled "${ref}": ${hits.map((p) => p.id).join(', ')}`);
  }

  ctx.route('POST', '/api/pane/navigate', async ({ body }) => {
    const space = ctx.spaceFor(body);
    if (typeof body.pane !== 'string' || !body.pane) throw fail(400, 'need pane: an id or a title');
    const url = address(body.url);
    if (!url) throw fail(400, `not a web address: ${body.url == null ? '' : body.url}`);
    const pane = paneFor(space.id, body.pane);
    if (pane.kind !== 'url' && pane.kind !== 'browser') throw fail(400, `pane "${pane.title}" is a ${pane.kind} pane: only a browser or a web page pane can go to an address`);
    const title = titleOf(url);
    store.apply({ op: 'pane.patch', space: space.id, id: pane.id, patch: { kind: 'url', url, title, frameable: null, reason: null } });
    remember(space.id, url, title);
    ctx.act('pane.navigate', space.id, { by: who(body), pane: pane.id, title, url });
    // In the background, as on open. A check for an address the pane has since left is dropped by the store.
    frame.check(url).then((patch) => store.apply({ op: 'pane.patch', space: space.id, id: pane.id, url, patch })).catch((e) => console.error('frame check', e.message));
    return { id: pane.id, url };
  });

  ctx.route('GET', '/api/browser/recent', async ({ url }) => {
    const space = ctx.spaceFor({ space: url.searchParams.get('space'), terminal: url.searchParams.get('terminal') });
    return { space: space.id, recent: recent[space.id] || [] };
  });
};

module.exports.address = address;
