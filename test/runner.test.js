const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('../lib/store');
const runner = require('../lib/runner');
const { DIR } = require('../lib/schedule');

// A runner on fakes: a clock the test moves, spaces it edits, terminals it plays.
function rig({ spaces: names = ['A'] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'am-run-'));
  const folders = {};
  const spaces = names.map((n, i) => { folders[n] = path.join(root, n); fs.mkdirSync(path.join(folders[n], DIR), { recursive: true }); return { id: `sp${i}`, name: n, folder: folders[n] }; });
  const st = store.open(path.join(root, 'state'));
  let clock = new Date('2026-12-14T08:00').getTime();
  const terms = new Map();   // address → {status}
  const opened = [], closed = [], killed = [], timers = [];
  let n = 0;
  const r = runner.create({
    store: st, runDir: path.join(root, 'runs'), grace: 10000,
    now: () => clock,
    later: (fn, ms) => timers.push({ fn, at: clock + ms }),
    spaces: () => spaces,
    term: (a) => terms.get(a) || null,
    open: async (space, argv, opts) => { const terminal = `t${++n}`; terms.set(terminal, { address: terminal, status: null }); opened.push({ space, argv, opts, terminal }); return { tab: `tab${n}`, terminal }; },
    close: async (space, tab) => closed.push({ space, tab }),
    kill: async (t) => { killed.push(t); terms.delete(t); },
    read: async (t) => `$ ./x\nhello\nlast line ${t}\n\n── exit 0 ──\nuser@box:~$ `,
    transcript: async () => ({ transcript: '/tmp/x.jsonl', summary: 'All done.' }),
  });
  const write = (sp, file, text) => fs.writeFileSync(path.join(folders[sp], DIR, file), text);
  const exit = (run, code) => fs.writeFileSync(path.join(root, 'runs', `${run.id}.exit`), `${code}\n`);
  const runs = (id) => st.state.runs[id] || [];
  const fire = async () => { for (const t of timers.splice(0)) if (t.at <= clock) await t.fn(); else timers.push(t); };
  return {
    r, st, spaces, folders, terms, opened, closed, killed, write, exit, runs, fire,
    set now(v) { clock = typeof v === 'string' ? new Date(v).getTime() : v; }, get now() { return clock; },
    advance(ms) { clock += ms; },
    done() { fs.rmSync(root, { recursive: true, force: true }); },
  };
}

test('discovery: schedules belong to the space with the folder; a folder with no space is an orphan, and comes back', async () => {
  const t = rig({ spaces: ['A', 'B'] });
  try {
    t.write('A', 'backup.sh', '# every: 09:00\necho hi\n');
    t.write('B', 'triage.md', '---\nevery: weekdays 10:00\n---\nTriage.\n');
    let list = t.r.scan();
    assert.deepEqual(list.map((s) => [s.name, s.space, s.orphan]), [['backup', 'sp0', false], ['triage', 'sp1', false]]);
    assert.deepEqual(t.st.state.folders.sort(), [t.folders.A, t.folders.B].sort());

    const b = t.spaces.pop(); // space B is killed
    list = t.r.scan();
    const tri = list.find((s) => s.name === 'triage');
    assert.equal(tri.orphan, true);
    assert.equal(tri.space, null);
    const sum = t.r.summaries().find((s) => s.name === 'triage');
    assert.equal(sum.next, null, 'an orphan does not run');
    await assert.rejects(t.r.run(tri), (e) => e.status === 409 && /no space/.test(e.message));

    t.spaces.push({ ...b, id: 'sp9' }); // a new space on the same folder
    assert.equal(t.r.scan().find((s) => s.name === 'triage').space, 'sp9');
  } finally { t.done(); }
});

