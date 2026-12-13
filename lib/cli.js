// The aimeros CLI, minus the I/O: argv → request details, and the server's reply → the lines to print.
// bin/aimeros does the fetch, the printing and the exit code (docs/spec/contracts.md, "CLI").
const os = require('os');
const path = require('path');

const USAGE = `usage:
  aimeros pane open <path|url> [--title <t>] [--background] [--space <s>]   prints the pane id
  aimeros pane list [--json] [--space <s>]
  aimeros pane switch <id|title> [--space <s>]
  aimeros pane close <id|title> [--space <s>]
  aimeros space aim [--space <s>]
  aimeros space aim set "<line>" [--space <s>]
  aimeros space aim clear [--space <s>]
  aimeros space show [--json] [--space <s>]
  aimeros say "<text>" [--to <terminal>]
  aimeros settings get [path] [--global | --space <s>]
  aimeros settings set <path> <value> [<path> <value> ...] [--global | --space <s>]
  aimeros voice status [--global | --space <s>]
  aimeros voice test "<text>" [--global | --space <s>]
  aimeros --skill [topic]                      the manual or one topic
  aimeros skill install [--dir <skills dir>]   copies the skill into <dir>/aimeros/`;

const NO_SPACE = 'aimeros: no space: run inside herdr or pass --space';
const NO_TERMINAL = 'aimeros: no terminal: run inside hc ($HC_TERMINAL_ID) or pass --to';
const VALUE_FLAGS = new Set(['title', 'space', 'dir', 'to']);
const BOOL_FLAGS = new Set(['background', 'json', 'global']);
const isUrl = (s) => /^https?:\/\//.test(s);
const usage = (why) => ({ usage: why ? `aimeros: ${why}\n${USAGE}` : USAGE });

// Flags may sit anywhere; `--` ends them, so a line that starts with a dash can still be said.
function split(args) {
  const flags = {};
  const words = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { words.push(...args.slice(i + 1)); break; }
    if (!a.startsWith('--') || a.length === 2) { words.push(a); continue; }
    const eq = a.indexOf('=');
    const name = a.slice(2, eq < 0 ? undefined : eq);
    if (BOOL_FLAGS.has(name) && eq < 0) flags[name] = true;
    else if (VALUE_FLAGS.has(name)) {
      const v = eq < 0 ? args[++i] : a.slice(eq + 1);
      if (v == null) return { error: `--${name} needs a value` };
      flags[name] = v;
    } else return { error: `unknown flag ${a}` };
  }
  return { flags, words };
}

