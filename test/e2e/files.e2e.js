// The Files pane in a real browser: the tree, opening a file beside it, the filter, hidden files, the disk.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { open, PHONE } = require('./harness');

let t, page, S0, filesId;
const write = (rel, text = 'x\n') => { const f = path.join(t.folder, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const pane = () => `#view .pane[data-pane="${filesId}"]`;
const row = (rel) => `${pane()} .frow[data-rel="${rel}"]`;
const rows = () => page.locator(`${pane()} .flist .frow`).evaluateAll((b) => b.map((x) => x.dataset.rel || x.textContent.trim()));

test.before(async () => {
  t = await open({ spaces: [{ name: '📦 Export', tabs: 1 }] });
  page = t.page;
  S0 = t.spaces[0].id;
  for (const f of ['docs/plan.md', 'docs/deep/note.md', 'src/app.js', 'README.md', '.env', 'dist/bundle.js']) write(f, `# ${f}\n`);
  execFileSync('git', ['init', '-q'], { cwd: t.folder });
  write('.gitignore', 'dist/\n');
});
test.after(async () => { if (t) await t.stop(); });

test('the Files tile opens the tree; git-ignored and dot-files are left out', async () => {
  await page.click('#view .pempty .ptile[data-kind="files"]');
  await page.waitForSelector('#view .pane.files.on .flist .frow');
  filesId = await page.locator('#view .pane.files').getAttribute('data-pane');
  assert.deepEqual(await rows(), ['docs', 'src', 'README.md']);
  assert.ok(await page.locator(`${pane()} .fgit`).isVisible());
});

test('folders open lazily and a click opens a file as its own pane, marked open in the tree', async () => {
  await page.click(row('docs'));
  await page.waitForSelector(row('docs/plan.md'));
  assert.deepEqual(await rows(), ['docs', 'docs/deep', 'docs/plan.md', 'src', 'README.md']);
  await page.click(row('docs/plan.md'));
  // A new pane, active; the explorer stays in the strip.
  await page.waitForSelector('#view .pane.md.on .doc h1');
  const s = (await t.get('/api/state')).spaces.find((x) => x.id === S0);
  assert.deepEqual(s.panes.map((p) => p.kind), ['files', 'md']);
  assert.equal(s.panes[1].path, path.join(t.folder, 'docs/plan.md'));
  assert.equal(s.active, s.panes[1].id);
  await page.click(`#panestrip .ptab[data-pane="${filesId}"]`);
  await page.waitForSelector(`${row('docs/plan.md')}.open`);
  assert.equal(await page.locator(`${pane()} .frow.open`).count(), 1);
  // A second click switches to it rather than opening another.
  await page.click(row('docs/plan.md'));
  await page.waitForSelector('#view .pane.md.on');
  assert.equal((await t.get('/api/state')).spaces.find((x) => x.id === S0).panes.length, 2);
  await page.click(`#panestrip .ptab[data-pane="${filesId}"]`);
});

test('the tree follows the disk and keeps what is open', async () => {
  write('docs/added.md');
  await page.waitForSelector(row('docs/added.md'));
  write('top.txt');
  await page.waitForSelector(row('top.txt'));
  fs.unlinkSync(path.join(t.folder, 'docs/added.md'));
  await page.waitForSelector(row('docs/added.md'), { state: 'detached' });
  assert.ok(await page.locator(row('docs/plan.md')).isVisible(), 'docs is still open');
});

test('the filter searches the whole folder, and Escape clears it', async () => {
  await page.fill(`${pane()} .fq`, 'note');
  await page.waitForSelector(`${row('docs/deep/note.md')} mark`);
  assert.deepEqual(await rows(), ['docs', 'deep', 'docs/deep/note.md']);
  await page.press(`${pane()} .fq`, 'Escape');
  await page.waitForSelector(row('src'));
  assert.equal(await page.locator(row('docs/deep/note.md')).count(), 0, 'deep stays closed');
});

test('the eye shows dot-files; the choice and the open folders survive a reload', async () => {
  await page.click(`${pane()} .feye`);
  await page.waitForSelector(row('.env'));
  assert.equal(await page.locator(row('dist')).count(), 0, 'still no ignored folder');
  await page.reload();
  await page.waitForSelector('body[data-ready="1"]');
  await page.waitForSelector(row('docs/plan.md'));
  assert.ok(await page.locator(row('.env')).isVisible());
  await page.click(`${pane()} .feye`);
  await page.waitForSelector(row('.env'), { state: 'detached' });
  await page.click(`${pane()} .ffold`);
  await page.waitForSelector(row('docs/plan.md'), { state: 'detached' });
});

test('keys: down from the filter into the tree, right opens a folder, left closes it', async () => {
  await page.focus(`${pane()} .fq`);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.rel), 'docs');
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector(row('docs/plan.md'));
  await page.keyboard.press('ArrowLeft');
  await page.waitForSelector(row('docs/plan.md'), { state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.dataset.rel), 'docs');
  if (process.env.SHOTS) { await page.keyboard.press('ArrowRight'); await page.waitForSelector(row('docs/plan.md')); await page.screenshot({ path: process.env.SHOTS + '/desk.png' }); }
});

test('on a phone the tree fits and a tap opens the file', async () => {
  const phone = await t.newPage({ viewport: PHONE, hasTouch: true });
  try {
    await phone.evaluate(() => window.AM.phone('panes'));
    await phone.evaluate((id) => window.AM.api('/api/pane/switch', { space: window.AM.space().id, pane: id }), filesId);
    await phone.waitForSelector('#view .pane.files.on .frow[data-rel="src"]');
    const w = await phone.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `no sideways scroll: ${w}`);
    assert.ok((await phone.locator('#view .pane.files .frow[data-rel="src"]').boundingBox()).height >= 36, 'rows a finger can hit');
    await phone.tap('#view .pane.files .frow[data-rel="src"]');
    await phone.waitForSelector('#view .pane.files .frow[data-rel="src/app.js"]');
    if (process.env.SHOTS) await phone.screenshot({ path: process.env.SHOTS + '/phone.png' });
    await phone.tap('#view .pane.files .frow[data-rel="src/app.js"]');
    await phone.waitForSelector('#view .pane.code.on, #view .pane.on pre.txt');
    assert.equal(await phone.evaluate(() => document.body.dataset.m), 'panes');
  } finally { await phone.context().close(); }
  assert.deepEqual(t.errors, []);
});
