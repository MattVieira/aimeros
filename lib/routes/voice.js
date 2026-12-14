const { pipeline } = require('node:stream/promises');
const { effective, probe, request, transcribe, voices, fail } = require('../voice');

module.exports = (ctx) => {
  function route(method, path, service, handler, raw = false) {
    ctx.route(method, '/api/' + path, async ({ req, res, url, body }) => {
      const voice = effective(ctx, url);
      if (service && !voice[service].url) throw fail(503, service + ' disabled in Settings');
      const client = new AbortController();
      res.once('close', () => { if (!res.writableFinished) client.abort(); });
      // Long speech can keep producing PCM beyond the normal request deadline.
      const signal = path === 'tts/speech' ? client.signal : AbortSignal.any([client.signal, AbortSignal.timeout(180000)]);
      return handler({ ...voice, signal, req, res, body });
    }, { raw });
  }

  route('GET', 'voice/status', null, async ({ stt, tts, signal }) => {
    const [a, b] = await Promise.all([probe(stt, false, signal), probe(tts, true, signal)]);
    return { stt: a, tts: b };
  });
  route('GET', 'tts/voices', 'tts', async ({ tts, signal }) => ({ voices: await voices(tts, signal) }));
  route('POST', 'tts/speech', 'tts', async ({ tts, signal, body, res }) => {
    // The CLI round-trips a WAV file through transcription.
    const { text, voice } = body;
    const stream = body.stream !== false;
    if (typeof text !== 'string' || !text.trim()) throw fail(400, 'need text');
    if (voice != null && typeof voice !== 'string') throw fail(400, 'invalid voice');
    const r = await request(tts.url + '/v1/audio/speech', signal, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: text, voice: voice ?? tts.voice, params: tts.params,
        ...(stream ? { stream: true } : { response_format: 'wav' }) }),
    });
    if (!r.body) throw fail(502, 'missing audio');
    res.setHeader('content-type', r.headers.get('content-type') || (stream ? 'audio/pcm' : 'audio/wav'));
    const rate = r.headers.get('x-sample-rate');
    if (rate) res.setHeader('x-sample-rate', rate);
    await pipeline(r.body, res, { signal });
  });
  route('POST', 'stt/transcribe', 'stt', async ({ stt, signal, req }) => {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 20 * 1024 * 1024) throw fail(413, 'audio exceeds 20 MB');
      chunks.push(chunk);
    }
    if (!size) throw fail(400, 'need audio');
    const type = (req.headers['content-type'] || 'audio/wav').split(';')[0];
    return transcribe(stt, Buffer.concat(chunks), type, signal);
  }, true);
};
