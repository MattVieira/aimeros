// Terminal → harness transcript mapping, and transcript → chat items.
const fs = require('fs');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const CLAUDE_PROJECTS = path.join(HOME, '.claude/projects');
const CLAUDE_SESSIONS = path.join(HOME, '.claude/sessions');
const CODEX_SESSIONS = path.join(HOME, '.codex/sessions');

function agentKind(t) {
  const app = t.status && t.status.app;
  if (app === 'claude-code' || app === 'claude') return 'claude-code';
  if (app === 'codex') return 'codex';
  const fg = t.foreground || {};
  const words = [fg.name, ...(fg.argv || [])].join(' ');
  if (/(^|[\s/])claude(\s|$)/.test(words)) return 'claude-code';
  if (/(^|[\s/])codex(\s|$)/.test(words)) return 'codex';
  return app || (fg.name || 'shell');
}

function descendants(root) {
  const kids = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      const ppid = +stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1];
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(+d);
    } catch {}
  }
  const out = [];
  const q = [root];
  while (q.length) {
    const p = q.shift();
    out.push(p);
    q.push(...(kids.get(p) || []));
  }
  return out;
}

function openFiles(pid) {
  try {
    return fs.readdirSync(`/proc/${pid}/fd`).map((fd) => {
      try { return fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { return ''; }
    });
  } catch { return []; }
}

function newest(files) {
  let best = null;
  for (const f of files) {
    try {
      const m = fs.statSync(f).mtimeMs;
      if (!best || m > best.m) best = { f, m };
    } catch {}
  }
  return best && best.f;
}

function findClaudeSessionFile(sessionId) {
  try {
    for (const d of fs.readdirSync(CLAUDE_PROJECTS)) {
      const f = path.join(CLAUDE_PROJECTS, d, sessionId + '.jsonl');
      if (fs.existsSync(f)) return f;
    }
  } catch {}
  return null;
}

// Returns {kind, path, how, exact} or {kind, path:null, how}.
function resolve(t) {
  const kind = agentKind(t);
  const cwd = (t.foreground && t.foreground.cwd) || t.cwd;
  const pids = t.pid ? descendants(t.pid) : [];
  if (kind === 'claude-code') {
    // Claude Code keeps ~/.claude/sessions/<pid>.json with the live sessionId.
    for (const p of pids) {
      try {
        const s = JSON.parse(fs.readFileSync(path.join(CLAUDE_SESSIONS, p + '.json'), 'utf8'));
        if (!s.sessionId) continue;
        const f = findClaudeSessionFile(s.sessionId);
        return { kind, path: f, how: f ? `pid ${p} → ~/.claude/sessions/${p}.json → session ${s.sessionId}` : `session ${s.sessionId}: no transcript yet`, exact: true };
      } catch {}
    }
    for (const p of pids) {
      const f = openFiles(p).find((x) => x.startsWith(CLAUDE_PROJECTS) && x.endsWith('.jsonl'));
      if (f) return { kind, path: f, how: `pid ${p} has it open`, exact: true };
    }
    const dir = path.join(CLAUDE_PROJECTS, cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    let files = [];
    try { files = fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl')).map((x) => path.join(dir, x)); } catch {}
    const f = newest(files);
    return { kind, path: f, how: f ? `guess: newest transcript for cwd ${cwd}` : `no transcript for cwd ${cwd}`, exact: false };
  }
  if (kind === 'codex') {
    for (const p of pids) {
      const f = openFiles(p).find((x) => /\/rollout-[^/]*\.jsonl$/.test(x));
      if (f) return { kind, path: f, how: `pid ${p} has it open`, exact: true };
    }
    // Last resort: newest rollout of the last few days whose session_meta cwd matches.
    const cands = [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(Date.now() - i * 864e5);
      const dir = path.join(CODEX_SESSIONS, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
      try {
        for (const x of fs.readdirSync(dir)) if (x.startsWith('rollout-')) cands.push(path.join(dir, x));
      } catch {}
    }
    const matching = cands.filter((f) => {
      try {
        const fd = fs.openSync(f, 'r');
        const buf = Buffer.alloc(16384);
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        const m = buf.slice(0, n).toString().match(/"cwd":"((?:[^"\\]|\\.)*)"/);
        return m && JSON.parse(`"${m[1]}"`) === cwd;
      } catch { return false; }
    });
    const f = newest(matching);
    return { kind, path: f, how: f ? `guess: newest codex rollout for cwd ${cwd}` : `no rollout for cwd ${cwd}`, exact: false };
  }
  return { kind, path: null, how: 'not an agent terminal' };
}

const clip = (s, n) => (s && s.length > n ? s.slice(0, n) + `… (${s.length - n} more chars)` : s);
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof x === 'string' ? x : x.text || '')).join('\n') : '');

