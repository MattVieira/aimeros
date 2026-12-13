const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { open, PHONE } = require('./harness');

let t, page, sp, htmlPane;
test.before(async () => {
  t = await open({ spaces: [{ name: '📦 Export', tabs: 1 }] });
  page = t.page;
  sp = t.spaces[0];
  fs.writeFileSync(path.join(t.folder, 'counter.html'), '<button id="b">+</button><span id="n">0</span><script>let n = 0; b.onclick = () => { n++; document.getElementById("n").textContent = n; };</script>');
  fs.writeFileSync(path.join(t.folder, 'plan.md'), '# plan\n');
  await t.api('/api/pane/open', { space: sp.id, target: path.join(t.folder, 'plan.md') });
  htmlPane = (await t.api('/api/pane/open', { space: sp.id, target: path.join(t.folder, 'counter.html') })).id;
  await page.waitForFunction(() => window.AM.space().panes.length === 2);
});
test.after(async () => { if (t) await t.stop(); });

const vis = (sel, p = page) => p.locator(sel).isVisible();
const box = (sel) => page.locator(sel).evaluate((e) => e.getBoundingClientRect().toJSON());
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('aimeros.layout')));
const shown = async () => ({ side: await vis('#side'), left: await vis('#left'), divider: await vis('#divider'), right: await vis('#right') });
const ALL = { side: true, left: true, divider: true, right: true };
let files = 0;
// An agent opens a pane: the body carries its terminal, so the act's `by` is not "user".
const agentOpen = () => {
  const f = path.join(t.folder, `agent-${++files}.md`);
  fs.writeFileSync(f, '# from an agent\n');
  return t.api('/api/pane/open', { terminal: sp.tabs[0].terminal, target: f });
};

test('dragging the divider right by 200 px widens the left half, and a reload keeps it', async () => {
  const before = (await box('#left')).width, d = await box('#divider');
  const seen = page.evaluate(() => new Promise((ok) => window.AM.on('layout', ok)));
  await page.mouse.move(d.x + d.width / 2, d.y + 300);
  await page.mouse.down();
  await page.mouse.move(d.x + d.width / 2 + 100, d.y + 300, { steps: 4 });
  assert.equal(await page.evaluate(() => document.body.classList.contains('lay-drag')), true, 'the cover is up while dragging');
  await page.mouse.move(d.x + d.width / 2 + 200, d.y + 300, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => document.body.classList.contains('lay-drag')), false);
  const after = (await box('#left')).width;
  assert.ok(Math.abs(after - before - 200) < 3, `left grew by ${after - before}`);
  assert.ok((await seen).split > 46, 'layout was emitted');
  assert.ok((await stored()).split > 46);

  await page.reload();
  await page.waitForSelector('body[data-ready="1"]');
  assert.ok(Math.abs((await box('#left')).width - after) < 1, 'still wider after a reload');

  // it stops at 72, and a double-click resets it
  const d2 = await box('#divider');
  await page.mouse.move(d2.x + d2.width / 2, d2.y + 300);
  await page.mouse.down();
  await page.mouse.move(1430, d2.y + 300, { steps: 4 });
  await page.mouse.up();
  assert.equal((await stored()).split, 72);
  await page.dblclick('#divider');
  assert.equal((await stored()).split, 46);
  assert.ok(Math.abs((await box('#left')).width - before) < 1);
});

test('hide panes: the right half goes, the sidebar stays, "Panes (2)" brings it back', async () => {
  assert.ok(!(await vis('#lay-panes')), 'no Panes button while they show');
  await page.click('#lay-hide');
  assert.deepEqual(await shown(), { side: true, left: true, divider: false, right: false });
  assert.equal((await page.locator('#lay-panes').textContent()).trim(), 'Panes (2)');
  assert.equal(await page.locator('#right').count(), 1, 'hidden, not removed');
  await page.click('#lay-panes');
  assert.deepEqual(await shown(), ALL);
  assert.ok(!(await vis('#lay-panes')));
});

test('maximize left shows only the left half, and its button restores', async () => {
  await page.click('#lay-maxl');
  assert.deepEqual(await shown(), { side: false, left: true, divider: false, right: false });
  assert.ok(Math.abs((await box('#left')).width - 1440) < 1);
  assert.equal(await page.getAttribute('#lay-maxl', 'aria-label'), 'Restore');
  await page.click('#lay-maxl');
  assert.deepEqual(await shown(), ALL);
  assert.equal(await page.getAttribute('#lay-maxl', 'aria-label'), 'Maximize');
});

