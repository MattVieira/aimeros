const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const { boot } = require('./helpers/core');
const { open } = require('../lib/store');

test('terminal voice overrides survive global changes and the CLI sends speech back as multipart audio', async (t) => {
  const app = await boot();
  t.after(app.stop);
  const env = { ...app.env, HC_TERMINAL_ID: app.spaces[0].tabs[0].terminal };
  const run = async (...args) => JSON.parse((await execFile('bin/aimeros', args, { env })).stdout);
  const requests = {};
  const audio = Buffer.from([0, 255, 42]);
  const engine = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests[req.url] = Buffer.concat(chunks);
    if (req.url === '/v1/audio/speech') {
      res.setHeader('content-type', 'audio/wav');
      res.end(audio);
    } else if (req.url === '/v1/voices') res.end('{"voices":["Nora"]}');
    else if (req.url === '/health') res.end('{}');
    else if (req.url === '/transcribe') res.end('{"text":" olá "}');
    else res.writeHead(404).end();
  });
  engine.listen(0, '127.0.0.1');
  await once(engine, 'listening');
  t.after(() => engine.close());
  const url = 'http://127.0.0.1:' + engine.address().port;
  await run('settings', 'set', 'voice.tts.voice', 'Nora', 'voice.tts.params.cfg_value', '2');
  await run('settings', 'set', '--global', 'voice.stt.url', url, 'voice.tts.url', url,
    'voice.stt.language', 'pt', 'voice.tts.params.inference_timesteps', '14');
  assert.equal(await run('settings', 'get', '--global', 'voice.tts.voice'), null);
  const status = await run('voice', 'status');
  assert.equal(status.stt.ok, true);
  assert.deepEqual(status.tts.voices, ['Nora']);
  assert.deepEqual(await run('voice', 'test', 'olá'), { spoken: 'olá', transcribed: 'olá' });
  const speech = JSON.parse(requests['/v1/audio/speech']);
  assert.equal(speech.voice, 'Nora');
  assert.deepEqual(speech.params, { cfg_value: 2, inference_timesteps: 14 });
  assert.ok(requests['/transcribe'].includes(audio));
  assert.match(requests['/transcribe'].toString(), /name="language"\r\n\r\npt/);
  assert.equal(open(app.stateDir).state.spaces[app.spaces[0].id].voice.tts.voice, 'Nora');
  await run('settings', 'set', 'voice', 'null');
  assert.equal(await run('settings', 'get', 'voice.tts.voice'), null);
});

test('disconnect cancels an in-flight OpenAI transcription', { timeout: 8000 }, async (t) => {
  const app = await boot();
  t.after(app.stop);
  const engine = http.createServer((req, res) => {
    req.resume();
    if (req.url === '/transcribe') return res.writeHead(404).end();
    res.on('close', () => engine.emit('cancelled'));
    engine.emit('started', req.url);
  });
  engine.listen(0, '127.0.0.1');
  await once(engine, 'listening');
  t.after(() => { engine.closeAllConnections(); engine.close(); });
  const url = 'http://127.0.0.1:' + engine.address().port;
  const patch = (voice) => fetch(app.url + '/api/settings', { method: 'PATCH', body: JSON.stringify({ voice }) });
  assert.equal((await patch({ stt: { url: 'file:///bad' } })).status, 400);
  assert.equal((await patch({ stt: { url } })).status, 200);
  const controller = new AbortController();
  const started = once(engine, 'started');
  const cancelled = once(engine, 'cancelled');
  const pending = fetch(app.url + '/api/stt/transcribe', { method: 'POST', body: 'audio', signal: controller.signal });
  assert.deepEqual(await started, ['/v1/audio/transcriptions']);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await cancelled;
});
