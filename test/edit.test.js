// Editing a file pane: lib/routes/edit.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { boot } = require('./helpers/core');

let t, S;
const file = (name) => path.join(t.folder, name);
const open = async (name, text) => {
  if (text != null) fs.writeFileSync(file(name), text);
  return (await t.api('/api/pane/open', { space: S, target: file(name) })).id;
};
const source = (id) => t.get('/api/pane/source?pane=' + id);
const refused = async (p, status) => assert.strictEqual((await p.then(() => ({}), (e) => e)).status, status);

test.before(async () => {
  t = await boot({ spaces: [{ name: 'Edit', tabs: 1 }] });
  S = t.spaces[0].id;
});
test.after(async () => { await t.stop(); });

test('a text pane reads with a version, and saves with the version it loaded', async () => {
  const id = await open('a.js', 'let a = 1;\n');
  const s = await source(id);
  assert.strictEqual(s.text, 'let a = 1;\n');
  assert.strictEqual(s.editable, true);
  const { version } = await t.api('/api/pane/save', { pane: id, text: 'let a = 2;\n', version: s.version });
  assert.strictEqual(fs.readFileSync(file('a.js'), 'utf8'), 'let a = 2;\n');
  assert.strictEqual((await source(id)).version, version);
  // A second save from the first version is stale.
  await refused(t.api('/api/pane/save', { pane: id, text: 'x', version: s.version }), 409);
  assert.strictEqual(fs.readFileSync(file('a.js'), 'utf8'), 'let a = 2;\n');
});

test('a file changed on disk refuses the save, and force overwrites it', async () => {
  const id = await open('b.md', '# b\n');
  const s = await source(id);
  fs.writeFileSync(file('b.md'), '# changed elsewhere\n');
  await refused(t.api('/api/pane/save', { pane: id, text: '# mine\n', version: s.version }), 409);
  assert.strictEqual(fs.readFileSync(file('b.md'), 'utf8'), '# changed elsewhere\n');
  await t.api('/api/pane/save', { pane: id, text: '# mine\n', version: s.version, force: true });
  assert.strictEqual(fs.readFileSync(file('b.md'), 'utf8'), '# mine\n');
});

test('only text panes, and only their own file', async () => {
  fs.writeFileSync(file('pic.png'), 'x');
  const pic = await open('pic.png');
  await refused(source(pic), 400);
  await refused(t.api('/api/pane/save', { pane: pic, text: 'x', version: 'missing', force: true }), 400);
  await refused(t.api('/api/pane/save', { pane: 'nope', text: 'x', force: true }), 404);
  const browser = (await t.api('/api/pane/open', { space: S, target: 'schedules' })).id;
  await refused(t.api('/api/pane/save', { pane: browser, text: 'x', force: true }), 400);
  // A path in the body is not where it goes.
  const id = await open('c.txt', 'c\n');
  const s = await source(id);
  await t.api('/api/pane/save', { pane: id, path: file('elsewhere.txt'), text: 'd\n', version: s.version });
  assert.ok(!fs.existsSync(file('elsewhere.txt')));
  assert.strictEqual(fs.readFileSync(file('c.txt'), 'utf8'), 'd\n');
});

test('binary and non-UTF-8 text', async () => {
  const bin = await open('d.txt', Buffer.from([0x61, 0, 0x62]));
  await refused(source(bin), 415);
  const latin = await open('e.txt', Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
  assert.strictEqual((await source(latin)).editable, false);
});

test('a write from another origin is refused', async () => {
  const id = await open('f.txt', 'f\n');
  const r = await fetch(t.url + '/api/pane/save', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ pane: id, text: 'x', force: true }) });
  assert.strictEqual(r.status, 403);
  assert.strictEqual(fs.readFileSync(file('f.txt'), 'utf8'), 'f\n');
});
