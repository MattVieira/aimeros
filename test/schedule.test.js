const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../lib/schedule');

// Local times, so the tests read like the schedules do. 2026-12-14 is a Monday.
const at = (s) => new Date(s).getTime();
const next = (every, from) => new Date(S.nextAfter(S.parseEvery(every), at(from)));
const hm = (d) => `${['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

test('durations', () => {
  assert.equal(S.duration('30m'), 30 * 60e3);
  assert.equal(S.duration('2h'), 2 * 3600e3);
  assert.equal(S.duration('1h 30m'), 90 * 60e3);
  assert.equal(S.duration('45s'), 45e3);
  assert.equal(S.duration('10'), 10 * 60e3, 'a bare number is minutes');
  assert.equal(S.duration('2 hours'), 2 * 3600e3);
  for (const bad of ['', 'soon', '5x', '30m later']) assert.equal(S.duration(bad), null, bad);
});

test('every: a time is daily', () => {
  assert.equal(hm(next('09:00', '2026-12-14T08:00')), 'mon 09:00');
  assert.equal(hm(next('09:00', '2026-12-14T09:00')), 'tue 09:00', 'strictly after');
  assert.equal(hm(next('"9:05"', '2026-12-14T10:00')), 'tue 09:05');
});

test('every: weekdays with two times, weekends, named days', () => {
  assert.equal(hm(next('weekdays 09:00, 13:00', '2026-12-14T10:00')), 'mon 13:00');
  assert.equal(hm(next('weekdays 09:00, 13:00', '2026-12-18T14:00')), 'mon 09:00', 'Friday afternoon → Monday');
  assert.equal(hm(next('weekends 10:00', '2026-12-14T10:00')), 'sat 10:00');
  assert.equal(hm(next('mondays 08:00', '2026-12-14T08:30')), 'mon 08:00');
  assert.equal(next('mondays 08:00', '2026-12-14T08:30').getDate(), 21);
  assert.equal(hm(next('every monday and thursday at 8:00', '2026-12-14T09:00')), 'thu 08:00');
  assert.equal(hm(next('every day 07:30', '2026-12-14T09:00')), 'tue 07:30');
});

test('every: intervals count from the anchor', () => {
  assert.deepEqual(S.parseEvery('every 2h'), { interval: 2 * 3600e3 });
  assert.deepEqual(S.parseEvery('every 90m'), { interval: 90 * 60e3 });
  assert.equal(S.nextAfter(S.parseEvery('every 2h'), 1000), 1000 + 2 * 3600e3);
  assert.throws(() => S.parseEvery('every 10s'), /a minute or more/);
});

test('every: raw cron', () => {
  assert.equal(hm(next('*/15 * * * *', '2026-12-14T10:01')), 'mon 10:15');
  assert.equal(hm(next('0 9 * * 1-5', '2026-12-19T10:00')), 'mon 09:00');
  assert.equal(hm(next('30 6 * * sun', '2026-12-14T10:00')), 'sun 06:30');
  assert.equal(next('0 0 1 * *', '2026-12-14T10:00').getMonth(), 0, 'the first of next month');
  assert.equal(hm(next('0 12 * * 7', '2026-12-14T10:00')), 'sun 12:00', '7 is Sunday');
});

test('every: what it cannot read is an error with the line in it', () => {
  for (const bad of ['', 'sometimes', '25:00', 'weekdays', '09:00 mondays', '* * * *', '61 * * * *']) {
    assert.throws(() => S.parseEvery(bad), (e) => e.status === 400, bad);
  }
});

test('due: the first slot after the anchor has come; a missed stretch is one run', () => {
  const spec = S.parseEvery('09:00');
  assert.equal(S.due(spec, at('2026-12-14T08:00'), at('2026-12-14T08:59')), false);
  assert.equal(S.due(spec, at('2026-12-14T08:00'), at('2026-12-14T09:00')), true);
  // Off for three days: due once now; once it runs (anchor = now) the next is tomorrow.
  assert.equal(S.due(spec, at('2026-12-10T09:00'), at('2026-12-14T12:00')), true);
  assert.equal(S.due(spec, at('2026-12-14T12:00'), at('2026-12-14T23:59')), false);
});

test('parse: .md frontmatter, .sh header comments, defaults', () => {
  const md = S.parse('---\nevery: "weekdays 09:00"\ntimeout: 10m\nnotify: always\n---\nTriage the inbox.\n', '.md');
  assert.equal(md.every, 'weekdays 09:00');
  assert.equal(md.when, 'Weekdays 09:00');
  assert.equal(md.timeout, 10 * 60e3);
  assert.equal(md.notify, 'always');
  assert.equal(md.paused, false);
  assert.equal(md.body, 'Triage the inbox.');
  assert.equal(md.error, null);

  const sh = S.parse('#!/bin/bash\n# every: every 2h\n# paused: true\n# a plain comment\necho hi\n# timeout: 1m\n', '.sh');
  assert.deepEqual(sh.spec, { interval: 2 * 3600e3 });
  assert.equal(sh.paused, true);
  assert.equal(sh.timeout, 30 * 60e3, 'a key after the first command is not header');
  assert.equal(sh.notify, 'on-fail');
});

test('parse: a bad file is an error on the schedule, never a throw', () => {
  assert.match(S.parse('echo hi\n', '.sh').error, /no every/);
  assert.match(S.parse('---\nevery: 09:00\n---\n', '.md').error, /prompt is empty/);
  assert.match(S.parse('# every: whenever\n', '.sh').error, /cannot read/);
  assert.match(S.parse('# every: 09:00\n# notify: loud\n', '.sh').error, /notify/);
});

test('setPaused writes the header line and keeps the rest', () => {
  const md = '---\nevery: 09:00\n---\nDo it.\n';
  const p = S.setPaused(md, '.md', true);
  assert.equal(p, '---\nevery: 09:00\npaused: true\n---\nDo it.\n');
  assert.equal(S.setPaused(p, '.md', false), '---\nevery: 09:00\npaused: false\n---\nDo it.\n');
  assert.equal(S.parse(S.setPaused('Just a prompt.\n', '.md', true), '.md').paused, true);

  const sh = '#!/bin/bash\n# every: 09:00\necho hi\n';
  const q = S.setPaused(sh, '.sh', true);
  assert.equal(q, '#!/bin/bash\n# every: 09:00\n# paused: true\necho hi\n');
  assert.equal(S.setPaused(q, '.sh', false), '#!/bin/bash\n# every: 09:00\n# paused: false\necho hi\n');
  assert.equal(S.setPaused('echo hi\n', '.sh', true), '# paused: true\necho hi\n');
});

test('scan: finds .sh and .md under .aimeros/schedules, skips the rest, re-reads a changed file', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'am-sched-'));
  try {
    assert.deepEqual(S.scan(folder), [], 'no folder is no schedules');
    const dir = path.join(folder, S.DIR);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'backup.sh'), '# every: 03:00\nrsync\n');
    fs.writeFileSync(path.join(dir, 'triage.md'), '---\nevery: 09:00\n---\nTriage.\n');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a schedule');
    fs.writeFileSync(path.join(dir, '.hidden.sh'), '# every: 03:00\n');
    const cache = new Map();
    const found = S.scan(folder, cache);
    assert.deepEqual(found.map((s) => [s.name, s.kind, s.rel]), [['backup', 'shell', '.aimeros/schedules/backup.sh'], ['triage', 'claude', '.aimeros/schedules/triage.md']]);
    assert.equal(found[0].id, path.join(dir, 'backup.sh'));
    fs.writeFileSync(path.join(dir, 'backup.sh'), '# every: 04:00\n# paused: yes\nrsync -a\n');
    const again = S.scan(folder, cache);
    assert.equal(again[0].every, '04:00');
    assert.equal(again[0].paused, true);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('description: written, else the first comment (.sh) or the prompt\'s first line (.md)', () => {
  assert.equal(S.parse('# description: Nightly backup of the photos\n# every: 03:00\nrsync\n', '.sh').description, 'Nightly backup of the photos');
  assert.equal(S.parse('#!/bin/bash\n# Back up the photos to the NAS\n# every: 03:00\nrsync\n', '.sh').description, 'Back up the photos to the NAS');
  assert.equal(S.parse('# every: 03:00\nrsync -a src dst\n', '.sh').description, 'rsync -a src dst', 'no comment: the first command');
  assert.equal(S.parse('---\ndescription: "Triage the inbox"\nevery: 09:00\n---\nLong prompt.\n', '.md').description, 'Triage the inbox');
  assert.equal(S.parse('---\nevery: 09:00\n---\n# Weekly digest\n\nWrite it.\n', '.md').description, 'Weekly digest');
});

test('a .sh body is the script without the shebang and the settings; other comments stay', () => {
  const sh = S.parse('#!/bin/bash\n# every: 03:00\n# Back up the photos\n# usage: run nightly\n# timeout: 5m\nrsync a b\n# done\n', '.sh');
  assert.equal(sh.body, '# Back up the photos\n# usage: run nightly\nrsync a b\n# done');
  assert.equal(sh.timeout, 5 * 60e3);
});