function parse(argv, env = {}, cwd = '/') {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') return { local: 'help', text: USAGE };
  if (argv[0] === '--skill') {
    if (argv.length === 1) return { local: 'skill' };
    if (argv.length === 2 && ['voice-setup', 'voice-install', 'settings', 'panes'].includes(argv[1])) return { local: 'skill', topic: argv[1] };
    return usage('choose voice-setup, voice-install, settings or panes');
  }
  const terminal = env.HC_TERMINAL_ID || env.HC_TERMINAL || '';

  // say takes its words as they come: only --to is a flag, so a text may hold dashes.
  if (argv[0] === 'say') {
    let to = terminal;
    const said = [];
    for (let i = 1; i < argv.length; i++) {
      if (argv[i] === '--to') to = argv[++i];
      else said.push(argv[i]);
    }
    const text = said.join(' ').trim();
    if (!text) return usage('say needs a text');
    if (!to) return { usage: NO_TERMINAL };
    return { verb: 'say', method: 'POST', path: '/api/say', body: { to, text } };
  }

  const s = split(argv);
  if (s.error) return usage(s.error);
  const { flags, words } = s;
  const [group, verb, ...rest] = words;
  const json = !!flags.json;

  if (group === 'skill' && verb === 'install' && !rest.length) {
    const dir = flags.dir || path.join(env.HOME || os.homedir(), '.claude', 'skills');
    return { local: 'install', dir: path.resolve(cwd, dir) };
  }

  // Everything below acts on one space: the one named, else the one this terminal sits in.
  const named = flags.space || env.AIMEROS_SPACE || '';
  const who = named ? { space: named } : terminal ? { terminal } : null;
  const get = (name, p) => (who ? { verb: name, json, method: 'GET', path: `${p}?${new URLSearchParams(who)}` } : { usage: NO_SPACE });
  const post = (name, p, body) => (who ? { verb: name, json, method: 'POST', path: p, body: { ...who, ...body } } : { usage: NO_SPACE });

  if (group === 'settings' || group === 'voice') {
    if (flags.global && flags.space) return usage('choose --global or --space');
    const scope = flags.global ? null : who;
    const query = scope ? '?' + new URLSearchParams(scope) : '';
    if (group === 'voice') {
      if (verb === 'status' && !rest.length) return { verb: 'voice.status', method: 'GET', path: '/api/voice/status' + query };
      if (verb === 'test' && rest.join(' ').trim()) return { verb: 'voice.test', text: rest.join(' '), query };
      return usage('voice status or voice test "<text>"');
    }
    if (verb === 'get' && rest.length <= 1) {
      return { verb: 'settings.get', method: 'GET', path: '/api/settings' + query, key: rest[0], json };
    }
    if (verb !== 'set' || !rest.length || rest.length % 2) return usage('settings set needs path/value pairs');
    const body = { ...scope, voice: {} };
    if (scope && rest.length === 2 && rest[0] === 'voice' && rest[1] === 'null') body.voice = null;
    else for (let i = 0; i < rest.length; i += 2) {
      const key = rest[i], value = rest[i + 1];
      if (!/^voice\.(stt\.(url|language)|tts\.(url|voice|params\.(cfg_value|inference_timesteps)))$/.test(key)) return usage('unknown setting ' + key);
      const parts = key.split('.');
      const last = parts.pop();
      let obj = body;
      for (const part of parts) obj = obj[part] ??= {};
      obj[last] = key.includes('.params.') ? Number(value) : value === 'null' ? null : value;
    }
    return { verb: 'settings.set', method: 'PATCH', path: scope ? '/api/space/voice' : '/api/settings', body };
  }

  if (group === 'pane') {
    if (verb === 'open' && rest.length === 1) {
      const body = { target: isUrl(rest[0]) ? rest[0] : path.resolve(cwd, rest[0]) };
      if (flags.title) body.title = flags.title;
      if (flags.background) body.background = true;
      return post('pane.open', '/api/pane/open', body);
    }
    if (verb === 'list' && !rest.length) return get('pane.list', '/api/pane/list');
    if ((verb === 'switch' || verb === 'close') && rest.length) return post(`pane.${verb}`, `/api/pane/${verb}`, { pane: rest.join(' ') });
    return usage(verb ? `pane ${verb}: wrong arguments` : 'pane needs a verb: open, list, switch, close');
  }

  if (group === 'space') {
    if (verb === 'show' && !rest.length) return get('space.show', '/api/space/show');
    if (verb === 'aim') {
      if (!rest.length) return get('space.aim', '/api/space/show');
      if (rest[0] === 'clear' && rest.length === 1) return post('space.aim.clear', '/api/space/aim', { aim: '' });
      if (rest[0] === 'set' && rest.slice(1).join(' ').trim()) return post('space.aim.set', '/api/space/aim', { aim: rest.slice(1).join(' ').trim() });
      return usage('space aim: nothing, or set "<line>", or clear');
    }
    return usage(verb ? `space ${verb}: wrong arguments` : 'space needs a verb: aim, show');
  }

  return usage(`unknown command ${group}`);
}

const paneLine = (p, active) => `${p.id === active ? '*' : ' '} ${p.id}  ${p.kind}  ${p.title}  ${p.path || p.url}`;

// format(verb, reply) → { out: [lines for stdout], note: a line for stderr when stdout has nothing to say }
function format(verb, reply, req = {}) {
  switch (verb) {
    case 'pane.open': return { out: [reply.id] };
    case 'pane.switch': return { out: [`switched to ${reply.id}`] };
    case 'pane.close': return { out: [`closed ${reply.id}`] };
    case 'pane.list':
      return reply.panes.length ? { out: reply.panes.map((p) => paneLine(p, reply.active)) } : { out: [], note: 'no panes open' };
    case 'space.aim': return reply.aim ? { out: [reply.aim] } : { out: [], note: 'no aim set' };
    case 'space.aim.set': return { out: [reply.aim] };
    case 'space.aim.clear': return { out: ['aim cleared'] };
    case 'space.show': {
      const out = [`space: ${reply.name}`, `aim: ${reply.aim || '(none)'}`, `id: ${reply.id}`, `folder: ${reply.folder || '(none)'}`, 'tabs:'];
      const convs = reply.convs || [];
      for (const c of convs) out.push(`${'  '.repeat(c.depth + 1)}${c.address}  ${c.agent || 'shell'}  ${c.status || '-'}  ${c.title}`);
      // A tab whose terminal finished has no conversation behind it; it is still a tab.
      for (const t of reply.tabs || []) if (!convs.some((c) => c.tab === t.id)) out.push(`  ${t.terminal || '-'}  -  finished  ${t.name || t.id}`);
      out.push('panes:');
      for (const p of reply.panes || []) out.push(`  ${paneLine(p, reply.active)}`);
      return { out };
    }
    case 'say': return { out: [`said to ${req.body.to}`] };
    default: return { out: [JSON.stringify(reply)] };
  }
}

module.exports = { parse, format, USAGE };
