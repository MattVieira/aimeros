const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Transcript, unwrapHc, chatMeta } = require('../lib/transcript');

const tmp = (lines) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lookout-')), 't.jsonl');
  fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  return f;
};

test('claude: messages, tool call joined with its result, partial lines wait', () => {
  const f = tmp([
    { type: 'user', uuid: 'u1', message: { role: 'user', content: 'hi' } },
    { type: 'assistant', uuid: 'a1', message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'ls -la' } }] } },
    { type: 'user', uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'file.txt' }] } },
    { type: 'assistant', uuid: 'a2', message: { content: [{ type: 'text', text: 'done' }] } },
  ]);
  const tr = new Transcript(f, 'claude-code');
  tr.poll();
  assert.deepStrictEqual(tr.items.map((i) => [i.role, i.text || i.summary]), [['user', 'hi'], ['tool', 'ls -la'], ['assistant', 'done']]);
  assert.strictEqual(tr.items[1].output, 'file.txt');
  fs.appendFileSync(f, '{"type":"user","uuid":"u3","message":{"content":"half');
  assert.deepStrictEqual(tr.poll(), []);
  fs.appendFileSync(f, '"}}\n');
  assert.strictEqual(tr.poll()[0].text, 'half');
});

test('codex: user/assistant messages and function calls', () => {
  const f = tmp([
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions' }] } },
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'fix it' }] } },
    { type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":"make"}', call_id: 'c1' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: 'ok' } },
    { type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'fixed' }] } },
  ]);
  const tr = new Transcript(f, 'codex');
  tr.poll();
  assert.deepStrictEqual(tr.items.map((i) => i.role), ['meta', 'user', 'tool', 'assistant']);
  assert.strictEqual(tr.items[2].summary, 'make');
  assert.strictEqual(tr.items[2].output, 'ok');
});

test('<hc from> wrappers are stripped and the sender kept', () => {
  assert.deepStrictEqual(unwrapHc('<hc from="t4b">run the tests</hc>'), { from: 't4b', text: 'run the tests' });
  assert.deepStrictEqual(unwrapHc('plain <hc> mention'), { from: null, text: 'plain <hc> mention' });
  const f = tmp([
    { type: 'user', uuid: 'u1', message: { content: '<hc from="t7 review">Two bugs\nin x.rs</hc>' } },
    { type: 'user', uuid: 'u2', message: { content: [{ type: 'text', text: '<hc from="t3s">hi</hc>' }] } },
  ]);
  const tr = new Transcript(f, 'claude-code');
  tr.poll();
  assert.deepStrictEqual(tr.items.map((i) => [i.role, i.from, i.text]), [['user', 't7 review', 'Two bugs\nin x.rs'], ['user', 't3s', 'hi']]);
});

test('compaction becomes one divider event carrying its summary; notices are events', () => {
  const f = tmp([
    { type: 'assistant', uuid: 'a1', message: { content: [{ type: 'text', text: 'before' }] } },
    { type: 'system', subtype: 'compact_boundary', uuid: 'c1', content: 'Conversation compacted', compactMetadata: { trigger: 'auto', preTokens: 200034 }, timestamp: '2026-11-26T23:47:38.012Z' },
    { type: 'user', uuid: 'u1', isCompactSummary: true, message: { content: 'This session is being continued… summary here' } },
    { type: 'system', subtype: 'informational', uuid: 'i1', content: 'Compacted while idle' },
    { type: 'system', subtype: 'turn_duration', uuid: 'd1', durationMs: 5 },
  ]);
  const tr = new Transcript(f, 'claude-code');
  tr.poll();
  assert.deepStrictEqual(tr.items.map((i) => [i.role, i.kind || '']), [['assistant', ''], ['event', 'compact'], ['event', 'info']]);
  assert.match(tr.items[1].summary, /summary here/);
  assert.strictEqual(tr.items[1].trigger, 'auto');
});

test('usage → context %: latest assistant usage against the model window', () => {
  const f = tmp([
    { type: 'assistant', uuid: 'a1', message: { model: 'claude-opus-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 1000, output_tokens: 5 }, content: [] } },
    { type: 'assistant', uuid: 'a2', message: { model: 'claude-opus-5-5', usage: { input_tokens: 2, cache_creation_input_tokens: 26279, cache_read_input_tokens: 18926, output_tokens: 193 }, content: [] } },
  ]);
  const tr = new Transcript(f, 'claude-code');
  tr.poll();
  assert.strictEqual(tr.meta.tokens, 45400);
  assert.deepStrictEqual(chatMeta(tr.meta, 'claude-code', ['claude', '--effort', 'medium']), { model: 'Opus 5.5', effort: 'Medium', tokens: 45400, window: 1000000, pct: 4.5, title: null });
  assert.strictEqual(chatMeta({ model: 'claude-sonnet-4-5', tokens: 45400 }, 'claude-code', []).pct, 22.7);
  assert.strictEqual(chatMeta({ model: 'claude-sonnet-4-5', tokens: 45400 }, 'claude-code', ['claude', '--model', 'claude-sonnet-4-5[1m]']).pct, 4.5);
  // codex reports its own window
  const g = tmp([
    { type: 'turn_context', payload: { model: 'gpt-6-astra', effort: 'medium' } },
    { type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 129200, output_tokens: 0 }, model_context_window: 258400 } } },
  ]);
  const cx = new Transcript(g, 'codex');
  cx.poll();
  assert.deepStrictEqual(chatMeta(cx.meta, 'codex'), { model: 'gpt-6-astra', effort: 'Medium', tokens: 129200, window: 258400, pct: 50, title: null });
});
