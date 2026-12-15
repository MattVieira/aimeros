// The file editor (features/viewers/editor.js): source in CodeMirror, save, conflicts, the Source toggle,
// the target picker on a line, and the phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { open, PHONE } = require('./harness');

let t, page, S;
test.before(async () => {
  t = await open({ spaces: [{ name: 'Edit', tabs: 1 }] });
  page = t.page;
  page.setDefaultTimeout(6000);
  S = t.spaces[0].id;
});
test.after(async () => { await t?.stop(); });

const write = (rel, text) => { const f = path.join(t.folder, rel); fs.writeFileSync(f, text); return f; };
const read = (rel) => fs.readFileSync(path.join(t.folder, rel), 'utf8');
const show = async (rel, text) => (await t.api('/api/pane/open', { space: S, target: write(rel, text) })).id;
const pane = (id, p = page) => p.locator(`#view .pane.on[data-pane="${id}"]`);
const until = async (fn, what, ms = 5000) => {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};
const docOf = (id, p = page) => pane(id, p).locator('.cm-content').evaluate((e) => e.closest('.cm-editor').text());
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

test('code opens in the editor with line numbers and highlighting; Ctrl+S saves to its file', async () => {
  const id = await show('app.js', 'const answer = 42;\n// a comment\n');
  const p = pane(id);
  await p.locator('.cm-editor').waitFor();
  assert.deepEqual(await p.locator('.cm-lineNumbers .cm-gutterElement:visible').allTextContents().then((a) => a.filter(Boolean).slice(0, 2)), ['1', '2']);
  // Highlighted: the keyword is in a styled span.
  assert.ok(await p.locator('.cm-line span').first().evaluate((s) => getComputedStyle(s).color !== getComputedStyle(s.closest('.cm-line')).color));
  await p.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type('export default answer;\n');
  await p.locator('.ed.dirty').waitFor();
  assert.match(await p.locator('.estat').textContent(), /Unsaved/);
  await page.keyboard.press(`${mod}+s`);
  await p.locator('.ed:not(.dirty)').waitFor();
  assert.equal(read('app.js'), 'const answer = 42;\n// a comment\nexport default answer;\n');
});

test('a change on disk reloads a clean editor, and a dirty one is asked: reload or overwrite', async () => {
  const id = await show('notes.txt', 'one\n');
  const p = pane(id);
  await p.locator('.cm-editor').waitFor();
  write('notes.txt', 'one\ntwo\n');
  await until(async () => (await docOf(id)) === 'one\ntwo\n', 'clean editor follows the disk');
  // Dirty, then the disk changes: the banner, and nothing is lost.
  await p.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type('mine\n');
  await p.locator('.ed.dirty').waitFor();
  write('notes.txt', 'theirs\n');
  await p.locator('.ebanner:visible', { hasText: 'changed on disk' }).waitFor();
  assert.equal(await docOf(id), 'one\ntwo\nmine\n');
  // A save is refused too, and Overwrite writes ours.
  await p.locator('.esave').click();
  assert.equal(read('notes.txt'), 'theirs\n');
  await p.getByRole('button', { name: 'Save your version over the one on disk' }).click();
  await until(() => read('notes.txt') === 'one\ntwo\nmine\n', 'overwrite');
  await p.locator('.ebanner').waitFor({ state: 'hidden' });
  // And Reload drops ours.
  await p.locator('.cm-content').click();
  await page.keyboard.type('more\n');
  await p.locator('.ed.dirty').waitFor();
  write('notes.txt', 'fresh\n');
  await p.locator('.ebanner:visible').waitFor();
  await p.getByRole('button', { name: 'Drop your changes and load the file from disk' }).click();
  await until(async () => (await docOf(id)) === 'fresh\n', 'reload');
  await p.locator('.ed:not(.dirty)').waitFor();
});