test('hide panes, maximize left, restore: the panes are still hidden', async () => {
  await page.click('#lay-hide');
  await page.click('#lay-maxl');
  assert.deepEqual(await shown(), { side: false, left: true, divider: false, right: false });
  await page.click('#lay-maxl');
  assert.deepEqual(await shown(), { side: true, left: true, divider: false, right: false });
  assert.deepEqual(await stored(), { split: 46, panes: false, max: null });
  await page.click('#lay-panes');
  assert.deepEqual(await shown(), ALL);
});

test('maximize right shows only the right half, and Esc restores unless a field has the focus', async () => {
  await page.click('#lay-maxr');
  assert.deepEqual(await shown(), { side: false, left: false, divider: false, right: true });
  assert.ok(Math.abs((await box('#right')).width - 1440) < 1);
  assert.equal(await page.getAttribute('#lay-maxr', 'aria-label'), 'Restore');

  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'probe'; document.getElementById('rtools').appendChild(i); i.focus(); });
  await page.keyboard.press('Escape');
  assert.equal((await stored()).max, 'right', 'Esc in a field is the field\'s');
  await page.evaluate(() => document.getElementById('probe').remove());

  await page.keyboard.press('Escape');
  assert.deepEqual(await shown(), ALL);
  assert.equal((await stored()).max, null);
});

test('an html pane keeps its click count through hide, show, maximize and restore', async () => {
  // The pane's node is the panes feature's. Until that card lands the test stands one in, the way it would be.
  const src = `/pane/${htmlPane}/raw`;
  const find = () => page.frames().find((f) => f.url().includes(src));
  await page.waitForFunction((s) => !!document.querySelector(`#view iframe[src*="${s}"]`), src, { timeout: 1500 }).catch(() => page.evaluate((s) => {
    const f = document.createElement('iframe'); f.src = s; f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    document.getElementById('view').appendChild(f);
  }, src));
  await page.waitForFunction((s) => !!document.querySelector(`#view iframe[src*="${s}"]`), src);
  while (!find()) await page.waitForTimeout(50);
  const frame = find();
  await frame.waitForSelector('#b');
  for (let i = 0; i < 3; i++) await frame.click('#b');
  const count = () => frame.evaluate(() => document.getElementById('n').textContent);
  assert.equal(await count(), '3');
  for (const sel of ['#lay-hide', '#lay-panes', '#lay-maxl', '#lay-maxl', '#lay-maxr', '#lay-maxr']) {
    await page.click(sel);
    assert.equal(await count(), '3', `after ${sel}`);
  }
  assert.deepEqual(await shown(), ALL);
  await frame.click('#b');
  assert.equal(await count(), '4', 'the same document, still live');
});

test('an agent opening a pane while they are hidden pulses "Panes (n)" and leaves them hidden', async () => {
  await page.click('#lay-hide');
  await t.api('/api/pane/open', { space: sp.id, target: path.join(t.folder, 'plan.md') }); // by the user: no pulse
  await agentOpen();
  await page.waitForSelector('#lay-panes.lay-pulse');
  await page.waitForFunction(() => document.getElementById('lay-panes').textContent.trim() === 'Panes (3)');
  assert.deepEqual(await shown(), { side: true, left: true, divider: false, right: false });
  assert.equal((await stored()).panes, false);
  await page.click('#lay-panes');
  assert.deepEqual(await shown(), ALL);
  assert.equal(await page.locator('.lay-pulse').count(), 0, 'looking at them ends the pulse');
});

test('phone: no layout buttons, the stored state is ignored, and an agent\'s open pulses the switch count while the mode stays chat', async () => {
  const phone = await t.newPage({ viewport: PHONE, hasTouch: true });
  await phone.evaluate(() => localStorage.setItem('aimeros.layout', JSON.stringify({ split: 60, panes: false, max: 'left' })));
  await phone.reload();
  await phone.waitForSelector('body[data-ready="1"]');
  for (const id of ['lay-hide', 'lay-maxr', 'lay-maxl', 'lay-panes']) assert.ok(!(await vis(`#${id}`, phone)), `#${id}`);
  assert.equal(await phone.evaluate(() => document.body.className.match(/panes-off|max-left|max-right/)), null);
  assert.ok(await vis('#lbody', phone));
  await agentOpen();
  await phone.waitForSelector('#mseg-count.lay-pulse');
  assert.equal(await phone.evaluate(() => document.body.dataset.m), 'chat');
  await phone.tap('#mseg button[data-m="panes"]');
  assert.equal(await phone.locator('.lay-pulse').count(), 0);
  await phone.context().close();
});

test('the console stayed clean', () => { assert.deepEqual(t.errors, []); });
