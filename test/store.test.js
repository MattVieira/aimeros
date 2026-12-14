const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { open, reduce, empty } = require('../lib/store');

const fold = (ops, from = empty()) => ops.reduce(reduce, from);
const pane = (id, extra = {}) => ({ id, kind: 'md', title: `${id}.md`, path: `/w/${id}.md`, url: null, by: 't1', ...extra });
const three = () => fold(['a', 'b', 'c'].map((id) => ({ op: 'pane.open', space: 's', pane: pane(id) })));
const ids = (s) => s.spaces.s.panes.map((p) => p.id);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aimeros-store-'));

test('reduce: theme, global and per space', () => {
  let s = reduce(empty(), { op: 'theme', theme: 'dracula' });
  assert.equal(s.theme, 'dracula');
  s = reduce(s, { op: 'space.theme', space: 's', theme: 'nord' });
  assert.equal(s.spaces.s.theme, 'nord');
  assert.equal(reduce(s, { op: 'space.theme', space: 's', theme: null }).spaces.s.theme, null);
});

test('reduce: space.drop forgets a space', () => {
  const s = reduce(empty(), { op: 'space.theme', space: 's', theme: 'nord' });
  assert.deepEqual(reduce(s, { op: 'space.drop', space: 's' }).spaces, {});
  assert.equal(reduce(s, { op: 'space.drop', space: 'x' }), s);
});

test('reduce: an old space.aim line in the file changes nothing', () => {
  const s = reduce(empty(), { op: 'space.theme', space: 's', theme: 'nord' });
  assert.equal(reduce(s, { op: 'space.aim', space: 's', aim: 'ship it' }), s);
});

test('reduce: pane.open appends and activates, unless background', () => {
  let s = reduce(empty(), { op: 'pane.open', space: 's', pane: pane('a') });
  assert.deepEqual(s.spaces.s.panes, [{ id: 'a', kind: 'md', title: 'a.md', path: '/w/a.md', url: null, frameable: null, reason: null, by: 't1' }]);
  assert.equal(s.spaces.s.active, 'a');
  s = reduce(s, { op: 'pane.open', space: 's', pane: pane('b'), background: true });
  assert.deepEqual(ids(s), ['a', 'b']);
  assert.equal(s.spaces.s.active, 'a');
  assert.equal(reduce(s, { op: 'pane.open', space: 's', pane: pane('b') }), s, 'an id that is already open changes nothing');
});

test('reduce: pane.switch, pane.rename, pane.patch', () => {
  let s = reduce(three(), { op: 'pane.switch', space: 's', id: 'a' });
  assert.equal(s.spaces.s.active, 'a');
  assert.equal(reduce(s, { op: 'pane.switch', space: 's', id: 'nope' }), s);
  s = reduce(s, { op: 'pane.rename', space: 's', id: 'b', title: 'The plan' });
  assert.equal(s.spaces.s.panes[1].title, 'The plan');
  s = reduce(s, { op: 'pane.patch', space: 's', id: 'b', patch: { frameable: false, reason: 'x-frame-options: deny' } });
  assert.deepEqual([s.spaces.s.panes[1].frameable, s.spaces.s.panes[1].reason], [false, 'x-frame-options: deny']);
  assert.equal(s.spaces.s.panes[0].frameable, null);
});

test('reduce: pane.close picks the right neighbour, else the left one', () => {
  const at = (active) => reduce(three(), { op: 'pane.switch', space: 's', id: active });
  const close = (s, id) => reduce(s, { op: 'pane.close', space: 's', id });
  assert.equal(close(at('b'), 'b').spaces.s.active, 'c', 'the one to the right');
  assert.equal(close(at('c'), 'c').spaces.s.active, 'b', 'the last one falls back to the left');
  assert.equal(close(at('a'), 'a').spaces.s.active, 'b');
  assert.equal(close(at('c'), 'a').spaces.s.active, 'c', 'closing another pane leaves the active one');
  assert.deepEqual(ids(close(at('b'), 'b')), ['a', 'c']);
  let s = close(close(close(three(), 'a'), 'b'), 'c');
  assert.deepEqual([s.spaces.s.panes, s.spaces.s.active], [[], null]);
});

test('reduce: pane.order puts the named ids first and keeps the rest in order', () => {
  assert.deepEqual(ids(reduce(three(), { op: 'pane.order', space: 's', ids: ['c', 'a', 'b'] })), ['c', 'a', 'b']);
  assert.deepEqual(ids(reduce(three(), { op: 'pane.order', space: 's', ids: ['c', 'ghost'] })), ['c', 'a', 'b']);
});

