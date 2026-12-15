// resolve() maps a terminal to its agent's transcript through the terminal's process tree.
// It must work on macOS, where there is no /proc, and never throw: a throw here ends the server.
// This file sets HOME before loading the module, which reads it once: keep it separate from transcript.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'am-home-'));
process.env.HOME = home;
const { resolve } = require('../lib/transcript');

// A shell (the terminal's own pid) with one child (where Claude Code would run), both left sleeping.
function processTree() {
  return new Promise((ok, fail) => {
    const parent = spawn('/bin/sh', ['-c', 'sleep 60 & echo $!; wait'], { stdio: ['ignore', 'pipe', 'ignore'] });
    parent.once('error', fail);
    parent.stdout.once('data', (d) => ok({ parent: parent.pid, child: +String(d).trim(), stop: () => {
      try { process.kill(+String(d).trim()); } catch {}
      parent.kill();
    } }));
  });
}

test('claude: finds the transcript of a process below the terminal, without /proc', async () => {
  const tree = await processTree();
  try {
    fs.mkdirSync(path.join(home, '.claude/sessions'), { recursive: true });
    fs.mkdirSync(path.join(home, '.claude/projects/-work'), { recursive: true });
    fs.writeFileSync(path.join(home, '.claude/sessions', `${tree.child}.json`), JSON.stringify({ sessionId: 'sess-1' }));
    const transcript = path.join(home, '.claude/projects/-work/sess-1.jsonl');
    fs.writeFileSync(transcript, '');

    const got = resolve({ address: 't1', pid: tree.parent, cwd: '/work', status: { app: 'claude-code' } });

    assert.strictEqual(got.path, transcript);
    assert.strictEqual(got.exact, true);
  } finally { tree.stop(); }
});

test('claude: a terminal with no pid, or one that is gone, falls back to the newest transcript for its folder', () => {
  const dir = path.join(home, '.claude/projects/-gone');
  fs.mkdirSync(dir, { recursive: true });
  const transcript = path.join(dir, 'old.jsonl');
  fs.writeFileSync(transcript, '');

  for (const pid of [undefined, 2147483000]) {
    const got = resolve({ address: 't2', pid, cwd: '/gone', status: { app: 'claude-code' } });
    assert.strictEqual(got.path, transcript);
    assert.strictEqual(got.exact, false);
  }
});

test('codex: a new chat stays empty until its own rollout opens in the shared folder', async () => {
  const now = new Date();
  const dir = path.join(fs.realpathSync(home), '.codex/sessions', String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'));
  fs.mkdirSync(dir, { recursive: true });
  const old = path.join(dir, 'rollout-old.jsonl');
  const live = path.join(dir, 'rollout-live.jsonl');
  const meta = (id) => JSON.stringify({ type: 'session_meta', payload: { id, cwd: '/work', source: 'cli' } }) + '\n';
  fs.writeFileSync(old, meta('old') + JSON.stringify({
    type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'previous chat' }] },
  }) + '\n');

  // Simulate Codex opening its rollout only after the first prompt.
  const child = spawn('/bin/sh', ['-c', 'read prompt; exec 3<"$1"; echo ready; exec sleep 60', 'sh', live]);
  const terminal = { pid: child.pid, cwd: '/work', status: { app: 'codex' } };
  try {
    assert.strictEqual(resolve(terminal).path, null);
    fs.writeFileSync(live, meta('live'));
    fs.appendFileSync(old, '\n');
    const ready = require('node:events').once(child.stdout, 'data');
    child.stdin.end('hello\n');
    await ready;
    const got = resolve(terminal);
    assert.strictEqual(got.path, live);
    assert.strictEqual(got.exact, true);
  } finally { child.kill(); }
});
