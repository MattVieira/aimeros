// The Changes pane in a real browser: not a repo, then branch and files with their diffs, folding, side by side,
// opening a file, refreshing when a file changes, and a phone.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { open, PHONE } = require('./harness');

let t, page;
const g = (...a) => execFileSync('git', a, { cwd: t.folder, stdio: 'pipe' });
const file = (n) => path.join(t.folder, n);
test.before(async () => { t = await open({ spaces: [{ name: '📦 Export', tabs: 1 }] }); page = t.page; });
test.after(async () => { if (t) await t.stop(); });

const P = '#view .pane.on.git';
const row = (sec, name) => `${P} .gfile[data-key="${sec}:${name}"]`;

test('a folder that is not a repository says so plainly', async () => {
  await page.click('.pempty [data-kind="git"]');
  await page.waitForSelector(`${P} .gnorepo`);
  assert.match(await page.locator(`${P} .gnorepo`).textContent(), /Not a git repository/);
});

test('a repository: branch, sections, diffs; fold, side by side, open a file', async () => {
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'test@example.com'); g('config', 'user.name', 'test');
  fs.writeFileSync(file('a.txt'), 'one\ntwo\nthree\n');
  fs.writeFileSync(file('b.txt'), 'bee\n');
  g('add', '.'); g('commit', '-qm', 'first');
  fs.writeFileSync(file('a.txt'), 'one\nTWO\nthree\n');
  fs.writeFileSync(file('b.txt'), 'bee\nsting\n'); g('add', 'b.txt');
  fs.writeFileSync(file('new.txt'), 'hello\n');
  await page.click('#addr [data-reload]');
  await page.waitForSelector(`${P} .gbr`);
  assert.match(await page.locator(`${P} .gbr`).textContent(), /main\s*no upstream/);
  assert.deepEqual(await page.locator(`${P} .gsec h3`).allTextContents(), ['Staged 1', 'Changes 1', 'Untracked 1']);
  // Few files: each starts open, unified.
  assert.match(await page.locator(`${row('unstaged', 'a.txt')} .gd.uni`).textContent(), /-two[\s\S]*\+TWO/);
  assert.match(await page.locator(`${row('staged', 'b.txt')} .gcount`).textContent(), /\+1−0/);
  await page.click(`${row('unstaged', 'a.txt')} .gfh`);
  assert.equal(await page.locator(`${row('unstaged', 'a.txt')} .gfb`).count(), 0, 'folded');
  await page.click(`${P} [data-all="1"]`);
  await page.click(`${P} [data-view="split"]`);
  assert.equal(await page.locator(`${row('unstaged', 'a.txt')} .gd.sbs td.del`).count(), 2);
  assert.equal(await page.locator(`${row('unstaged', 'a.txt')} .gd.sbs td.add`).count(), 2);
  // A name opens the file as its own pane.
  await page.click(`${row('untracked', 'new.txt')} [data-openfile]`);
  await page.waitForSelector('.ptab.on .tt:text-is("new.txt")');
  await page.click('.ptab:has(.tt:text-is("Changes"))');
  await page.waitForSelector(`${P} .gd.sbs`);
});

test('a file that changes shows up without a reload', async () => {
  fs.writeFileSync(file('later.txt'), 'late\n');
  await page.waitForSelector(row('untracked', 'later.txt'), { timeout: 10000 });
  assert.deepEqual(await page.locator(`${P} .gsec h3`).allTextContents(), ['Staged 1', 'Changes 1', 'Untracked 2']);
});

test('on a phone: no side by side, the page does not scroll sideways', async () => {
  const p = await t.newPage({ viewport: PHONE });
  await p.evaluate(() => window.AM && window.AM.phone && window.AM.phone('panes'));
  await p.waitForSelector(`${P} .gbr`);
  assert.equal(await p.locator(`${P} [data-view]`).count(), 0);
  assert.ok(await p.locator(`${P} .gd.uni`).count() > 0);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.close();
});
