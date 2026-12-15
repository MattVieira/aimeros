// The Changes pane's data: git status and diff of a space's folder (docs/internals.md, "The Changes pane").
// Read-only. git runs through execFile with a timeout, never a shell, and without taking the index lock.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const LIMITS = {
  files: 500, // changed files listed in all
  fileLines: 2000, // a file whose diff changes more lines than this shows no diff
  patchLines: 1500, // the lines of one file's patch that are sent
  totalLines: 20000, // the lines of patch sent across all files
  untrackedBytes: 256 * 1024, // an untracked file bigger than this shows no content
};
const TIMEOUT = 10000;
const ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
const BASE = ['-c', 'core.quotepath=off', '-c', 'color.ui=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicprefix=false'];

function git(cwd, args, { maxBuffer = 16 * 1024 * 1024 } = {}) {
  return new Promise((ok, no) => {
    execFile('git', [...BASE, ...args], { cwd, env: ENV, timeout: TIMEOUT, maxBuffer, encoding: 'utf8', windowsHide: true }, (err, stdout) => {
      if (err) { err.stdout = stdout; return no(err); }
      ok(stdout);
    });
  });
}

// `git status --porcelain=v2 --branch -z`: the branch lines and one entry per path.
function parseStatus(out) {
  const branch = { head: null, oid: null, upstream: null, ahead: 0, behind: 0 };
  const entries = [];
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i];
    if (!s) continue;
    if (s.startsWith('# ')) {
      const [, key, ...rest] = s.split(' ');
      const v = rest.join(' ');
      if (key === 'branch.head') branch.head = v;
      else if (key === 'branch.oid') branch.oid = v;
      else if (key === 'branch.upstream') branch.upstream = v;
      else if (key === 'branch.ab') { const m = v.match(/^\+(\d+) -(\d+)$/); if (m) { branch.ahead = +m[1]; branch.behind = +m[2]; } }
      continue;
    }
    const t = s[0];
    if (t === '?') entries.push({ xy: '??', path: s.slice(2) });
    else if (t === '1') { const f = s.split(' '); entries.push({ xy: f[1], path: f.slice(8).join(' ') }); }
    else if (t === '2') { const f = s.split(' '); entries.push({ xy: f[1], path: f.slice(9).join(' '), orig: parts[++i] }); }
    else if (t === 'u') { const f = s.split(' '); entries.push({ xy: f[1], path: f.slice(10).join(' '), conflict: true }); }
  }
  return { branch, entries };
}

// `git diff --numstat -z`: added and removed per path; binary files show '-'.
function parseNumstat(out) {
  const map = new Map();
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i];
    if (!s) continue;
    const m = s.match(/^(-|\d+)\t(-|\d+)\t(.*)$/s);
    if (!m) continue;
    let p = m[3];
    if (!p) { i++; p = parts[++i]; } // a rename: "\0old\0new"
    map.set(p, m[1] === '-' ? { binary: true } : { added: +m[1], removed: +m[2] });
  }
  return map;
}

// One patch per file, split on "diff --git". The path is found from the +++/--- lines, or the header.
function splitPatch(out) {
  const map = new Map();
  const chunks = out.split(/^(?=diff --git )/m).filter((c) => c.startsWith('diff --git '));
  for (const c of chunks) {
    const lines = c.split('\n');
    let p = null;
    for (let l of lines) {
      if (l.startsWith('@@')) break;
      l = l.replace(/\t$/, ''); // git ends a name that has a space with a tab
      if (l.startsWith('+++ b/')) p = l.slice(6);
      else if (l.startsWith('rename to ')) p = l.slice(10);
      else if (l.startsWith('--- a/') && !p) p = l.slice(6);
    }
    if (!p) { const m = lines[0].match(/^diff --git a\/(.*) b\/(.*)$/); if (m) p = m[2]; }
    const at = lines.findIndex((l) => l.startsWith('@@'));
    const body = at < 0 ? [] : lines.slice(at);
    while (body.length && body[body.length - 1] === '') body.pop();
    if (p) map.set(p, body);
  }
  return map;
}

const STATUS = { M: 'modified', A: 'added', D: 'deleted', R: 'renamed', C: 'copied', T: 'type changed', U: 'conflict', '?': 'untracked' };

