// Editing a file pane (docs/internals.md, "Editing a file pane"). A pane's text is read with its version, a hash
// of the bytes on disk; a save sends back the version it loaded, and is refused when the file has changed since.
// The write goes only to that pane's own file.
const fs = require('fs');
const crypto = require('crypto');

const MAX = 5 * 1024 * 1024; // the same limit the text viewers have
const fail = (status, message, extra) => Object.assign(new Error(message), { status }, extra);
const versionOf = (buf) => (buf ? crypto.createHash('sha1').update(buf).digest('hex') : 'missing');
// Kinds that are not text. Their panes stay viewers.
const NOT_TEXT = new Set(['binary', 'image', 'audio', 'video', 'pdf', 'url']);

function readBody(req, max) {
  return new Promise((ok, no) => {
    const b = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > max) { no(fail(413, 'too large')); req.destroy(); } else b.push(d); });
    req.on('end', () => {
      try { const v = JSON.parse(Buffer.concat(b).toString('utf8') || '{}'); ok(v && typeof v === 'object' ? v : {}); } catch { no(fail(400, 'body is not JSON')); }
    });
    req.on('error', no);
  });
}

module.exports = (ctx) => {
  const { store } = ctx;
  function filePane(id) {
    for (const sp of Object.values(store.state.spaces)) {
      const p = (sp.panes || []).find((x) => x.id === id);
      if (p) {
        if (!p.path || NOT_TEXT.has(p.kind)) throw fail(400, 'not a text file pane');
        return p;
      }
    }
    throw fail(404, 'no such pane');
  }
  const read = (file) => { try { return fs.readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

  // { text, version, editable, why? }. Text that is not UTF-8 would not survive a save, so it is shown but not editable.
  ctx.route('GET', '/api/pane/source', async ({ url }) => {
    const pane = filePane(url.searchParams.get('pane'));
    let stat;
    try { stat = fs.statSync(pane.path); } catch { throw fail(404, 'The file is gone from disk.'); }
    if (!stat.isFile()) throw fail(404, 'The file is gone from disk.');
    if (stat.size > MAX) throw fail(413, 'Text preview limited to 5 MiB.');
    const buf = read(pane.path);
    if (!buf) throw fail(404, 'The file is gone from disk.');
    if (buf.includes(0)) throw fail(415, 'Binary file.');
    const text = buf.toString('utf8');
    const utf8 = Buffer.from(text, 'utf8').equals(buf);
    return { text, version: versionOf(buf), editable: utf8, ...(utf8 ? {} : { why: 'Not UTF-8 text: read only.' }) };
  });

  // { pane, text, version, force? } → { version }. 409 with the version on disk when it is not the one loaded.
  ctx.route('POST', '/api/pane/save', async ({ req }) => {
    const body = await readBody(req, MAX * 2);
    if (typeof body.pane !== 'string' || typeof body.text !== 'string') throw fail(400, 'need pane and text');
    const pane = filePane(body.pane);
    const out = Buffer.from(body.text, 'utf8');
    if (out.length > MAX) throw fail(413, 'too large: the editor saves up to 5 MiB');
    const now = versionOf(read(pane.path));
    if (!body.force && body.version !== now) throw fail(409, 'The file changed on disk since it was loaded.', { version: now });
    fs.writeFileSync(pane.path, out);
    return { version: versionOf(out) };
  }, { raw: true });
};
