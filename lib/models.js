// Model/effort switching from the web chat, by driving the agent's own TUI.
const fs = require('fs');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const CLAUDE_SETTINGS = path.join(HOME, '.claude/settings.json');
const CODEX_MODELS = path.join(HOME, '.codex/models_cache.json');
const CODEX_CONFIG = path.join(HOME, '.codex/config.toml');

const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5' },
  { id: 'claude-fable-5-2', label: 'Fable 5.2' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
];
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

function list(kind) {
  if (kind === 'claude-code') return CLAUDE_MODELS.map((m) => ({ ...m, efforts: CLAUDE_EFFORTS }));
  if (kind === 'codex') {
    try {
      const d = JSON.parse(fs.readFileSync(CODEX_MODELS, 'utf8'));
      return (d.models || d).filter((m) => m.visibility === 'list')
        .map((m) => ({ id: m.slug, label: m.display_name || m.slug, efforts: (m.supported_reasoning_levels || []).map((r) => r.effort), def: m.default_reasoning_level }));
    } catch { return []; }
  }
  return [];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function screen(hc, t) { return (await hc.call('terminal.read', { terminal: t })).text || ''; }
async function until(hc, t, test, ms = 6000) {
  const end = Date.now() + ms;
  let s = '';
  while (Date.now() < end) {
    s = await screen(hc, t);
    if (test(s)) return s;
    await sleep(250);
  }
  return null;
}

// Claude: `/model <id>` and `/effort <level>` apply at once, but Claude also saves them as the
// default for new sessions. A switch from the phone is meant for this terminal only, so the
// user's settings.json is put back as it was once the TUI confirms.
async function switchClaude(hc, t, model, effort) {
  let before = null;
  try { before = fs.readFileSync(CLAUDE_SETTINGS, 'utf8'); } catch {}
  const steps = [];
  // The screen may still show an earlier confirmation, so wait for one more than there was.
  const count = (x, re) => (x.match(re) || []).length;
  async function run(cmd, okRe) {
    const bad = /Invalid|Unknown|not available|not supported/gi;
    const s0 = await screen(hc, t);
    const [ok0, bad0] = [count(s0, okRe), count(s0, bad)];
    await hc.call('terminal.send', { terminal: t, text: cmd });
    const s = await until(hc, t, (x) => count(x, okRe) > ok0 || count(x, bad) > bad0);
    if (!s || count(s, okRe) <= ok0) throw new Error(`Claude did not accept ${cmd}`);
    steps.push(cmd);
  }
  try {
    if (model) await run(`/model ${model}`, /Set model to/g);
    if (effort) await run(`/effort ${effort}`, new RegExp(`Set effort level to ${effort}`, 'gi'));
  } finally {
    if (before != null) {
      try { if (fs.readFileSync(CLAUDE_SETTINGS, 'utf8') !== before) fs.writeFileSync(CLAUDE_SETTINGS, before); } catch {}
    }
  }
  return { steps };
}

// Rows of a codex picker: "› 3. GPT-6.2-Astra   desc" → {n, label, sel}.
function pickerRows(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(›)?\s*(\d+)\.\s+(.+?)(?:\s{2,}.*)?$/.exec(line);
    if (m) rows.push({ n: +m[2], label: m[3].replace(/\s*\((current|default)\)\s*$/, '').trim(), sel: !!m[1] });
  }
  return rows;
}
const EFFORT_LABEL = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra', persistent: 'Persistent' };

// Move the › marker of the picker on screen to the row whose label matches, then return.
async function choose(hc, t, title, want) {
  const s = await until(hc, t, (x) => x.includes(title));
  if (!s) throw new Error(`codex picker "${title}" did not open`);
  const part = s.slice(s.lastIndexOf(title));
  const rows = pickerRows(part);
  const target = rows.find((r) => want(r.label));
  const cur = rows.find((r) => r.sel);
  if (!target || !cur) return { rows, target: null };
  const d = target.n - cur.n;
  if (d) await hc.call('terminal.keys', { terminal: t, keys: Array(Math.abs(d)).fill(d > 0 ? 'down' : 'up') });
  // Check the marker landed before confirming anything.
  const ok = await until(hc, t, (x) => { const r = pickerRows(x.slice(x.lastIndexOf(title))).find((y) => y.sel); return r && r.n === target.n; }, 3000);
  if (!ok) throw new Error(`could not move to "${target.label}" in the codex picker`);
  return { rows, target };
}

// Codex: `/model` opens a picker (model, then reasoning level). Drive it with arrow keys, reading
// the screen at each step; confirm the level with "s" (this session) so config.toml is left alone.
async function switchCodex(hc, t, model, effort) {
  const m = list('codex').find((x) => x.id === model);
  if (!m) throw new Error(`unknown codex model ${model}`);
  const norm = (s) => s.toLowerCase().replace(/[\s-]+/g, '');
  const esc = () => hc.call('terminal.keys', { terminal: t, keys: ['esc', 'esc'] }).catch(() => {});
  // Rows without an "s session" choice save to config.toml; the switch is for this terminal only.
  let before = null;
  try { before = fs.readFileSync(CODEX_CONFIG, 'utf8'); } catch {}
  try {
    await hc.call('terminal.send', { terminal: t, text: '/model' });
    const a = await choose(hc, t, 'Select Model', (l) => norm(l) === norm(m.label));
    if (!a.target) throw new Error(`${m.label} is not in codex's /model list`);
    await hc.call('terminal.keys', { terminal: t, keys: ['enter'] });
    const lvl = EFFORT_LABEL[effort || m.def] || 'Medium';
    const s = await until(hc, t, (x) => /Select Reasoning Level/.test(x) || !/Select Model/.test(x), 4000);
    if (s && /Select Reasoning Level/.test(s)) {
      let b = await choose(hc, t, 'Select Reasoning Level', (l) => l === lvl);
      if (!b.target) {
        // Max/Ultra sit behind "More reasoning…".
        b = await choose(hc, t, 'Select Reasoning Level', (l) => /^More reasoning/.test(l));
        if (!b.target) throw new Error(`no ${lvl} level for ${m.label}`);
        await hc.call('terminal.keys', { terminal: t, keys: ['enter'] });
        await sleep(400);
        b = await choose(hc, t, 'Reasoning', (l) => l === lvl);
        if (!b.target) throw new Error(`no ${lvl} level for ${m.label}`);
      }
      // "enter default · s session": s keeps the change to this session.
      const keysLine = await screen(hc, t);
      await hc.call('terminal.keys', { terminal: t, keys: [/s session/.test(keysLine) ? 's' : 'enter'] });
    }
    const done = await until(hc, t, (x) => !/Select (Model|Reasoning)/.test(x));
    if (!done) throw new Error('codex picker did not close');
    return { steps: ['/model', m.label, lvl] };
  } catch (e) {
    await esc();
    throw e;
  } finally {
    if (before != null) {
      await sleep(300);
      try { if (fs.readFileSync(CODEX_CONFIG, 'utf8') !== before) fs.writeFileSync(CODEX_CONFIG, before); } catch {}
    }
  }
}

module.exports = { list, switchClaude, switchCodex, pickerRows };