test('markdown renders, toggles to its source and back, and the preview shows unsaved text', async () => {
  const id = await show('plan.md', '# Plan\n\nFirst step.\n');
  const p = pane(id);
  await p.locator('.doc h1').waitFor();
  await p.locator('.vflip button').click();
  await p.locator('.cm-editor').waitFor();
  await p.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type('Second step.\n');
  await p.getByRole('button', { name: 'Show the rendered file' }).click();
  await p.locator('.doc', { hasText: 'Second step.' }).waitFor();
  assert.equal(await p.locator('.vflip button').textContent(), 'Source •');
  assert.equal(read('plan.md'), '# Plan\n\nFirst step.\n');
  await p.locator('.vflip button').click();
  await p.getByRole('button', { name: 'Save (Ctrl+S)' }).click();
  await until(() => read('plan.md') === '# Plan\n\nFirst step.\nSecond step.\n', 'saved');
});

test('html shows the live page, with a toggle to its source', async () => {
  const id = await show('page.html', '<!doctype html><h1 id="h">Live</h1>\n');
  const p = pane(id);
  await p.frameLocator('iframe').locator('#h').waitFor();
  await p.locator('.vflip button').click();
  await p.locator('.cm-editor').waitFor();
  assert.match(await docOf(id), /<h1 id="h">Live<\/h1>/);
  await p.getByRole('button', { name: 'Show the rendered file' }).click();
  await p.frameLocator('iframe').locator('#h').waitFor();
});

test('the target on the editor references the line clicked', async () => {
  const id = await show('lines.py', 'a = 1\nb = 2\nc = 3\n');
  const p = pane(id);
  await p.locator('.cm-editor').waitFor();
  await page.click('#addr [data-target]');
  await p.locator('.cm-line', { hasText: 'b = 2' }).click();
  const refs = await page.locator('#atts .att.ref').evaluateAll((els) => els.map((e) => e.title));
  assert.equal(refs.length, 1);
  assert.match(refs[0], /lines\.py/);
  assert.match(refs[0], /2/);
  assert.match(refs[0], /b = 2/);
  await page.evaluate(() => { for (const b of document.querySelectorAll('#atts .att .x, #atts .att button')) b.click(); });
});

test('closing a dirty pane asks first', async () => {
  const id = await show('dirty.txt', 'x\n');
  const p = pane(id);
  await p.locator('.cm-content').click();
  await page.keyboard.type('y');
  await p.locator('.ed.dirty').waitFor();
  let asked = false;
  page.once('dialog', (d) => { asked = true; d.dismiss(); });
  await page.locator(`#panestrip .ptab[data-pane="${id}"] [data-close]`).click();
  assert.ok(asked);
  assert.ok((await t.get('/api/state')).spaces[0].panes.some((x) => x.id === id));
});

test('on a phone: edit, find, and save with the button', async () => {
  const phone = await t.newPage({ viewport: PHONE });
  phone.setDefaultTimeout(6000);
  const id = await show('phone.yaml', 'name: craft\nspeed: 3\n');
  await phone.tap('#mseg [data-m="panes"]');
  const p = pane(id, phone);
  await p.locator('.cm-editor').waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await p.locator('.cm-scroller').evaluate((e) => getComputedStyle(e).fontSize), '16px');
  await p.getByRole('button', { name: 'Find and replace' }).tap();
  await p.locator('.cm-search input[name="search"]').waitFor();
  await p.locator('.cm-search input[name="search"]').fill('speed');
  await phone.keyboard.press('Escape');
  await p.locator('.cm-line', { hasText: 'speed' }).tap();
  await phone.keyboard.press('End');
  await phone.keyboard.type('0');
  await p.locator('.esave').tap();
  await until(() => read('phone.yaml') === 'name: craft\nspeed: 30\n', 'phone save');
  await phone.close();
});

// The refused save in the conflict test logs its 409; nothing else may.
test('no errors in the console', () => assert.deepEqual(t.errors.filter((e) => !/status of 409/.test(e)), []));
