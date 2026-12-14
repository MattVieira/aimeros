const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { open, PHONE } = require('./harness');

// A 1x1 png, for the attachment tray.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let t, page, A, B;
test.before(async () => {
  t = await open({ spaces: [{ name: '📦 Export', tabs: 2 }] });
  page = t.page;
  [A, B] = t.spaces[0].tabs.map((x) => x.terminal);
});
test.after(async () => { if (t) await t.stop(); });

const select = (to, p = page) => p.evaluate((x) => window.AM.select(x), to);
// xterm draws its rows as DOM, so the screen is text in the page.
const onScreen = (re, p = page) => p.waitForFunction((src) => { const r = document.querySelector('#xterm .xterm-rows'); return !!r && new RegExp(src).test(r.innerText); }, re.source, { timeout: 8000 });
const typeLine = async (line, p = page) => { await p.click('#xterm'); await p.keyboard.type(line); await p.keyboard.press('Enter'); };
const inHistory = async (terminal, re) => {
  for (let i = 0; i < 80; i++) {
    const { text } = await t.hc.call('terminal.read', { terminal });
    if (re.test(text || '')) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

test('terminal: a seeded tab opens on its live screen, and typing reaches the shell', async () => {
  await select({ conv: A, mode: 'term' });
  assert.ok(await page.locator('#term').isVisible());
  assert.ok(!(await page.locator('#chat').isVisible()));
  await onScreen(/\$/); // the prompt
  await typeLine('echo am-$((40+2))');
  await onScreen(/am-42/);
});

test('terminal: it refits when its container changes size, with no call into the feature', async () => {
  await typeLine('echo w1-$(tput cols)-');
  await onScreen(/w1-\d+-/);
  const cols = async (tag) => +(await page.locator('#xterm .xterm-rows').innerText()).match(new RegExp(`${tag}-(\\d+)-`))[1];
  const before = await cols('w1');
  await page.evaluate(() => document.documentElement.style.setProperty('--split', '25%')); // what the divider does
  await page.waitForTimeout(400);
  await typeLine('echo w2-$(tput cols)-');
  await onScreen(/w2-\d+-/);
  assert.ok(await cols('w2') < before, 'narrower after the left half shrank');
  await page.evaluate(() => document.documentElement.style.removeProperty('--split'));
  await typeLine('clear');
});

test('terminal: its colours follow the theme', async () => {
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#xterm .xterm-scrollable-element')).backgroundColor);
  assert.equal(await bg(), 'rgb(12, 13, 16)'); // aimeros bg2
  await t.api('/api/space/theme', { space: t.spaces[0].id, theme: 'dracula' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#xterm .xterm-scrollable-element')).backgroundColor === 'rgb(33, 34, 44)'); // dracula bg2
  await t.api('/api/space/theme', { space: t.spaces[0].id, theme: null });
});

test('chat: an `aimeros say` message shows highlighted, rendered as markdown', async () => {
  await page.click('#toggle'); // the header's toggle is how a person gets there
  assert.equal(await page.evaluate(() => window.AM.sel.mode), 'chat');
  assert.ok(await page.locator('#chat').isVisible());
  await t.api('/api/say', { to: A, text: 'Blocked: **which** staging bucket?' });
  const said = page.locator('#msgs .said');
  await said.waitFor();
  assert.match(await said.innerText(), /Blocked: which staging bucket\?/);
  assert.equal(await said.locator('.a strong').innerText(), 'which');
});

test('chat: the composer sends to the terminal', async () => {
  await page.fill('#input', 'echo chat-$((50+5))');
  await page.click('#send');
  assert.ok(await inHistory(A, /chat-55/), 'the shell ran what the composer sent');
  assert.equal(await page.inputValue('#input'), '');
  await page.locator('#msgs .u .bubble').waitFor();
});

test('chat: a picked png shows as a chip in the tray', async () => {
  const file = path.join(t.folder, 'dot.png');
  fs.writeFileSync(file, PNG);
  await page.setInputFiles('#ffile', file);
  await page.locator('#atts .att.img img').waitFor();
  assert.equal(await page.locator('#atts .att').count(), 1);
  assert.ok(await page.locator('#send').isEnabled());
});

test('chat: a file dropped on the chat lands in the tray', async () => {
  const before = await page.locator('#atts .att').count();
  const shown = await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['hello'], 'dropped.txt', { type: 'text/plain' }));
    const chat = document.querySelector('#chat');
    chat.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const over = chat.classList.contains('dropping');
    chat.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return { over, after: chat.classList.contains('dropping') };
  });
  assert.deepEqual(shown, { over: true, after: false }, 'the drop target shows while dragging, and goes');
  await page.locator('#atts .att.doc', { hasText: 'dropped.txt' }).waitFor();
  assert.equal(await page.locator('#atts .att').count(), before + 1);
  await page.locator('#atts .att.doc', { hasText: 'dropped.txt' }).locator('[data-unatt]').click();
});

