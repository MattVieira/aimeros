// The aim line, the settings sheet and the theme table, in a real browser on a scratch core.
const test = require('node:test');
const assert = require('node:assert');
const { open, PHONE } = require('./harness');

let t, page;
test.before(async () => {
  t = await open({ spaces: [{ name: '📦 Export', tabs: 1 }, { name: '⌨️ Review', tabs: 1 }] });
  page = t.page;
});
test.after(async () => { if (t) await t.stop(); });

const DRACULA = '#282a36', NORD = '#2e3440';
const row = (i) => `.sprow[data-space="${t.spaces[i].id}"]`;
const bg = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).getPropertyValue('--bg').trim(), sel);
const bgIs = (sel, want) => page.waitForFunction(([s, w]) => getComputedStyle(document.querySelector(s)).getPropertyValue('--bg').trim() === w, [sel, want]);
const reload = async () => { await page.reload(); await page.waitForSelector('body[data-ready="1"]'); };
const settings = async (scope) => {
  if (!(await page.locator('#settings').count())) await page.click('#settings-btn');
  await page.click(`#settings [data-scope="${scope}"]`);
};

test('"Add an aim" opens the line; a line with an emoji saves, shows in the sidebar and survives a reload', async () => {
  const AIM = 'Ship the export 🚀 in under 30 s';
  const line = page.locator('#aim [data-rename="aim"]');
  assert.equal(await line.textContent(), 'Add an aim');
  assert.match(await line.getAttribute('class'), /\bempty\b/);
  assert.equal(await page.locator('#aim svg').count(), 1, 'the bullseye');
  await line.click();
  await page.waitForSelector('#aim .editing');
  await page.keyboard.insertText(AIM);
  await page.keyboard.press('Enter');
  await page.waitForFunction((a) => window.AM.space().aim === a, AIM);
  assert.equal(await line.textContent(), AIM);
  assert.doesNotMatch(await line.getAttribute('class'), /\bempty\b/);
  assert.equal(await page.locator(`${row(0)} .as`).textContent(), AIM);
  assert.equal(await page.locator('.toast').last().textContent(), 'Saved in aimeros');
  await reload();
  assert.equal(await page.locator('#aim [data-rename="aim"]').textContent(), AIM);
  assert.equal(await page.locator(`${row(0)} .as`).textContent(), AIM);
});

test('an aim set through the API appears without a reload; an empty line clears it', async () => {
  await t.api('/api/space/aim', { space: t.spaces[0].id, aim: 'From an agent 🤖' });
  await page.waitForFunction(() => document.querySelector('#aim [data-rename="aim"]').textContent === 'From an agent 🤖');
  assert.equal(await page.locator(`${row(0)} .as`).textContent(), 'From an agent 🤖');
  // double-click edits the line that is there; saving it empty clears the aim
  await page.dblclick('#aim [data-rename="aim"]');
  await page.waitForSelector('#aim .editing');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.AM.space().aim === '');
  await page.waitForFunction(() => document.querySelector('#aim [data-rename="aim"]').textContent === 'Add an aim');
  assert.equal(await page.locator(`${row(0)} .as`).count(), 0);
  assert.equal((await t.get('/api/state')).spaces[0].aim, '');
});

test('settings: Dracula globally recolours the window behind the sheet', async () => {
  await settings('global');
  const names = await page.locator('#settings .th .tn').allTextContents();
  assert.ok(names.length >= 16, `${names.length} themes`);
  for (const n of ['Catppuccin Latte', 'Rosé Pine', 'Everforest Dark', 'Ayu Dark', 'GitHub Dark']) assert.ok(names.includes(n), n);
  assert.ok(!names.includes('Same as global'), 'global scope has no "Same as global"');
  await page.click('#settings .th[data-theme="dracula"]');
  await bgIs(':root', DRACULA);
  assert.equal(await page.locator('#settings').count(), 1, 'the sheet stays open');
  await page.waitForSelector('#settings .th.on[data-theme="dracula"]');
  // every row without a theme of its own follows
  assert.equal(await bg(row(0)), DRACULA);
  assert.equal(await bg(row(1)), DRACULA);
  // each card previews itself
  assert.equal(await bg('#settings .th[data-theme="nord"]'), NORD);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#settings').count(), 0);
});