test('due: a shell schedule starts at its time as a tab, succeeds, and its tab closes after the grace', async () => {
  const t = rig();
  try {
    t.write('A', 'backup.sh', '# every: 09:00\necho hi\n');
    await t.r.tick(); // first seen at 08:00
    assert.equal(t.opened.length, 0);
    t.now = '2026-12-14T09:00:10';
    await t.r.tick();
    assert.equal(t.opened.length, 1);
    const o = t.opened[0];
    assert.equal(o.space, 'sp0');
    assert.deepEqual(o.argv.slice(0, 2), ['bash', '-c']);
    assert.equal(o.argv[4], path.join(t.folders.A, DIR, 'backup.sh'));
    assert.equal(o.opts.name, 'backup');
    const id = path.join(t.folders.A, DIR, 'backup.sh');
    const [run] = t.runs(id);
    assert.equal(run.terminal, o.terminal);
    assert.equal(o.opts.labels['aimeros.run'], run.id);
    assert.equal(t.r.summaries()[0].running, run.id);

    await t.r.tick(); // still running: not started twice
    assert.equal(t.opened.length, 1);

    t.advance(3000);
    t.exit(run, 0);
    await t.r.watch();
    const ended = t.runs(id)[0];
    assert.equal(ended.result, 'ok');
    assert.equal(ended.exit, 0);
    assert.equal(ended.duration, 3000);
    assert.equal(ended.summary, `last line ${o.terminal}`);
    assert.match(fs.readFileSync(ended.output, 'utf8'), /hello\n.*\n\n── exit 0 ──\n$/);
    assert.equal(t.closed.length, 0, 'not before the grace');
    t.advance(10000);
    await t.fire();
    assert.deepEqual(t.closed, [{ space: 'sp0', tab: run.tab }]);

    t.now = '2026-12-14T12:00';
    await t.r.tick();
    assert.equal(t.opened.length, 1, 'the next is tomorrow');
    assert.equal(new Date(t.r.summaries()[0].next).getDate(), 15);
  } finally { t.done(); }
});

test('a failing shell run keeps its tab and counts as an unacknowledged failure until acked', async () => {
  const t = rig();
  try {
    t.write('A', 'check.sh', '# every: every 1h\nexit 3\n');
    const [s] = t.r.scan();
    const run = await t.r.run(s);
    assert.equal(run.trigger, 'manual');
    t.exit(run, 3);
    await t.r.watch();
    t.advance(60000);
    await t.fire();
    assert.equal(t.closed.length, 0);
    const [ended] = t.runs(s.id);
    assert.deepEqual([ended.result, ended.exit], ['fail', 3]);
    assert.equal(t.r.state().failures, 1);
    t.r.ack();
    assert.equal(t.r.state().failures, 0);
  } finally { t.done(); }
});

test('catch-up: off across several slots is one run; a due run while one is going is recorded as skipped', async () => {
  const t = rig();
  try {
    t.write('A', 'sync.sh', '# every: every 1h\n# timeout: 3h\nsleep 1\n');
    await t.r.tick();
    t.advance(5 * 3600e3); // five slots missed
    await t.r.tick();
    await t.r.tick();
    assert.equal(t.opened.length, 1, 'once');
    t.advance(3600e3); // the next slot while the first still runs
    await t.r.tick();
    const id = t.r.list()[0].id;
    assert.deepEqual(t.runs(id).map((r) => r.result), [null, 'skipped']);
    await t.r.tick();
    assert.equal(t.runs(id).length, 2, 'one skipped per slot');
  } finally { t.done(); }
});

test('timeout kills the terminal and marks the run; paused and broken schedules never start', async () => {
  const t = rig();
  try {
    t.write('A', 'slow.sh', '# every: 09:00\n# timeout: 5m\nsleep 999\n');
    t.write('A', 'off.sh', '# every: 09:00\n# paused: true\n');
    t.write('A', 'bad.sh', '# every: whenever\n');
    await t.r.tick();
    t.now = '2026-12-14T09:00';
    await t.r.tick();
    assert.deepEqual(t.opened.map((o) => o.opts.name), ['slow']);
    t.advance(5 * 60e3 + 1);
    await t.r.watch();
    const id = t.r.list().find((s) => s.name === 'slow').id;
    assert.equal(t.runs(id)[0].result, 'timeout');
    assert.deepEqual(t.killed, [t.opened[0].terminal]);
    const bad = t.r.summaries().find((s) => s.name === 'bad');
    assert.match(bad.error, /cannot read/);
    await assert.rejects(t.r.run(t.r.list().find((s) => s.name === 'bad')), (e) => e.status === 409);
  } finally { t.done(); }
});