test('the ⋯ menu opens the details sheet for this terminal', async () => {
  await page.click('#more');
  await page.locator('#menu button[data-act="details"]').click();
  assert.match(await page.locator('#sheetbody').innerText(), new RegExp(`Terminal\\s+${A}`));
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('#sheet').isVisible()));
});

test('selecting another tab swaps the chat, and the first tab keeps its unsent draft', async () => {
  await page.fill('#input', 'a draft for the first tab');
  await select({ conv: B, mode: 'chat' });
  await page.waitForFunction(() => !document.querySelector('#msgs .said'));
  assert.equal(await page.inputValue('#input'), '');
  assert.equal(await page.locator('#atts .att').count(), 0);
  await t.api('/api/say', { to: B, text: 'second tab here' });
  await page.locator('#msgs .said').waitFor();
  assert.match(await page.locator('#msgs .said').innerText(), /second tab here/);

  await select({ conv: A, mode: 'chat' });
  await page.waitForFunction(() => /staging bucket/.test(document.querySelector('#msgs').innerText));
  assert.doesNotMatch(await page.locator('#msgs').innerText(), /second tab here/);
  assert.equal(await page.inputValue('#input'), 'a draft for the first tab');
  assert.equal(await page.locator('#atts .att').count(), 1);
});

test('a child conversation reads "child of <parent>" under its title', async () => {
  const kid = await t.hc.call('terminal.run', { argv: ['bash'], cwd: t.folder, parent: A });
  try {
    await page.locator(`.crow[data-conv="${kid.address}"]`).waitFor({ timeout: 4000 });
    await select({ conv: kid.address });
    const parent = await page.evaluate((a) => window.AM.state.spaces[0].convs.find((c) => c.address === a).title, A);
    assert.equal(await page.locator('#sub').innerText(), `child of ${parent}`);
    await select({ conv: A, mode: 'chat' });
    assert.ok(!(await page.locator('#sub').isVisible()));
  } finally {
    await t.hc.call('terminal.kill', { terminal: kid.address }).catch(() => {});
  }
});

test('with no conversation selected, the empty state shows', async () => {
  const bare = await t.newPage();
  await bare.evaluate(() => { window.AM.sel = { space: null, conv: null, mode: 'chat' }; window.AM.emit('select', window.AM.sel); });
  assert.ok(await bare.locator('#empty').isVisible());
  assert.ok(!(await bare.locator('#chat').isVisible()));
  assert.ok(!(await bare.locator('#toggle').isVisible()));
  await bare.context().close();
});

test('phone: chat mode shows the composer inside the viewport, terminal mode the key bar', async () => {
  const phone = await t.newPage({ viewport: PHONE, hasTouch: true });
  await select({ conv: B, mode: 'chat' }, phone);
  const box = await phone.locator('#composer').boundingBox();
  assert.ok(box && box.y >= 0 && box.y + box.height <= PHONE.height && box.x >= 0 && box.x + box.width <= PHONE.width, JSON.stringify(box));
  await select({ conv: B, mode: 'term' }, phone);
  await onScreen(/\$/, phone);
  const keys = await phone.locator('#keys').boundingBox();
  assert.ok(keys && keys.y + keys.height <= PHONE.height, JSON.stringify(keys));
  await phone.tap('#keys [data-key="line"]');
  assert.ok(await phone.locator('#tinput').isVisible());
  await phone.fill('#tinput', 'echo line-$((60+6))');
  await phone.tap('#tenter');
  await onScreen(/line-66/, phone);
  await phone.context().close();
});

test('the console stayed clean', () => { assert.deepEqual(t.errors, []); });
