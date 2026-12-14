// Schedules: files in a space's folder, `.aimeros/schedules/<name>.sh|.md` (docs/spec/contracts.md, "Schedules").
// This file is pure: the file format, the `every` grammar, next-run times and the due rule. lib/runner.js acts on it.
const fs = require('fs');
const path = require('path');

const DIR = path.join('.aimeros', 'schedules');
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const fail = (message) => Object.assign(new Error(message), { status: 400 });

// ---- durations: "30m", "2h", "45s", "1h30m"; a bare number is minutes ----
function duration(s) {
  const v = String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(+v * MIN);
  const re = /(\d+(?:\.\d+)?)(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)/y;
  let ms = 0, m, at = 0;
  while ((m = re.exec(v))) { ms += +m[1] * ({ s: 1e3, m: MIN, h: HOUR, d: DAY }[m[2][0]]); at = re.lastIndex; }
  return ms && at === v.length ? Math.round(ms) : null;
}

// ---- cron fields ----
function field(src, lo, hi, names) {
  const out = new Set();
  for (const part of src.split(',')) {
    const m = part.match(/^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d+))?$/);
    if (!m) return null;
    const val = (x) => { const n = names ? names.indexOf(x.toLowerCase().slice(0, 3)) : -1; return n >= 0 ? n : /^\d+$/.test(x) ? +x : NaN; };
    let a = lo, b = hi;
    if (m[1] !== '*') { const [x, y] = m[1].split('-'); a = val(x); b = y == null ? (m[2] ? hi : a) : val(y); }
    const step = m[2] ? +m[2] : 1;
    if (![a, b, step].every(Number.isInteger) || a < lo || b > hi || a > b || step < 1) return null;
    for (let i = a; i <= b; i += step) out.add(names ? i % 7 : i); // a day of the week: 7 is Sunday too
  }
  return out;
}
function cron(src) {
  const f = src.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const c = { min: field(f[0], 0, 59), hour: field(f[1], 0, 23), dom: field(f[2], 1, 31), mon: field(f[3], 1, 12), dow: field(f[4], 0, 7, DAYS) };
  if (Object.values(c).some((x) => !x)) return null;
  // As in cron: with both day fields restricted, either one matching is enough.
  c.domAny = f[2] === '*'; c.dowAny = f[4] === '*';
  return c;
}

// ---- `every`: "09:00", "weekdays 09:00, 13:00", "mondays 08:00", "every 2h", or 5-field cron ----
const DAYWORDS = {
  daily: [0, 1, 2, 3, 4, 5, 6], everyday: [0, 1, 2, 3, 4, 5, 6], day: [0, 1, 2, 3, 4, 5, 6], days: [0, 1, 2, 3, 4, 5, 6],
  weekday: [1, 2, 3, 4, 5], weekdays: [1, 2, 3, 4, 5], weekend: [0, 6], weekends: [0, 6],
};
function dayWord(w) {
  if (DAYWORDS[w]) return DAYWORDS[w];
  const n = DAYS.indexOf(w.replace(/s$/, '').slice(0, 3));
  return n >= 0 && /^(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.test(w) ? [n] : null;
}
function parseEvery(src) {
  const s = String(src == null ? '' : src).trim().toLowerCase().replace(/^"|"$/g, '');
  if (!s) throw fail('every is empty');
  const iv = s.match(/^every\s+(.+)$/);
  if (iv && !/\d{1,2}:\d{2}/.test(iv[1])) {
    const ms = duration(iv[1]);
    if (!ms || ms < MIN) throw fail(`every: "${src}" is not an interval of a minute or more`);
    return { interval: ms };
  }
  const c = cron(s);
  if (c) return { crons: [c] };
  // Day words, then times. "every day 09:00" and "on mondays at 8:00" read the same as without the filler.
  const words = s.replace(/,/g, ' , ').split(/\s+/).filter((w) => w && !['every', 'on', 'at', 'and', ','].includes(w));
  const days = new Set();
  const times = [];
  for (const w of words) {
    const t = w.match(/^(\d{1,2}):(\d{2})$/);
    if (t) {
      const h = +t[1], m = +t[2];
      if (h > 23 || m > 59) throw fail(`every: ${w} is not a time`);
      times.push([h, m]);
      continue;
    }
    const d = dayWord(w);
    if (!d || times.length) throw fail(`every: cannot read "${src}"`);
    d.forEach((x) => days.add(x));
  }
  if (!times.length) throw fail(`every: "${src}" has no time (like 09:00)`);
  const dow = days.size ? days : new Set([0, 1, 2, 3, 4, 5, 6]);
  return { crons: times.map(([h, m]) => ({ min: new Set([m]), hour: new Set([h]), dom: field('*', 1, 31), mon: field('*', 1, 12), dow, domAny: true, dowAny: !days.size })) };
}

function matchDay(c, d) {
  const dom = c.dom.has(d.getDate()), dow = c.dow.has(d.getDay());
  if (c.domAny && c.dowAny) return true;
  if (c.domAny) return dow;
  if (c.dowAny) return dom;
  return dom || dow;
}
// The first minute strictly after `ms` that the cron names, in local time. Null past 5 years.
function nextCron(c, ms) {
  const d = new Date(ms);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const end = ms + 5 * 366 * DAY;
  while (d.getTime() < end) {
    if (!c.mon.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0); continue; }
    if (!matchDay(c, d)) { d.setDate(d.getDate() + 1); d.setHours(0, 0); continue; }
    if (!c.hour.has(d.getHours())) { d.setHours(d.getHours() + 1, 0); continue; }
    if (!c.min.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1); continue; }
    return d.getTime();
  }
  return null;
}
// The next run strictly after `ms` (an interval counts from `ms`).
function nextAfter(spec, ms) {
  if (spec.interval) return ms + spec.interval;
  let best = null;
  for (const c of spec.crons) { const n = nextCron(c, ms); if (n != null && (best == null || n < best)) best = n; }
  return best;
}
// Due when the first slot after the anchor (the last run's start, else when aimeros first saw the schedule) has come.
// A machine that was off across several slots gets one run, since the run moves the anchor to now.
function due(spec, anchor, now) {
  const n = nextAfter(spec, anchor);
  return n != null && n <= now;
}