function toolSummary(name, input) {
  if (input == null) return '';
  if (typeof input === 'string') return input.split('\n')[0];
  const v = input.command || input.cmd || input.description || input.file_path || input.path || input.pattern || input.url || input.query || input.prompt;
  return typeof v === 'string' ? v.split('\n')[0] : JSON.stringify(input).slice(0, 200);
}

// Incrementally parses a transcript file into chat items.
class Transcript {
  constructor(file, kind) {
    this.file = file;
    this.kind = kind;
    this.items = [];
    this.byTool = new Map();
    this.offset = 0;
    this.rev = 0;
    this.rest = '';
    const size = fs.statSync(file).size;
    const MAX = 12 * 1024 * 1024; // huge sessions: only the tail
    if (size > MAX) { this.offset = size - MAX; this.skipFirst = true; }
  }
  // Returns items added or changed since last call.
  poll() {
    let size;
    try { size = fs.statSync(this.file).size; } catch { return []; }
    if (size < this.offset) { this.offset = 0; this.rest = ''; this.items = []; this.byTool.clear(); }
    if (size === this.offset) return [];
    const fd = fs.openSync(this.file, 'r');
    const buf = Buffer.alloc(size - this.offset);
    fs.readSync(fd, buf, 0, buf.length, this.offset);
    fs.closeSync(fd);
    this.offset = size;
    let chunk = this.rest + buf.toString('utf8');
    const lines = chunk.split('\n');
    this.rest = lines.pop();
    if (this.skipFirst) { lines.shift(); this.skipFirst = false; }
    const changed = new Map();
    const add = (it) => { this.items.push(it); changed.set(it.id, it); if (it.role === 'tool' && it.callId) this.byTool.set(it.callId, it); };
    const result = (callId, out, isError) => {
      const it = this.byTool.get(callId);
      if (!it) return;
      it.output = clip(out, 4000);
      it.error = !!isError;
      changed.set(it.id, it);
    };
    for (const line of lines) {
      if (!line.trim()) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (this.kind === 'codex') this.codex(o, add, result);
      else this.claude(o, add, result);
    }
    if (this.items.length > 2000) this.items = this.items.slice(-1500);
    for (const it of changed.values()) it.rev = ++this.rev;
    return [...changed.values()];
  }
  claude(o, add, result) {
    if (o.isSidechain || o.isMeta) return;
    const ts = o.timestamp;
    const id = o.uuid;
    if (o.type === 'user') {
      const c = o.message && o.message.content;
      if (typeof c === 'string') {
        if (/^<(local-command|command-|task-notification|system-reminder)/.test(c)) return add({ id, role: 'meta', text: clip(c, 2000), ts });
        return add({ id, role: 'user', text: c, ts });
      }
      (c || []).forEach((b, i) => {
        if (b.type === 'tool_result') result(b.tool_use_id, textOf(b.content), b.is_error);
        else if (b.type === 'text' && !o.isMeta) add({ id: `${id}:${i}`, role: /^Base directory for this skill/.test(b.text) ? 'meta' : 'user', text: b.text, ts });
      });
    } else if (o.type === 'assistant') {
      (o.message.content || []).forEach((b, i) => {
        const bid = `${id}:${i}`;
        if (b.type === 'text' && b.text.trim()) add({ id: bid, role: 'assistant', text: b.text, ts });
        else if (b.type === 'thinking' && b.thinking) add({ id: bid, role: 'thinking', text: b.thinking, ts });
        else if (b.type === 'tool_use') add({ id: bid, role: 'tool', name: b.name, summary: toolSummary(b.name, b.input), input: clip(JSON.stringify(b.input, null, 1), 4000), callId: b.id, ts });
      });
    }
  }
  codex(o, add, result) {
    if (o.type !== 'response_item') return;
    const p = o.payload || {};
    const ts = o.timestamp;
    const id = p.id || p.call_id || `${o.ordinal}`;
    if (p.type === 'message') {
      const text = textOf(p.content);
      if (p.role === 'assistant') add({ id, role: 'assistant', text, ts });
      else if (p.role === 'user') add({ id, role: /^(# AGENTS\.md|<)/.test(text) ? 'meta' : 'user', text, ts });
    } else if (p.type === 'reasoning') {
      const text = (p.summary || []).map((s) => s.text).join('\n');
      if (text) add({ id, role: 'thinking', text, ts });
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
      const input = p.arguments || p.input || p.action;
      let parsed = input;
      try { parsed = typeof input === 'string' ? JSON.parse(input) : input; } catch {}
      add({ id, role: 'tool', name: p.name || p.type, summary: toolSummary(p.name, parsed), input: clip(typeof input === 'string' ? input : JSON.stringify(input, null, 1), 4000), callId: p.call_id, ts });
    } else if (/_call_output$/.test(p.type)) {
      result(p.call_id, typeof p.output === 'string' ? p.output : textOf(p.output));
    }
  }
}

module.exports = { resolve, agentKind, Transcript };
