// Schedules end to end on a scratch core: routes, the runner's tabs, history, the CLI.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

process.env.AIMEROS_SCHED_GRACE = '300'; // a successful run's tab closes 0.3 s after it ends
const { boot } = require('./helpers/core');
const { DIR } = require('../lib/schedule');

const BIN = path.join(__dirname, '..', 'bin', 'aimeros');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t, A;
test.before(async () => {
  t = await boot({ spaces: [{ name: '📦 Export', tabs: 1 }, { name: '⌨️ Review', tabs: 1 }] });
  [A] = t.spaces;
  const dir = path.join(t.folder, DIR);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ok.sh'), '#!/bin/bash\n# every: weekdays 09:00\necho hello from ok\n');
  fs.writeFileSync(path.join(dir, 'boom.sh'), '# every: every 6h\necho about to fail\nexit 4\n');
  fs.writeFileSync(path.join(dir, 'wait.sh'), '# every: 03:00\nsleep 30\n');
});
test.after(async () => { if (t) await t.stop(); });

async function until(fn, what, ms = 8000) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await sleep(60);
  }
}
const list = async () => (await t.get('/api/schedules')).list;
const sched = async (name) => (await list()).find((s) => s.name === name);
const runs = async (name) => (await t.get(`/api/schedule/runs?schedule=${name}`)).runs;
const tabs = async (id) => (await t.hc.call('doc.get', { name: 'herdr-app' })).value.spaces.find((s) => s.id === id)?.tabs || [];
function cli(args, env = {}) {
  return new Promise((ok) => execFile(process.execPath, [BIN, ...args], { env: { ...t.env, ...env } }, (e, out, err) => ok({ code: e ? e.code : 0, out: out.trim(), err: err.trim() })));
}

test('GET /api/schedules lists the files of the space that has the folder, and the state carries them', async () => {
  const all = await list();
  assert.deepEqual(all.map((s) => s.name).sort(), ['boom', 'ok', 'wait']);
  const ok = all.find((s) => s.name === 'ok');
  assert.equal(ok.space, A.id, 'two spaces share the folder: the first one owns it');
  assert.equal(ok.when, 'Weekdays 09:00');
  assert.equal(ok.kind, 'shell');
  assert.equal(ok.rel, path.join(DIR, 'ok.sh'));
  assert.ok(ok.next > Date.now());
  const state = await t.get('/api/state');
  assert.equal(state.schedules.list.length, 3);
  assert.equal(state.schedules.failures, 0);
});

test('run now: a shell schedule runs as a named tab, succeeds, its tab closes, and the history keeps its output', async () => {
  const before = (await tabs(A.id)).length;
  const r = await t.api('/api/schedule/run', { schedule: 'ok' });
  assert.equal(r.space, A.id);
  const tab = (await tabs(A.id)).find((x) => x.id === r.tab);
  assert.equal(tab.name, 'ok');
  assert.equal((await t.hc.call('terminal.get', { terminal: r.terminal })).labels['aimeros.run'], r.run);
  const run = await until(async () => (await runs('ok')).find((x) => x.id === r.run && x.ended), 'the run ends');
  assert.deepEqual([run.result, run.exit, run.summary, run.trigger], ['ok', 0, 'hello from ok', 'manual']);
  await until(async () => (await tabs(A.id)).length === before, 'the tab closes after the grace');
  const out = await t.get(`/api/schedule/output?run=${r.run}`);
  assert.equal(out.kind, 'text');
  assert.match(out.text, /hello from ok/);
  assert.match(out.text, /── exit 0 ──\n$/);
  assert.equal((await sched('ok')).last.result, 'ok');
});

test('a failing run keeps its tab, and counts as a failure until acknowledged', async () => {
  const r = await t.api('/api/schedule/run', { schedule: 'boom' });
  const run = await until(async () => (await runs('boom')).find((x) => x.id === r.run && x.ended), 'the run ends');
  assert.deepEqual([run.result, run.exit, run.summary], ['fail', 4, 'about to fail']);
  await sleep(800);
  assert.ok((await tabs(A.id)).some((x) => x.id === r.tab), 'the tab stays');
  assert.equal((await t.get('/api/schedules')).failures, 1);
  await t.api('/api/schedule/ack', {});
  assert.equal((await t.get('/api/schedules')).failures, 0);
  await t.api('/api/tab/close', { space: A.id, tab: r.tab });
});

