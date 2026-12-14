// Schedules in the browser: a run as a clock tab, the run header, the global sheet, the badge, orphans.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.AIMEROS_SCHED_GRACE = '600'; // a successful run's tab closes 0.6 s after it ends
const { open } = require('./harness');
const { DIR } = require('../../lib/schedule');

let t, page, S0;
test.before(async () => {
  t = await open({ spaces: [{ name: '📦 Export', tabs: 1 }] });
  page = t.page;
  S0 = t.spaces[0].id;
  const dir = path.join(t.folder, DIR);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'nightly.sh'), '# every: weekdays 09:00, 13:00\necho building\nsleep 1\necho all green\n');
  fs.writeFileSync(path.join(dir, 'broken.sh'), '# every: every 2h\necho cannot reach the database\nexit 2\n');
});
test.after(async () => { if (t) await t.stop(); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tabCount = () => page.locator('.htab').count();
const row = (name) => `#schedules .srow:has(.rn:text-is("${name}"))`;
async function openSheet() {
  await page.click('#sched-btn');
  await page.waitForSelector('#schedules .srow');
}

test('the sheet lists the space\'s schedules with when and next', async () => {
  await openSheet();
  await page.waitForSelector(row('nightly'));
  assert.match(await page.locator(`${row('nightly')} .rw`).textContent(), /Export · Weekdays 09:00, 13:00 · next /);
  assert.equal(await page.locator(`${row('broken')} .rsq .sq`).count(), 0, 'no runs yet');
  await page.click('#schedules [data-dismiss]');
});

test('Run now: a clock tab opens with the run header; it succeeds, the tab closes, and the history shows the run', async () => {
  const before = await tabCount();
  await openSheet();
  await page.click(`${row('nightly')} [data-act="run"]`);
  await page.waitForSelector('.htab[data-run] .aicon.clock');
  assert.equal(await tabCount(), before + 1);
  // The new run's tab is selected and its header names the schedule.
  await page.waitForSelector('#runhead:not([hidden]) .rn:has-text("nightly")');
  assert.match(await page.locator('#runhead .rw').textContent(), /Weekdays 09:00, 13:00/);
  assert.equal(await page.locator('#runhead .sq.run.sel').count(), 1, 'its own square, running');
  assert.equal(await page.locator('#runhead [data-act]').allTextContents().then((a) => a.join('|')), 'Run now|Pause|Edit');
  await page.waitForFunction((n) => document.querySelectorAll('.htab').length === n, before, { timeout: 15000 });
  assert.equal(await page.locator('.htab[data-run]').count(), 0);

  await openSheet();
  await page.waitForSelector(`${row('nightly')} .sq.ok`);
  assert.match(await page.locator(`${row('nightly')} .rpill`).textContent(), /OK/);
  assert.match(await page.locator(`${row('nightly')} .rsum`).textContent(), /all green/);
  await page.click(`${row('nightly')} .sq.ok`);
  await page.waitForSelector('#runview .vout');
  const out = await page.locator('#runview .vout').textContent();
  assert.match(out, /building[\s\S]*all green[\s\S]*── exit 0 ──/);
  await page.click('#runview [data-dismiss]');
});

test('a failing run keeps its tab with a red dot, and the badge counts it until the sheet is opened', async () => {
  const before = await tabCount();
  await openSheet();
  await page.click(`${row('broken')} [data-act="run"]`);
  await page.waitForSelector('.htab[data-run] .aicon.clock .sd.error', { timeout: 15000 });
  await page.waitForSelector('#sched-btn .badge:not([hidden])');
  assert.equal(await page.locator('#sched-btn .badge').textContent(), '1');
  await sleep(1200); // past the grace: it stays
  assert.equal(await tabCount(), before + 1);
  assert.match(await page.locator('#runhead .rpill').textContent(), /Failed/);
  assert.match(await page.locator('#runhead .rsum').textContent(), /cannot reach the database/);

  await openSheet();
  assert.equal(await page.locator('#schedules .srow').first().locator('.rn').textContent(), 'broken', 'failures on top');
  await page.waitForSelector('#sched-btn .badge[hidden]', { state: 'attached' });
  await page.click('#schedules [data-dismiss]');
});

test('closing the last tab of a space with schedules says they will pause', async () => {
  // Close the failed run's tab first: then the seeded tab is the last one.
  const run = page.locator('.htab[data-run]');
  await run.click();
  await run.locator('[data-close]').click();
  await page.click('.tconfirm [data-yes]');
  await page.waitForFunction(() => document.querySelectorAll('.htab').length === 1);
  await page.locator('.htab').first().click();
  await page.locator('.htab [data-close]').click();
  assert.match(await page.locator('.tconfirm p').textContent(), /This space has 2 schedules; they will pause\./);
  await page.click('.tconfirm [data-no]');
});

test('a schedule whose space is gone shows as "no space" and cannot run', async () => {
  const other = path.join(path.dirname(t.folder), 'other');
  fs.mkdirSync(path.join(other, DIR), { recursive: true });
  fs.writeFileSync(path.join(other, DIR, 'digest.md'), '---\nevery: mondays 08:00\n---\nWrite the weekly digest.\n');
  const sp = await t.api('/api/space/new', { name: '🌙 Other', folder: other });
  await t.get('/api/schedules');
  await t.api('/api/tab/close', { space: sp.id, tab: sp.tab });
  await openSheet();
  await page.waitForSelector(`${row('digest')}.orphan`);
  assert.match(await page.locator(`${row('digest')} .spc`).textContent(), /^no space$/);
  assert.match(await page.locator(`${row('digest')} .rw`).textContent(), /no space: paused/);
  assert.equal(await page.locator(`${row('digest')} [data-act="run"]`).isDisabled(), true);
  assert.equal(await page.locator('#schedules .srow').last().locator('.rn').textContent(), 'digest', 'orphans last');
  await page.click('#schedules [data-dismiss]');
  assert.deepEqual(t.errors, []);
});
