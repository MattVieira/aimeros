#!/usr/bin/env node
// Desktop screenshots of the three split-view mockups, taken against the LIVE here.now copies
// (MNC-353). Every shot is driven with a real mouse and keyboard, so what the page shows is what a
// person at a 1440x900 window gets. Writes shots/<layout>-<key>.webp (2880 wide, for zooming),
// shots/<layout>-<key>.t.webp (1440 wide, for the page) and shots/shots.json, which index.html reads.
//
// Needs playwright-core (not a dependency of aimeros), Chrome and ffmpeg:
//   npm i --prefix /tmp/pw playwright-core
//   NODE_PATH=/tmp/pw/node_modules node design/split-view/gallery/shoot.js [a|b|c ...]
// Live copy (here.now, permanent): https://regal-lodge-6b49.here.now/
// Republish to the same URL, from design/split-view:
//   publish.sh gallery --slug regal-lodge-6b49
const { chromium } = require('playwright-core');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, 'shots');
const W = 1440, H = 900;
const PASTED = 'snowy-canopy-vy4r.here.now'; // the vision page: a site that allows embedding

const LAYOUTS = {
  a: {
    name: 'A', title: 'Sidebar', url: 'https://radiant-realm-7ajb.here.now/',
    blurb: 'Spaces in a sidebar, then chat, then panes.',
    openList: async () => {},
    space: (id) => `#side .sprow[data-space="${id}"]`,
    spaceDrag: (id) => `#side .spblk[data-rid="${id}"] > .sprow`,
    spaceName: '#side .sprow[data-space="export"] .at',
    aimLine: '.aimstrip [data-aim-line]',
    conv: (id) => `#side .crow[data-conv="${id}"]`,
    settings: '#side [data-settings]',
    chatSide: 'left',
  },
  b: {
    name: 'B', title: 'Top bar', url: 'https://stellar-glacier-848q.here.now/',
    blurb: 'The space, its aim and its conversations in a bar on top. Spaces are a menu. No sidebar.',
    openList: async (page) => { if (await page.locator('#aimmenu').isHidden()) await page.click('#aimsw'); },
    space: (id) => `#aimmenu .sprow[data-space="${id}"]`,
    spaceDrag: (id) => `#aimmenu .sprow[data-rid="${id}"]`,
    spaceName: '#aimsw [data-space-name]',
    aimLine: '#aimbar .aimline [data-aim-line]',
    conv: (id) => `#aimbar .strip [data-conv="${id}"]`,
    settings: '#aimbar [data-settings]',
    chatSide: 'left',
  },
  c: {
    name: 'C', title: 'Rail', url: 'https://pure-castle-8x3m.here.now/',
    blurb: 'Spaces on a thin rail, panes first, chat on the right under a card for the space.',
    openList: async () => {},
    space: (id) => `#rail .tilebtn[data-space="${id}"]`,
    spaceDrag: (id) => `#rail .tilebtn[data-rid="${id}"]`,
    spaceName: '#rail .tilebtn[data-space="export"] .ak',
    aimLine: '#achead [data-aim-line]',
    conv: (id) => `#aimcard .crow[data-conv="${id}"]`,
    settings: '#rail [data-settings]',
    chatSide: 'right',
  },
};

const STEPS = [
  [1, 'At rest'], [2, 'The space list'], [3, 'Switching space'], [4, 'Settings and themes'],
  [5, 'Rename, mid-edit'], [6, 'Drag to reorder'], [7, 'Panes'], [8, 'Add a pane'],
  [9, 'A child conversation'], [10, 'The agent moves panes'], [11, 'The divider'], [12, 'Only in this layout'],
].map(([n, title]) => ({ n, title }));

const centre = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
const settle = (page, ms = 250) => page.waitForTimeout(ms);
// a press that travels: down on one thing, a few moves, and the mouse still held at the end
async function dragTo(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x + (to.x - from.x) * 0.2, from.y + (to.y - from.y) * 0.2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await settle(page, 120);
}
async function say(page, text, wait = 1150) { await page.click('#input'); await page.keyboard.type(text); await page.keyboard.press('Enter'); await settle(page, wait); }