test('reduce: snapshot replaces everything; an unknown op changes nothing', () => {
  const s = three();
  const snap = reduce(empty(), { op: 'snapshot', state: s });
  assert.deepEqual(snap, s);
  assert.equal(reduce(s, { op: 'pane.explode', space: 's', id: 'a' }), s);
  assert.equal(reduce(s, { op: 'nonsense' }), s);
  assert.equal(reduce(s, {}), s);
});

test('store: apply appends, emits, refuses a bad op; reopen gives the same state', () => {
  const dir = tmp();
  const store = open(dir);
  let changes = 0;
  store.on('change', () => changes++);
  store.apply({ op: 'theme', theme: 'dracula' });
  store.apply({ op: 'space.theme', space: 's', theme: 'nord' });
  store.apply({ op: 'pane.open', space: 's', pane: pane('a') });
  store.apply({ op: 'pane.open', space: 's', pane: pane('b', { kind: 'url', path: null, url: 'https://example.com' }) });
  store.apply({ op: 'pane.close', space: 's', id: 'a' });
  assert.equal(changes, 5);
  assert.throws(() => store.apply({ op: 'pane.explode', space: 's' }), (e) => e.status === 400);
  assert.throws(() => store.apply({ op: 'space.theme', theme: 'no space' }), (e) => e.status === 400);
  assert.throws(() => store.apply({ op: 'space.aim', space: 's', aim: 'gone' }), (e) => e.status === 400);
  store.apply({ op: 'theme', theme: 'dracula' }); // no change: nothing written
  const lines = fs.readFileSync(path.join(dir, 'state.jsonl'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 5);
  assert.ok(JSON.parse(lines[0]).ts);
  assert.deepEqual(open(dir).state, store.state);
  assert.equal(store.state.spaces.s.active, 'b');
});

test('store: open compacts a long file into one snapshot line and keeps the state', () => {
  const dir = tmp();
  const file = path.join(dir, 'state.jsonl');
  const ops = [{ op: 'pane.open', space: 's', pane: pane('a') }, { op: 'pane.open', space: 's', pane: pane('b') }];
  for (let i = 0; i < 2100; i++) ops.push({ op: 'space.theme', space: 's', theme: `t${i}` });
  fs.writeFileSync(file, ops.map((o) => JSON.stringify(o)).join('\n') + '\n');
  const store = open(dir);
  assert.deepEqual(store.state, fold(ops));
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).op, 'snapshot');
  store.apply({ op: 'theme', theme: 'nord' });
  assert.deepEqual(open(dir).state, { ...fold(ops), theme: 'nord' });
});

test('run ops: start, end once, ack failures, keep the last 200 per schedule', () => {
  const run = (id, started) => ({ op: 'run.start', run: { id, schedule: '/f/a.sh', started } });
  let s = fold([run('r1', 1), { op: 'run.end', schedule: '/f/a.sh', id: 'r1', ended: 5, result: 'fail', exit: 2, summary: 'boom' }]);
  assert.deepEqual(s.runs['/f/a.sh'], [{ id: 'r1', schedule: '/f/a.sh', started: 1, ended: 5, result: 'fail', exit: 2, summary: 'boom' }]);
  assert.equal(reduce(s, { op: 'run.end', schedule: '/f/a.sh', id: 'r1', ended: 9, result: 'ok' }), s, 'a run ends once');
  assert.equal(reduce(s, run('r1', 1)), s, 'a run starts once');
  s = reduce(s, { op: 'run.ack' });
  assert.equal(s.runs['/f/a.sh'][0].acked, true);
  assert.equal(reduce(s, { op: 'run.ack' }), s, 'nothing left to ack changes nothing');
  for (let i = 2; i <= 205; i++) s = reduce(s, run(`r${i}`, i));
  assert.equal(s.runs['/f/a.sh'].length, 200);
  assert.equal(s.runs['/f/a.sh'][0].id, 'r6');
  s = reduce(s, { op: 'sched.folder', folder: '/f' });
  assert.deepEqual(s.folders, ['/f']);
  assert.equal(reduce(s, { op: 'sched.folder', folder: '/f' }), s);
});

test('run ops: apply refuses what reduce would not understand', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'am-store-'));
  try {
    const st = open(dir);
    for (const bad of [{ op: 'run.start', run: { id: 'r' } }, { op: 'run.end', schedule: 's', id: 'r', ended: 1, result: 'meh' }, { op: 'run.ack', ids: [1] }, { op: 'sched.folder' }]) {
      assert.throws(() => st.apply(bad), (e) => e.status === 400, JSON.stringify(bad));
    }
    st.apply({ op: 'run.start', run: { id: 'r', schedule: 's', started: 1 } });
    assert.deepEqual(open(dir).state.runs.s[0].id, 'r', 'it survives a reopen');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
