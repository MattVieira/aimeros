// aimeros's own state: one append-only file of ops, folded in memory.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const COMPACT_AT = 2000;
const empty = () => ({ theme: 'aimeros', spaces: {} });
const blank = () => ({ aim: '', theme: null, panes: [], active: null });

const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 200);

// One space's next value, or the same object when the op changes nothing.
function space(sp, op) {
  const has = (id) => sp.panes.some((p) => p.id === id);
  const edit = (id, fn) => (has(id) ? { ...sp, panes: sp.panes.map((p) => (p.id === id ? fn(p) : p)) } : sp);
  switch (op.op) {
    case 'space.voice': return { ...sp, voice: op.voice };
    case 'space.aim': { const aim = oneLine(op.aim); return aim === sp.aim ? sp : { ...sp, aim }; }
    case 'space.theme': { const theme = op.theme || null; return theme === sp.theme ? sp : { ...sp, theme }; }
    case 'pane.open': {
      const p = op.pane;
      if (!p || !p.id || has(p.id)) return sp;
      const pane = { id: p.id, kind: p.kind, title: p.title, path: p.path || null, url: p.url || null, frameable: null, reason: null, by: p.by || 'user' };
      return { ...sp, panes: [...sp.panes, pane], active: op.background ? sp.active : p.id };
    }
    case 'pane.switch': return has(op.id) && sp.active !== op.id ? { ...sp, active: op.id } : sp;
    case 'pane.close': {
      const i = sp.panes.findIndex((p) => p.id === op.id);
      if (i < 0) return sp;
      const panes = sp.panes.filter((p) => p.id !== op.id);
      const next = panes[i] || panes[i - 1]; // right neighbour, else left
      return { ...sp, panes, active: sp.active === op.id ? (next ? next.id : null) : sp.active };
    }
    case 'pane.rename': return edit(op.id, (p) => ({ ...p, title: String(op.title) }));
    case 'pane.order': {
      const ids = (op.ids || []).filter(has);
      const named = ids.map((id) => sp.panes.find((p) => p.id === id));
      const panes = [...new Set(named), ...sp.panes.filter((p) => !ids.includes(p.id))];
      return panes.every((p, i) => p === sp.panes[i]) ? sp : { ...sp, panes };
    }
    case 'pane.patch': {
      const { frameable = null, reason = null } = op.patch || {};
      return edit(op.id, (p) => ({ ...p, frameable, reason }));
    }
    default: return sp;
  }
}

function reduce(state, op) {
  if (!op || typeof op.op !== 'string') return state;
  if (op.op === 'settings') return { ...state, settings: op.settings };
  if (op.op === 'theme') return op.theme && op.theme !== state.theme ? { ...state, theme: op.theme } : state;
  if (op.op === 'snapshot') return op.state && op.state.spaces ? { ...empty(), ...op.state } : state;
  if (!/^(space|pane)\./.test(op.op) || !op.space) return state;
  const before = state.spaces[op.space] || blank();
  const after = space(before, op);
  return after === before ? state : { ...state, spaces: { ...state.spaces, [op.space]: after } };
}

// What each op must carry. apply() refuses anything else, so the file only ever holds ops reduce understands.
const str = (v) => typeof v === 'string' && v !== '';
const NEEDS = {
  settings: (o) => o.settings?.voice,
  'space.voice': (o) => str(o.space) && (o.voice === null || typeof o.voice === 'object'),
  theme: (o) => str(o.theme),
  'space.aim': (o) => str(o.space) && (o.aim == null || typeof o.aim === 'string'),
  'space.theme': (o) => str(o.space) && (o.theme == null || typeof o.theme === 'string'),
  'pane.open': (o) => str(o.space) && o.pane && str(o.pane.id) && str(o.pane.kind),
  'pane.switch': (o) => str(o.space) && str(o.id),
  'pane.close': (o) => str(o.space) && str(o.id),
  'pane.rename': (o) => str(o.space) && str(o.id) && typeof o.title === 'string',
  'pane.order': (o) => str(o.space) && Array.isArray(o.ids),
  'pane.patch': (o) => str(o.space) && str(o.id) && o.patch && typeof o.patch === 'object',
  snapshot: (o) => o.state && typeof o.state.spaces === 'object',
};

function open(dir) {
  const file = path.join(dir, 'state.jsonl');
  const store = new EventEmitter();
  store.state = empty();
  let lines = 0;
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue;
      lines++;
      try { store.state = reduce(store.state, JSON.parse(line)); } catch {} // a torn last line
    }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (lines > COMPACT_AT) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ ts: Date.now(), op: 'snapshot', state: store.state }) + '\n');
    fs.renameSync(tmp, file);
  }
  store.apply = (op) => {
    if (!op || !NEEDS[op.op] || !NEEDS[op.op](op)) throw Object.assign(new Error(`bad op: ${op && op.op}`), { status: 400 });
    const next = reduce(store.state, op);
    if (next === store.state) return next;
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(file, JSON.stringify({ ts: Date.now(), ...op }) + '\n');
    store.state = next;
    store.emit('change', next);
    return next;
  };
  return store;
}

module.exports = { open, reduce, empty };
