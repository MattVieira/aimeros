const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Transcript } = require('../lib/transcript');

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