test('a space theme: its row takes it, the window takes it once selected, "Same as global" returns it', async () => {
  await t.api('/api/space/theme', { space: t.spaces[1].id, theme: 'nord' });
  await bgIs(row(1), NORD);
  assert.equal(await bg(':root'), DRACULA);
  assert.equal(await bg(row(0)), DRACULA);
  await page.click(row(1));
  await bgIs(':root', NORD);

  await settings('space');
  assert.equal(await page.locator('#settings [data-scope="space"]').textContent(), '⌨️ Review');
  assert.equal(await page.locator('#settings .th .tn').first().textContent(), 'Same as global');
  await page.waitForSelector('#settings .th.on[data-theme="nord"]');
  await page.click('#settings .th[data-theme=""]');
  await bgIs(':root', DRACULA);
  await bgIs(row(1), DRACULA);
  assert.equal((await t.get('/api/state')).spaces[1].theme, null);
  await page.waitForSelector('#settings .th.on[data-theme=""]');
  // and back to Nord, this time from the sheet
  await page.click('#settings .th[data-theme="nord"]');
  await bgIs(':root', NORD);
  await page.keyboard.press('Escape');
});

test('both themes survive a reload', async () => {
  await reload();
  assert.equal(await bg(':root'), NORD);
  assert.equal(await bg(row(1)), NORD);
  assert.equal(await bg(row(0)), DRACULA);
  await page.click(row(0));
  await bgIs(':root', DRACULA);
  const st = await t.get('/api/state');
  assert.deepEqual([st.theme, st.spaces[0].theme, st.spaces[1].theme], ['dracula', null, 'nord']);
});

test('on the phone the sheet rises from the bottom', async () => {
  const phone = await t.newPage({ viewport: PHONE });
  try {
    await phone.click('#hamb');
    await phone.click('#settings-btn');
    await phone.waitForSelector('#settings');
    await phone.waitForFunction(() => document.querySelector('#settings').getAnimations().every((a) => a.playState === 'finished'));
    const r = await phone.evaluate(() => { const b = document.querySelector('#settings').getBoundingClientRect(); return { left: b.left, width: b.width, bottom: b.bottom, top: b.top }; });
    assert.equal(r.left, 0);
    assert.equal(r.width, PHONE.width);
    assert.equal(Math.round(r.bottom), PHONE.height);
    assert.ok(r.top > PHONE.height * 0.3, 'the window stays in view above it');
    assert.ok(!(await phone.evaluate(() => document.body.classList.contains('drawer'))), 'the drawer closed');
  } finally { await phone.context().close(); }
});

// The table itself, read from the page: themes.js is an ES module the server serves, not one node can require.
test('every theme has the same keys, 16 terminal colours, and body text that reaches 4.5 on its background', async () => {
  const themes = await page.evaluate(() => window.AM.ui.themes);
  const keys = (th) => Object.keys(th).filter((k) => k !== 'light').sort();
  const HEX = /^#[0-9a-f]{6}$/;
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const all = Object.entries(themes);
  assert.ok(all.length >= 16, `${all.length} themes`);
  const want = keys(themes.aimeros);
  assert.ok(want.includes('ansi'));
  for (const [k, th] of all) {
    assert.deepEqual(keys(th), want, `${k}: keys`);
    for (const c of want.filter((x) => x !== 'name' && x !== 'ansi')) assert.match(th[c], HEX, `${k}.${c}`);
    assert.equal(th.ansi.length, 16, `${k}: ansi`);
    for (const c of th.ansi) assert.match(c, HEX, `${k}.ansi`);
    assert.ok(contrast(th.fg, th.bg) >= 4.5, `${k}: fg on bg is ${contrast(th.fg, th.bg).toFixed(2)}`);
    // a light theme is one whose background is the lighter of the two
    assert.equal(!!th.light, lum(th.bg) > lum(th.fg), `${k}: light`);
  }
  // what the terminal is handed: xterm's own key names, in ansi's order
  const term = await page.evaluate(() => import('/assets/themes.js').then((m) => m.termTheme(window.AM.ui.theme())));
  const d = themes.dracula;
  assert.deepEqual([term.background, term.foreground, term.black, term.red, term.white, term.brightBlack, term.brightWhite], [d.bg, d.fg, d.ansi[0], d.ansi[1], d.ansi[7], d.ansi[8], d.ansi[15]]);
  assert.equal(Object.keys(term).length, 21);
  assert.deepEqual(t.errors, [], 'the console stayed clean');
});