test('a schedule still running is not started twice; `aimeros run fail` from its terminal ends it as failed', async () => {
  const r = await t.api('/api/schedule/run', { schedule: 'wait' });
  await assert.rejects(t.api('/api/schedule/run', { schedule: 'wait' }), (e) => e.status === 409 && /still running/.test(e.message));
  assert.equal((await sched('wait')).running, r.run);
  const out = await cli(['run', 'fail', 'the', 'disk', 'is', 'full'], { HC_TERMINAL_ID: r.terminal });
  assert.deepEqual([out.code, out.out], [0, `marked ${r.run} failed`]);
  const run = (await runs('wait')).find((x) => x.id === r.run);
  assert.deepEqual([run.result, run.summary], ['fail', 'the disk is full']);
  assert.equal((await cli(['run', 'fail', 'x'], { HC_TERMINAL_ID: A.tabs[0].terminal })).code, 1, 'not a run');
  assert.equal((await cli(['run', 'fail', 'x'], { HC_TERMINAL_ID: '' })).code, 2, 'no terminal');
  await t.api('/api/tab/close', { space: A.id, tab: r.tab });
});

test('CLI: schedule ls, pause, resume, runs, run; pause writes the file', async () => {
  const file = path.join(t.folder, DIR, 'ok.sh');
  let r = await cli(['schedule', 'pause', 'ok']);
  assert.deepEqual([r.code, r.out], [0, `paused ${file}`]);
  assert.match(fs.readFileSync(file, 'utf8'), /^#!\/bin\/bash\n# every: weekdays 09:00\n# paused: true\necho hello/);
  r = await cli(['schedule', 'ls']);
  assert.equal(r.code, 0);
  assert.match(r.out.split('\n').find((l) => l.startsWith('ok ')), /^ok  📦 Export  Weekdays 09:00  paused  ok  — echo hello from ok$/);
  assert.equal((await sched('ok')).next, null);
  r = await cli(['schedule', 'resume', 'ok']);
  assert.deepEqual([r.code, r.out], [0, `resumed ${file}`]);
  assert.match(fs.readFileSync(file, 'utf8'), /# paused: false\n/);
  r = await cli(['schedule', 'runs', 'ok']);
  assert.match(r.out, /^r\w+  \d{4}-\d\d-\d\d \d\d:\d\d  ok  \d+s  exit 0  hello from ok$/);
  r = await cli(['schedule', 'runs', 'ok', '--json']);
  assert.equal(JSON.parse(r.out).runs[0].result, 'ok');
  r = await cli(['schedule', 'run', 'nope']);
  assert.deepEqual([r.code, r.err], [1, 'aimeros: no schedule "nope"']);
  r = await cli(['schedule', 'run', 'ok', '--space', '📦 Export']);
  assert.match(r.out, /^started r\w+ in t\w+$/);
  await until(async () => (await sched('ok')).running === null, 'the CLI-started run ends');
});

test('closing the last tab of a space with schedules leaves them as orphans; a new space on the folder takes them back', async () => {
  const other = path.join(path.dirname(t.folder), 'other');
  fs.mkdirSync(path.join(other, DIR), { recursive: true });
  fs.writeFileSync(path.join(other, DIR, 'lonely.md'), '---\nevery: mondays 08:00\n---\nSay hi.\n');
  const sp = await t.api('/api/space/new', { name: '🌙 Other', folder: other });
  assert.equal((await sched('lonely')).space, sp.id);
  const closed = await t.api('/api/tab/close', { space: sp.id, tab: sp.tab });
  assert.equal(closed.space_closed, true);
  const orphan = await sched('lonely');
  assert.deepEqual([orphan.orphan, orphan.space, orphan.next], [true, null, null]);
  await assert.rejects(t.api('/api/schedule/run', { schedule: 'lonely' }), (e) => e.status === 409 && /no space/.test(e.message));
  const again = await t.api('/api/space/new', { name: '🌙 Again', folder: other });
  const back = await sched('lonely');
  assert.deepEqual([back.orphan, back.space], [false, again.id]);
});

test('writes refuse a foreign Origin; bad requests are 400 and 404', async () => {
  const r = await fetch(t.url + '/api/schedule/run', { method: 'POST', headers: { origin: 'http://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ schedule: 'ok' }) });
  assert.equal(r.status, 403);
  await assert.rejects(t.api('/api/schedule/pause', {}), (e) => e.status === 400);
  await assert.rejects(t.get('/api/schedule/output?run=nope'), (e) => e.status === 404);
  await assert.rejects(t.api('/api/run/fail', {}), (e) => e.status === 400);
});

test('POST /api/schedule/new writes the file in the space\'s folder, never over one, and the list has it with its description', async () => {
  const r = await t.api('/api/schedule/new', { space: A.id, name: 'digest', kind: 'md', description: 'Weekly digest of "issues"', every: 'fridays 16:00', body: 'Summarise the week.\r\nKeep it short.' });
  assert.equal(r.file, path.join(t.folder, DIR, 'digest.md'));
  assert.equal(fs.readFileSync(r.file, 'utf8'), "---\ndescription: \"Weekly digest of 'issues'\"\nevery: \"fridays 16:00\"\n---\nSummarise the week.\nKeep it short.\n");
  const d = await sched('digest');
  assert.deepEqual([d.kind, d.space, d.description, d.when, d.preview], ['claude', A.id, "Weekly digest of 'issues'", 'Fridays 16:00', 'Summarise the week.\nKeep it short.']);
  const sh = await t.api('/api/schedule/new', { space: A.id, name: 'tidy', kind: 'sh', every: 'every 6h', body: 'rm -f tmp/*.log' });
  assert.equal(fs.readFileSync(sh.file, 'utf8'), '#!/bin/bash\n# every: every 6h\nrm -f tmp/*.log\n');
  assert.equal((await sched('tidy')).description, 'rm -f tmp/*.log', 'no description: the first command');
  await assert.rejects(t.api('/api/schedule/new', { space: A.id, name: 'tidy', kind: 'sh', every: '09:00', body: 'x' }), (e) => e.status === 409);
  for (const bad of [{ name: '../x' }, { name: '' }, { kind: 'py' }, { every: 'sometimes' }, { body: '  ' }]) {
    await assert.rejects(t.api('/api/schedule/new', { space: A.id, name: 'ok2', kind: 'sh', every: '09:00', body: 'x', ...bad }), (e) => e.status === 400, JSON.stringify(bad));
  }
  assert.equal(fs.existsSync(path.join(t.folder, DIR, 'ok2.sh')), false);
  const f = await fetch(t.url + '/api/schedule/new', { method: 'POST', headers: { origin: 'http://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ space: A.id, name: 'evil', kind: 'sh', every: '09:00', body: 'x' }) });
  assert.equal(f.status, 403);
  assert.equal(fs.existsSync(path.join(t.folder, DIR, 'evil.sh')), false);
});

test('the schedules pane: a built-in pane kind with no file, one per space, opened by the API and the CLI', async () => {
  const r = await t.api('/api/pane/open', { space: A.id, target: 'schedules' });
  assert.equal(r.existed, false);
  const pane = (await t.get(`/api/pane/list?space=${A.id}`)).panes.find((p) => p.id === r.id);
  assert.deepEqual([pane.kind, pane.title, pane.path, pane.url], ['schedules', 'Schedules', null, null]);
  const again = await cli(['pane', 'open', 'schedules', '--space', A.id]);
  assert.deepEqual([again.code, again.out], [0, r.id], 'the same pane again');
  assert.match((await cli(['pane', 'list', '--space', A.id])).out, new RegExp(`${r.id}  schedules  Schedules  \\(built in\\)`));
  const raw = await fetch(`${t.url}/pane/${r.id}/raw`);
  assert.equal(raw.status, 404, 'nothing to serve');
  await t.api('/api/pane/close', { space: A.id, pane: r.id });
});