// "Weekdays 09:00, 13:00": the line as written, with a capital.
const when = (every) => { const s = String(every || '').trim().replace(/^"|"$/g, ''); return s.charAt(0).toUpperCase() + s.slice(1); };

// ---- the file: .md frontmatter, or # key: value comments at the top of a .sh ----
const KEYS = ['every', 'timeout', 'notify', 'paused', 'description'];
const unquote = (v) => v.trim().replace(/^(["'])(.*)\1$/, '$2');
function header(text, ext) {
  const fields = {};
  let body = text;
  if (ext === '.md') {
    const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if (m) {
      for (const line of m[1].split(/\r?\n/)) { const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/); if (kv) fields[kv[1].toLowerCase()] = unquote(kv[2]); }
      body = text.slice(m[0].length);
    }
  } else {
    // Settings are `# key: value` lines for the known keys, among the comments before the first command.
    // What is left (plain comments and the commands) is the script the user sees; the first plain comment is its note.
    const lines = text.split(/\r?\n/);
    const keep = [];
    let head = true;
    for (const line of lines) {
      if (head && /^#!/.test(line)) continue;
      const kv = head && line.match(/^#\s*([\w-]+)\s*:\s*(.*)$/);
      if (kv && KEYS.includes(kv[1].toLowerCase())) { fields[kv[1].toLowerCase()] = unquote(kv[2]); continue; }
      if (head && /^#/.test(line) && fields.note == null) fields.note = line.replace(/^#+\s*/, '');
      if (head && !/^\s*$/.test(line) && !/^#/.test(line)) head = false;
      keep.push(line);
    }
    body = keep.join('\n');
  }
  return { fields, body: body.trim() };
}

// parse(text, ext) → {every, spec, when, timeout, notify, paused, body, error}. A bad line is an error on the
// schedule, shown to the user; it never throws.
function parse(text, ext) {
  const { fields, body } = header(String(text || ''), ext);
  const out = { every: fields.every || '', spec: null, when: when(fields.every), timeout: 30 * MIN, notify: 'on-fail', paused: false, description: '', body, error: null };
  // One line that says what it is for: written, else the first comment (.sh) or the prompt's first line (.md).
  const first = (s) => (String(s || '').split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '');
  out.description = (fields.description || (ext === '.md' ? first(body) : fields.note || first(body))).slice(0, 160);
  const errors = [];
  if (fields.paused != null) out.paused = /^(true|yes|on|1)$/i.test(fields.paused);
  if (fields.notify != null) {
    const n = fields.notify.toLowerCase();
    if (['on-fail', 'always', 'never'].includes(n)) out.notify = n; else errors.push(`notify is on-fail, always or never`);
  }
  if (fields.timeout != null) { const t = duration(fields.timeout); if (t) out.timeout = t; else errors.push(`timeout: cannot read "${fields.timeout}"`); }
  if (!out.every) errors.push('no every: line');
  else { try { out.spec = parseEvery(out.every); } catch (e) { errors.push(e.message); } }
  if (ext === '.md' && !body) errors.push('the prompt is empty');
  out.error = errors.join('; ') || null;
  return out;
}

// The file with `paused: true|false` written into its header, every other byte kept.
function setPaused(text, ext, paused) {
  const v = paused ? 'true' : 'false';
  if (ext === '.md') {
    const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if (!m) return `---\npaused: ${v}\n---\n${text}`;
    const head = /^paused\s*:.*$/m.test(m[1]) ? m[1].replace(/^paused\s*:.*$/m, `paused: ${v}`) : `${m[1]}\npaused: ${v}`;
    return text.replace(m[1], () => head);
  }
  const lines = text.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^#!/.test(l) || /^\s*$/.test(l)) continue;
    if (/^#\s*paused\s*:/i.test(l)) { lines[i] = `# paused: ${v}`; return lines.join('\n'); }
    if (/^#/.test(l)) { if (/^#\s*[\w-]+\s*:/.test(l)) last = i; continue; }
    break;
  }
  const at = last >= 0 ? last + 1 : (/^#!/.test(lines[0]) ? 1 : 0);
  lines.splice(at, 0, `# paused: ${v}`);
  return lines.join('\n');
}

// ---- discovery ----
// scan(folder, cache) → the schedule files under folder, parsed. `cache` (a Map) keeps a parse while the file's mtime holds.
function scan(folder, cache = new Map()) {
  const dir = path.join(folder, DIR);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const f of names.sort()) {
    const ext = path.extname(f);
    if (!['.sh', '.md'].includes(ext) || f.startsWith('.')) continue;
    const file = path.join(dir, f);
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    if (!st.isFile()) continue;
    let hit = cache.get(file);
    if (!hit || hit.mtime !== st.mtimeMs || hit.size !== st.size) {
      let text = '';
      try { text = fs.readFileSync(file, 'utf8'); } catch {}
      hit = { mtime: st.mtimeMs, size: st.size, parsed: parse(text, ext) };
      cache.set(file, hit);
    }
    out.push({ id: file, folder, rel: path.join(DIR, f), file, name: path.basename(f, ext), ext, kind: ext === '.md' ? 'claude' : 'shell', ...hit.parsed });
  }
  return out;
}

module.exports = { DIR, duration, parseEvery, nextAfter, due, parse, setPaused, scan, when };