async function snapshot(folder) {
  let root;
  try { root = (await git(folder, ['rev-parse', '--show-toplevel'])).trim(); }
  catch (e) {
    if (e.code === 'ENOENT' && e.syscall && e.syscall.startsWith('spawn')) return { repo: false, folder, reason: 'git is not installed' };
    return { repo: false, folder, reason: fs.existsSync(folder) ? 'not a git repository' : 'the folder does not exist' };
  }
  const st = parseStatus(await git(root, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']));
  // The signature: status (which carries HEAD and the index's hashes) plus each changed file's size and time,
  // so a file edited again without a status change still counts as a change.
  const h = crypto.createHash('sha1');
  h.update(JSON.stringify(st));
  for (const e of st.entries.slice(0, LIMITS.files)) {
    try { const s = fs.lstatSync(path.join(root, e.path)); h.update(`${e.path}:${s.size}:${s.mtimeMs}\n`); } catch { h.update(`${e.path}:gone\n`); }
  }
  return { repo: true, folder, root, st, sig: h.digest('hex').slice(0, 16) };
}

async function readUntracked(root, rel) {
  const file = path.join(root, rel);
  let s;
  try { s = fs.lstatSync(file); } catch { return { lines: [] }; }
  if (s.isSymbolicLink()) { let to = ''; try { to = fs.readlinkSync(file); } catch {} return { lines: ['@@ -0,0 +1 @@', `+${to}`], added: 1, removed: 0, note: 'symbolic link' }; }
  if (!s.isFile()) return { lines: [] };
  if (s.size > LIMITS.untrackedBytes) return { tooBig: true, size: s.size };
  const buf = await fs.promises.readFile(file);
  if (buf.subarray(0, 8000).includes(0)) return { binary: true, size: s.size };
  const text = buf.toString('utf8');
  if (!text) return { lines: [], added: 0, removed: 0 };
  const rows = text.split('\n');
  if (rows[rows.length - 1] === '') rows.pop();
  if (rows.length > LIMITS.fileLines) return { tooBig: true, added: rows.length, removed: 0 };
  return { lines: [`@@ -0,0 +1,${rows.length} @@`, ...rows.map((l) => '+' + l)], added: rows.length, removed: 0 };
}

async function changes(snap) {
  const { root, st } = snap;
  const all = st.entries;
  const listed = all.slice(0, LIMITS.files);
  const staged = [], unstaged = [], untracked = [];
  for (const e of listed) {
    if (e.xy === '??') { untracked.push({ path: e.path, code: '?' }); continue; }
    const [x, y] = e.conflict ? ['U', 'U'] : e.xy;
    if (x !== '.' && !e.conflict) staged.push({ path: e.path, orig: e.orig, code: x });
    if (y !== '.') unstaged.push({ path: e.path, orig: x === 'R' ? undefined : e.orig, code: e.conflict ? 'U' : y });
  }
  const DIFF = ['--no-color', '--no-ext-diff', '--no-textconv', '-M'];
  const nums = async (cached) => ((cached ? staged : unstaged).length ? parseNumstat(await git(root, ['diff', ...(cached ? ['--cached'] : []), ...DIFF, '--numstat', '-z'])) : new Map());
  const [nStaged, nUnstaged] = await Promise.all([nums(true), nums(false)]);
  let budget = LIMITS.totalLines;
  // Which files get a diff: not binary, not too big, and while the budget lasts.
  function plan(list, nm) {
    for (const f of list) {
      const n = nm.get(f.path) || {};
      Object.assign(f, n);
      if (f.binary) continue;
      const size = (f.added || 0) + (f.removed || 0);
      if (size > LIMITS.fileLines) { f.tooBig = true; continue; }
      if (size > budget) { f.skipped = true; continue; }
      budget -= size;
      f.want = true;
    }
  }
  plan(staged, nStaged);
  plan(unstaged, nUnstaged);
  async function patches(list, cached) {
    const want = list.filter((f) => f.want);
    if (!want.length) return;
    const paths = [];
    for (const f of want) { paths.push(f.path); if (f.orig) paths.push(f.orig); }
    let out = '';
    try { out = await git(root, ['diff', ...(cached ? ['--cached'] : []), ...DIFF, '-U3', '--', ...paths.map((p) => `:(literal)${p}`)], { maxBuffer: 64 * 1024 * 1024 }); }
    catch { for (const f of want) f.skipped = true; return; }
    const map = splitPatch(out);
    for (const f of want) {
      const lines = map.get(f.path) || [];
      if (lines.length > LIMITS.patchLines) { f.lines = lines.slice(0, LIMITS.patchLines); f.truncated = lines.length; }
      else f.lines = lines;
    }
  }
  await Promise.all([patches(staged, true), patches(unstaged, false)]);
  for (const f of untracked) {
    if (budget <= 0) { f.skipped = true; continue; }
    const r = await readUntracked(root, f.path);
    Object.assign(f, r);
    if (f.lines) {
      if (f.lines.length > LIMITS.patchLines) { f.truncated = f.lines.length; f.lines = f.lines.slice(0, LIMITS.patchLines); }
      budget -= f.lines.length;
    }
  }
  for (const f of [...staged, ...unstaged, ...untracked]) { delete f.want; f.status = STATUS[f.code] || f.code; }
  const b = st.branch;
  return {
    repo: true, folder: snap.folder, root, sig: snap.sig,
    branch: b.head === '(detached)' ? null : b.head, detached: b.head === '(detached)', oid: b.oid && b.oid !== '(initial)' ? b.oid.slice(0, 7) : null,
    upstream: b.upstream, ahead: b.ahead, behind: b.behind,
    staged, unstaged, untracked, total: all.length, shown: listed.length, limits: LIMITS,
  };
}

module.exports = (ctx) => {
  // One answer at a time per folder: several panes polling the same repo share it.
  const busy = new Map();
  ctx.route('GET', '/api/git', async ({ url }) => {
    const q = url.searchParams;
    const space = ctx.spaceFor({ space: q.get('space'), terminal: q.get('terminal') });
    const folder = space.folder;
    if (!folder) return { repo: false, folder: '', reason: 'this space has no folder' };
    const since = q.get('since');
    const key = `${folder}\0${since || ''}`;
    if (busy.has(key)) return busy.get(key);
    const job = (async () => {
      const snap = await snapshot(folder);
      if (!snap.repo) return snap;
      if (since && since === snap.sig) return { repo: true, same: true, sig: snap.sig };
      return changes(snap);
    })();
    busy.set(key, job);
    try { return await job; } finally { busy.delete(key); }
  });
};

module.exports.parseStatus = parseStatus;
module.exports.parseNumstat = parseNumstat;
module.exports.splitPatch = splitPatch;
module.exports.snapshot = snapshot;
module.exports.changes = changes;
module.exports.LIMITS = LIMITS;