// Each scenario starts from a freshly loaded page. snap(key, caption) names the shot; the same
// key in A, B and C is the same moment, which is what the side-by-side view lines up.
const SCENARIOS = [
  async ({ page, L, snap }) => {
    await snap('1', 'The Export space. Chat on one side, status.html open as a pane on the other.');
  },
  async ({ page, L, snap, zoom }) => {
    await L.openList(page); await page.hover(L.space('review'));
    await snap('2', { a: 'The sidebar is always there. The current space unfolds into its conversations.', b: 'The spaces menu, opened from the space name.', c: 'The rail is always there. One tile per space.' }[L.id]);
    await zoom('2z', 'Close up. Each space is drawn in its own theme.');
  },
  async ({ page, L, snap }) => {
    await L.openList(page); await page.click(L.space('review')); await settle(page, 500);
    await snap('3a', 'Review, which carries Dracula. Its own panes and conversations come back.');
    await L.openList(page); await page.click(L.space('soak')); await settle(page, 500);
    await snap('3b', 'Soak, in Solarized Light. It has no aim line, so the slot offers to add one.');
  },
  async ({ page, L, snap }) => {
    await page.click(L.settings); await page.waitForSelector('#settings'); await settle(page);
    await snap('4a', 'Settings. The theme picker, on its Global tab.');
    await page.click('#settings .th[data-theme="gruvbox-dark"]'); await settle(page);
    await snap('4b', 'Gruvbox Dark picked. The window recolours behind the panel.');
    await page.keyboard.press('Escape'); await page.mouse.move(W / 2, H - 6); await settle(page);
    await snap('4c', 'The window afterwards. Spaces with a theme of their own keep it.');
    await page.click(L.settings); await page.waitForSelector('#settings'); await page.click('#settings [data-scope="space"]');
    await page.click('#settings .th[data-theme="nord"]'); await settle(page);
    await snap('4d', 'The per-space tab. Export alone takes Nord.');
  },
  async ({ page, L, snap }) => {
    await page.dblclick(L.spaceName); await page.waitForSelector('.editing');
    await page.keyboard.insertText('🚀 Export v2'); await settle(page);
    await snap('5a', { a: 'Double-click the name in the sidebar and type. Emoji allowed.', b: 'Double-click the name in the bar and type. Emoji allowed.', c: 'Double-click a tile. The field lifts out beside the rail.' }[L.id], { caret: true });
    await page.keyboard.press('Enter'); await settle(page, 200);
    await snap('5b', 'Enter saves it to herdr. The leading emoji becomes the tile.');
    await settle(page, 1700);
    await page.dblclick(L.aimLine); await page.waitForSelector('.editing');
    await page.keyboard.insertText('Export 50k images in under 20 s'); await settle(page);
    await snap('5c', 'The aim line edits the same way.', { caret: true });
  },
  async ({ page, L, snap }) => {
    const from = await centre(page, '.art .tab[data-tab="status"]'), to = await centre(page, '.art .tab[data-tab="pr"]');
    await dragTo(page, from, { x: to.x + 30, y: to.y });
    await snap('6a', 'A pane mid-drag. The status pane is on its way past the PR.');
    await page.mouse.up(); await settle(page, 150);
    await snap('6b', 'Dropped. The new order is saved in aimeros.');
    await settle(page, 1700);
    await L.openList(page);
    const s = await centre(page, L.spaceDrag('soak')), top = await centre(page, L.spaceDrag('export'));
    await dragTo(page, s, { x: s.x, y: top.b.y + 4 });
    await snap('6c', 'A space mid-drag. Soak is going to the top.');
    await page.mouse.up(); await settle(page, 150);
    await snap('6d', 'Dropped. The order of spaces is saved to herdr.');
  },
  async ({ page, L, snap }) => {
    await snap('7a', 'status.html, a live HTML page from the repo.');
    await page.click('.art .tab[data-tab="plan"]'); await settle(page);
    await snap('7b', 'plan.md, rendered.');
    await page.click('.art .tab[data-tab="pr"]'); await settle(page);
    await snap('7c', 'A GitHub PR. GitHub refuses to be embedded, so the pane is a card with a way out.');
  },
  async ({ page, L, snap }) => {
    await page.click('.art [data-add]'); await page.waitForSelector('#adder'); await settle(page);
    await snap('8a', 'The + picker. A URL field on top, the repo files under it.');
    // insertText, not type: the field's keydown handler returns false for every key but Enter,
    // which cancels typing in the live mockups. Pasting works, and that is what this stands in for.
    await page.click('#addurl'); await page.keyboard.insertText(PASTED); await settle(page);
    await snap('8b', 'A URL in the field. Pasting one opens it straight away.', { caret: true });
    await page.click('#addgo'); await page.waitForLoadState('networkidle'); await page.mouse.move(W / 2, H - 6); await settle(page, 900);
    await snap('8c', 'The URL as a pane. This site allows embedding, so it loads in place.');
    await page.click('.art [data-add]'); await page.waitForSelector('#adder'); await page.hover('#adder .file[data-name="decisions.md"]'); await settle(page);
    await snap('8d', 'Picking a repo file. Files that are already panes say "open".');
    await page.click('#adder .file[data-name="decisions.md"]'); await page.mouse.move(W / 2, H - 6); await settle(page);
    await snap('8e', 'decisions.md is now the fifth pane.');
  },
  async ({ page, L, snap }) => {
    await page.click(L.conv('stream')); await settle(page, 400);
    await snap('9a', 'Stream the zip, a child conversation on codex. The panes did not move.');
    await page.click(L.conv('bench')); await settle(page, 400);
    await snap('9b', 'The blocked child, 50k benchmark, waiting on an answer. Same panes.');
  },
  async ({ page, L, snap }) => {
    await say(page, 'Put the decisions log next to the plan.');
    await snap('10a', 'After a message, the agent opens decisions.md and says so.');
    await settle(page, 1500);
    await say(page, 'Back to the status page.');
    await snap('10b', 'Next reply, the agent switches you to the status pane.');
    await settle(page, 1500);
    await say(page, 'Close what you opened.');
    await snap('10c', 'Then it closes the pane it opened.');
  },
  async ({ page, L, snap }) => {
    const d = await centre(page, '.divider'), sp = await page.locator('#split').boundingBox();
    const chatWide = L.chatSide === 'left' ? sp.x + sp.width * 0.95 : sp.x + sp.width * 0.05;
    const paneWide = L.chatSide === 'left' ? sp.x + sp.width * 0.05 : sp.x + sp.width * 0.95;
    await dragTo(page, d, { x: chatWide, y: d.y });
    await snap('11a', 'Chat as wide as the divider allows, 72%.');
    await page.mouse.up();
    const d2 = await centre(page, '.divider');
    await dragTo(page, d2, { x: paneWide, y: d2.y });
    await snap('11b', 'Panes as wide as it allows. Chat stops at 26%.');
    await page.mouse.up();
  },
  // states only one layout has
  async ({ page, L, snap }) => {
    if (L.id === 'a') {
      await page.click(L.conv('explore')); await settle(page, 400);
      await snap('12a', 'The whole tree is in the sidebar, so a subagent two levels down is one click.');
    }
    if (L.id === 'b') {
      await page.click(L.conv('explore')); await settle(page, 400);
      await snap('12a', 'Conversations are a strip of chips. The subagent is the last chip.');
      await page.click('.art .tab[data-tab="plan"]'); await page.mouse.move(W / 2, H - 60); await settle(page);
      await snap('12b', 'The source line sits under the pane, like a browser status bar.');
    }
    if (L.id === 'c') {
      await page.click('#achead'); await page.mouse.move(W / 2, H - 6); await settle(page, 400);
      await snap('12a', 'The space card folds. The conversation list goes and the chat gets the height.');
      await page.dblclick('#achead [data-space-name]'); await page.waitForSelector('.editing');
      await page.keyboard.insertText('🚀 Export v2'); await settle(page);
      await snap('12b', 'The space can also be renamed from its card.', { caret: true });
    }
  },
];

