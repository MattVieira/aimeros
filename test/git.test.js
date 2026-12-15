// The Changes pane's route: GET /api/git on a scratch server, the folder first not a repo, then one.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { boot } = require('./helpers/core');
const { parseStatus, parseNumstat, splitPatch } = require('../lib/routes/git');

let t, S;
const g = (...a) => execFileSync('git', a, { cwd: t.folder, stdio: 'pipe' });
const ask = (since) => t.get(`/api/git?space=${S}${since ? `&since=${since}` : ''}`);
test.before(async () => { t = await boot(); S = t.spaces[0].id; });
test.after(async () => { await t.stop(); });

test('parsers: porcelain v2 with a rename, numstat with a binary and a rename, a patch split per file', () => {
  const st = parseStatus('# branch.oid abc\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +2 -1\0'
    + '1 .M N... 100644 100644 100644 a a sp ace.txt\0' + '2 R. N... 100644 100644 100644 a a R100 new.txt\0old.txt\0' + '? un.txt\0');
  assert.deepEqual(st.branch, { head: 'main', oid: 'abc', upstream: 'origin/main', ahead: 2, behind: 1 });
  assert.deepEqual(st.entries, [{ xy: '.M', path: 'sp ace.txt' }, { xy: 'R.', path: 'new.txt', orig: 'old.txt' }, { xy: '??', path: 'un.txt' }]);
  const n = parseNumstat('1\t2\ta.txt\0-\t-\tb.bin\0' + '3\t0\t\0old.txt\0new.txt\0');
  assert.deepEqual([...n], [['a.txt', { added: 1, removed: 2 }], ['b.bin', { binary: true }], ['new.txt', { added: 3, removed: 0 }]]);
  const p = splitPatch('diff --git a/x b/x\nindex 1..2\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/s p b/s p\n--- a/s p\t\n+++ b/s p\t\n@@ -0,0 +1 @@\n+z\n');
  assert.deepEqual([...p], [['x', ['@@ -1 +1 @@', '-a', '+b']], ['s p', ['@@ -0,0 +1 @@', '+z']]]);
});

test('a folder that is not a repository says so', async () => {
  const d = await ask();
  assert.equal(d.repo, false);
  assert.equal(d.reason, 'not a git repository');
});

test('a repository: branch, staged, unstaged, untracked, binary, too big; since= answers same until a file changes', async () => {
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'test@example.com'); g('config', 'user.name', 'test');
  fs.writeFileSync(path.join(t.folder, 'a.txt'), 'one\ntwo\nthree\n');
  fs.writeFileSync(path.join(t.folder, 'pic.bin'), Buffer.from([0, 1, 2, 3]));
  fs.writeFileSync(path.join(t.folder, 'gone.txt'), 'bye\n');
  g('add', '.'); g('commit', '-qm', 'first');
  fs.writeFileSync(path.join(t.folder, 'a.txt'), 'one\nTWO\nthree\n');
  fs.writeFileSync(path.join(t.folder, 'pic.bin'), Buffer.from([0, 9, 9]));
  g('rm', '-q', 'gone.txt');
  fs.writeFileSync(path.join(t.folder, 'new.txt'), 'hello\n');
  fs.writeFileSync(path.join(t.folder, 'huge.txt'), Array.from({ length: 3000 }, (_, i) => i).join('\n'));
  const d = await ask();
  assert.equal(d.repo, true);
  assert.equal(d.branch, 'main');
  assert.equal(d.upstream, null);
  assert.deepEqual(d.staged.map((f) => [f.path, f.code, f.lines]), [['gone.txt', 'D', ['@@ -1 +0,0 @@', '-bye']]]);
  const a = d.unstaged.find((f) => f.path === 'a.txt');
  assert.deepEqual([a.added, a.removed], [1, 1]);
  assert.ok(a.lines.includes('-two') && a.lines.includes('+TWO'));
  assert.equal(d.unstaged.find((f) => f.path === 'pic.bin').binary, true);
  assert.deepEqual(d.untracked.find((f) => f.path === 'new.txt').lines, ['@@ -0,0 +1,1 @@', '+hello']);
  assert.equal(d.untracked.find((f) => f.path === 'huge.txt').tooBig, true);
  const same = await ask(d.sig);
  assert.deepEqual(same, { repo: true, same: true, sig: d.sig });
  fs.writeFileSync(path.join(t.folder, 'a.txt'), 'one\nTWO!\nthree\n'); // same status, new content
  const again = await ask(d.sig);
  assert.equal(again.same, undefined);
  assert.ok(again.unstaged.find((f) => f.path === 'a.txt').lines.includes('+TWO!'));
});

test('an unknown space is a 404', async () => {
  await assert.rejects(t.get('/api/git?space=nope'), /not in a space/);
});
