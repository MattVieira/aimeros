// Schedules: the runner in the server, and its routes (docs/spec/contracts.md, "Schedules").
const fs = require('fs');
const path = require('path');
const { DIR, parseEvery } = require('../schedule');
const { resolve, Transcript } = require('../transcript');
const runnerOf = require('../runner');

const fail = (status, message, extra) => Object.assign(new Error(message), { status }, extra);
const TICK = +process.env.AIMEROS_SCHED_TICK || 30000;
const GRACE = process.env.AIMEROS_SCHED_GRACE != null ? +process.env.AIMEROS_SCHED_GRACE : 10000;

// The last thing the agent said, as one line.
function lastWords(items) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.role === 'assistant' && it.text && it.text.trim()) return it.text.trim().split('\n').find((l) => l.trim()).trim().slice(0, 200);
  }
  return '';
}

module.exports = (ctx) => {
  const { hc, herdr, store } = ctx;
  const runner = runnerOf.create({
    store,
    runDir: path.join(ctx.STATE, 'runs'),
    grace: GRACE,
    spaces: () => herdr.doc.spaces || [],
    term: (address) => ctx.terminals().find((t) => t.address === address && t.state !== 'finished') || null,
    open: (space, argv, opts) => ctx.tabs.open(space, argv, opts),
    close: (space, tab) => ctx.tabs.close(space, tab, { keepSpace: true }),
    kill: (terminal) => hc.call('terminal.kill', { terminal }).catch(() => {}),
    read: async (terminal) => (await hc.call('terminal.read', { terminal, lines: 5000 })).text,
    transcript: async (terminal) => {
      const t = ctx.terminals().find((x) => x.address === terminal);
      const map = t ? resolve(t) : {};
      if (!map.path) return {};
      const tr = new Transcript(map.path, map.kind);
      tr.poll();
      return { transcript: map.path, summary: lastWords(tr.items) };
    },
  });
  ctx.runner = runner;
  ctx.model.extra.schedules = () => runner.state();
  runner.on('notify', (run) => ctx.broadcast({ type: 'act', act: { kind: 'run.end', space: run.space, by: 'schedule', run: run.id, schedule: run.schedule, name: run.name, result: run.result, summary: run.summary || '' } }));

  // Started once herdr's doc and the terminals are in, so runs from before a restart are found again.
  Promise.all([herdr.ready, ctx.refresh()]).then(() => {
    runner.adopt();
    const tick = () => runner.tick().catch((e) => console.error('schedules', e.message));
    tick();
    setInterval(tick, TICK).unref();
    setInterval(() => runner.watch().catch((e) => console.error('runs', e.message)), 1000).unref();
    let soon;
    herdr.on('change', () => { clearTimeout(soon); soon = setTimeout(() => runner.scan(), 200); });
  }, () => {});

  // `schedule` in a body or query: the file's path, or its name. A name in several folders is narrowed to the
  // space named (or the caller's); still more than one is a 409.
  function scheduleFor({ schedule, space, terminal } = {}) {
    if (!schedule || typeof schedule !== 'string') throw fail(400, 'need schedule');
    const all = runner.scan();
    const byId = all.find((s) => s.id === schedule);
    if (byId) return byId;
    let hits = all.filter((s) => s.name === schedule);
    if (hits.length > 1 && (space || terminal)) {
      let sp = null;
      try { sp = ctx.spaceFor({ space, terminal }); } catch {}
      if (sp) hits = hits.filter((s) => s.space === sp.id || s.folder === sp.folder);
    }
    if (!hits.length) throw fail(404, `no schedule "${schedule}"`);
    if (hits.length > 1) throw fail(409, `${hits.length} schedules are named "${schedule}": pass --space`, { ids: hits.map((s) => s.id) });
    return hits[0];
  }
  const q = (url) => Object.fromEntries(['schedule', 'space', 'terminal', 'run'].map((k) => [k, url.searchParams.get(k) || undefined]));

  ctx.route('GET', '/api/schedules', async () => { runner.scan(); return runner.state(); });

  ctx.route('POST', '/api/schedule/run', async ({ body }) => {
    const s = scheduleFor(body);
    const run = await runner.run(s, 'manual');
    ctx.act('schedule.run', s.space, { by: body.terminal || 'user', schedule: s.id, run: run.id, terminal: run.terminal, tab: run.tab });
    return { run: run.id, terminal: run.terminal, tab: run.tab, space: run.space };
  });

  for (const [verb, paused] of [['pause', true], ['resume', false]]) {
    ctx.route('POST', `/api/schedule/${verb}`, async ({ body }) => {
      const s = scheduleFor(body);
      return { schedule: s.id, paused: runner.pause(s, paused) };
    });
  }

  ctx.route('GET', '/api/schedule/runs', async ({ url }) => {
    const s = scheduleFor(q(url));
    return { schedule: s.id, name: s.name, runs: runner.runs(s.id) };
  });

  // One run's output: a shell run's captured screen, or a Claude run's transcript as chat items.
  ctx.route('GET', '/api/schedule/output', async ({ url }) => {
    const run = runner.findRun(q(url).run || '');
    if (!run) throw fail(404, 'no such run');
    const out = runner.output(run);
    if (out.kind === 'chat') {
      let items = [];
      if (out.path) { try { const tr = new Transcript(out.path, 'claude-code'); tr.poll(); items = tr.items.filter((i) => ['user', 'assistant', 'tool', 'event'].includes(i.role)).slice(-400); } catch {} }
      return { run, kind: 'chat', items };
    }
    return { run, kind: 'text', text: out.text };
  });

  // A new schedule file in the space's folder, from the pane's form. Never overwrites.
  ctx.route('POST', '/api/schedule/new', async ({ body }) => {
    const sp = ctx.spaceFor(body);
    if (!sp.folder) throw fail(400, 'this space has no folder');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!/^[\w][\w.-]{0,59}$/.test(name)) throw fail(400, 'name: letters, digits, dot, dash or underscore, at most 60');
    const ext = { sh: '.sh', md: '.md', shell: '.sh', claude: '.md' }[body.kind];
    if (!ext) throw fail(400, 'kind is sh or md');
    const every = typeof body.every === 'string' ? body.every.replace(/\s+/g, ' ').trim() : '';
    try { parseEvery(every); } catch (e) { throw fail(400, e.message); }
    const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : '';
    if (!text) throw fail(400, ext === '.md' ? 'need the prompt' : 'need the command');
    const file = path.join(sp.folder, DIR, name + ext);
    const description = typeof body.description === 'string' ? body.description.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    const content = ext === '.md'
      ? `---\n${description ? `description: "${description.replace(/"/g, "'")}"\n` : ''}every: "${every.replace(/"/g, '')}"\n---\n${text}\n`
      : `#!/bin/bash\n${description ? `# description: ${description}\n` : ''}# every: ${every}\n${text}\n`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { fs.writeFileSync(file, content, { flag: 'wx' }); } catch (e) {
      if (e.code === 'EEXIST') throw fail(409, `${name}${ext} already exists`);
      throw e;
    }
    runner.scan();
    ctx.act('schedule.new', sp.id, { by: body.terminal || 'user', schedule: file });
    return { schedule: file, file };
  });

  ctx.route('POST', '/api/schedule/ack', async ({ body }) => {
    runner.ack(Array.isArray(body.ids) ? body.ids : null);
    return { ok: true };
  });

  ctx.route('POST', '/api/run/fail', async ({ body }) => {
    if (!body.terminal || typeof body.terminal !== 'string') throw fail(400, 'need terminal: run it inside the run\'s terminal');
    return { run: await runner.failRun(body.terminal, body.reason) };
  });
};