(async () => {
  const only = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '../../../public/logo/full-draw/icon.svg'), path.join(OUT, 'icon.svg')); // the page's favicon
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const shots = [];
  for (const id of Object.keys(LAYOUTS)) {
    const L = { id, ...LAYOUTS[id] };
    if (only.length && !only.includes(id)) continue;
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    for (const run of SCENARIOS) {
      const page = await ctx.newPage();
      await page.goto(L.url, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready); await page.mouse.move(W / 2, H - 6); await settle(page, 300);
      const save = (key, caption, png) => {
        const base = `${id}-${key}`, tmp = path.join(OUT, base + '.png');
        fs.writeFileSync(tmp, png);
        const ff = (out, ...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, ...a, path.join(OUT, out)]);
        ff(base + '.webp', '-quality', '86'); ff(base + '.t.webp', '-vf', `scale=${W}:-1:flags=lanczos`, '-quality', '82');
        fs.unlinkSync(tmp);
        shots.push({ layout: id, key, step: parseInt(key, 10), caption, file: base + '.webp', thumb: base + '.t.webp' });
        console.log(base, '·', caption);
      };
      const snap = async (key, caption, o = {}) => save(key, caption, await page.screenshot({ caret: o.caret ? 'initial' : 'hide' }));
      // the top-left quarter at twice the scale, through CDP because page.screenshot cannot scale a clip
      const zoom = async (key, caption) => {
        const cdp = await ctx.newCDPSession(page);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W / 2, height: H / 2, scale: 2 } });
        save(key, caption, Buffer.from(data, 'base64'));
      };
      await run({ page, L, snap, zoom });
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  // a partial run keeps the other layouts' entries. v goes on every image URL: here.now caches
  // files for an hour, and a reshoot reuses the names.
  const file = path.join(OUT, 'shots.json');
  const old = only.length && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)).shots.filter((s) => !only.includes(s.layout)) : [];
  const layouts = Object.fromEntries(Object.entries(LAYOUTS).map(([k, v]) => [k, { name: v.name, title: v.title, url: v.url, blurb: v.blurb }]));
  const order = Object.keys(LAYOUTS);
  const all = [...old, ...shots].sort((x, y) => order.indexOf(x.layout) - order.indexOf(y.layout));
  fs.writeFileSync(file, JSON.stringify({ taken: new Date().toISOString().slice(0, 10), v: Date.now().toString(36), size: `${W}x${H}`, layouts, steps: STEPS, shots: all }, null, 1));
  console.log(`${all.length} shots in ${OUT}`);
})().catch((e) => { console.error(e); process.exit(1); });
