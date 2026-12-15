const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { boot } = require('./helpers/core');

let t;
test.before(async () => { t = await boot(); });
test.after(async () => { await t.stop(); });

test('HTTP writes reject foreign origins on old and new routes, but allow local clients', async () => {
  const to = t.spaces[0].tabs[0].terminal;
  for (const origin of ['https://evil.example', 'null', 'not a url']) {
    for (const [path, body] of [['/api/say', { to, text: 'foreign' }], ['/api/theme', { theme: 'dracula' }]]) {
      const r = await fetch(t.url + path, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal(r.status, 403, `${path}: ${origin}`);
    }
  }
  for (const origin of [undefined, t.url]) {
    const headers = { 'content-type': 'application/json' };
    if (origin) headers.origin = origin;
    const r = await fetch(t.url + '/api/say', { method: 'POST', headers, body: JSON.stringify({ to, text: 'allowed' }) });
    assert.equal(r.status, 200);
  }
});

test('WebSocket upgrades enforce the same origin rule for live and terminal sockets', async () => {
  const connect = (path, origin) => new Promise((resolve, reject) => {
    const ws = new WebSocket(t.url.replace('http', 'ws') + path, origin === undefined ? {} : { origin });
    ws.once('open', () => { ws.close(); resolve(101); });
    ws.once('unexpected-response', (_req, res) => { res.resume(); resolve(res.statusCode); });
    ws.once('error', reject);
  });
  for (const path of ['/live', `/pty?t=${t.spaces[0].tabs[0].terminal}`]) {
    for (const origin of ['https://evil.example', 'null', 'not a url']) assert.equal(await connect(path, origin), 403);
    for (const origin of [undefined, t.url]) assert.equal(await connect(path, origin), 101);
  }
});