test('claude runs: done is ok with the last words; error and `run fail` are failures; a vanished agent fails', async () => {
  const t = rig();
  try {
    t.write('A', 'triage.md', '---\nevery: 09:00\n---\nTriage the inbox.\n');
    const [s] = t.r.scan();
    let run = await t.r.run(s);
    assert.deepEqual(t.opened[0].argv, ['claude', 'Triage the inbox.']);
    t.terms.get(run.terminal).status = { state: 'idle' };
    await t.r.watch();
    assert.equal(t.runs(s.id)[0].ended, null, 'idle before any work is the start, not the end');
    t.terms.get(run.terminal).status = { state: 'working' };
    await t.r.watch();
    t.terms.get(run.terminal).status = { state: 'done' };
    await t.r.watch();
    assert.deepEqual([t.runs(s.id)[0].result, t.runs(s.id)[0].summary, t.runs(s.id)[0].transcript], ['ok', 'All done.', '/tmp/x.jsonl']);

    run = await t.r.run(s);
    t.terms.get(run.terminal).status = { state: 'error', msg: 'rate limited' };
    await t.r.watch();
    assert.deepEqual([t.runs(s.id)[1].result, t.runs(s.id)[1].summary], ['fail', 'rate limited']);

    run = await t.r.run(s);
    assert.equal(await t.r.failRun(run.terminal, 'Gmail token expired'), run.id);
    assert.deepEqual([t.runs(s.id)[2].result, t.runs(s.id)[2].summary], ['fail', 'Gmail token expired']);
    await assert.rejects(t.r.failRun(run.terminal, 'again'), (e) => e.status === 404);

    run = await t.r.run(s);
    t.terms.delete(run.terminal);
    await t.r.watch();
    assert.equal(t.runs(s.id)[3].result, 'fail');
  } finally { t.done(); }
});

test('adopt: after a restart an open run with a live terminal is watched again, one without is ended', async () => {
  const t = rig();
  try {
    t.write('A', 'a.sh', '# every: 09:00\n');
    t.write('A', 'b.sh', '# every: 09:00\n');
    const [a, b] = t.r.scan();
    const ra = await t.r.run(a);
    const rb = await t.r.run(b);
    t.terms.delete(rb.terminal);
    // A new runner on the same store: the restart.
    const again = runner.create({ store: t.st, runDir: path.join(path.dirname(t.folders.A), 'runs'), now: () => t.now, later: () => {}, spaces: () => t.spaces, term: (x) => t.terms.get(x) || null, open: async () => ({}), close: async () => {}, kill: async () => {}, read: async () => '── exit 0 ──', transcript: async () => ({}) });
    again.adopt();
    assert.equal(t.runs(b.id)[0].result, 'fail');
    assert.equal(again.runOf(ra.terminal).id, ra.id);
    t.exit(ra, 0);
    await again.watch();
    assert.equal(t.runs(a.id)[0].result, 'ok');
  } finally { t.done(); }
});

test('pause and resume write the file; the file stays the source of truth', () => {
  const t = rig();
  try {
    t.write('A', 'x.md', '---\nevery: 09:00\n---\nGo.\n');
    const [s] = t.r.scan();
    assert.equal(t.r.pause(s, true), true);
    assert.match(fs.readFileSync(s.file, 'utf8'), /^---\nevery: 09:00\npaused: true\n---\nGo.\n$/);
    assert.equal(t.r.summaries()[0].next, null);
    assert.equal(t.r.pause(s, false), false);
    assert.ok(t.r.summaries()[0].next);
  } finally { t.done(); }
});

test('shell summary and output stop at the exit line', () => {
  const text = 'a\nb\n\n── exit 1 ──\nuser@host:~$ ';
  assert.equal(runner.shellSummary(text), 'b');
  assert.equal(runner.shellOutput(text), 'a\nb\n\n── exit 1 ──\n');
  assert.equal(runner.shellSummary(''), '');
});
