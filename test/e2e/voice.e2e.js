const test = require('node:test');
const assert = require('node:assert/strict');
const { open, PHONE } = require('./harness');

test('Voice inherits global settings, scopes replies and ignores history and repeated events', async t => {
  const app = await open({ spaces: [{ name: 'Review' }], viewport: PHONE });
  t.after(app.stop);
  const { page, spaces: [space] } = app;
  page.setDefaultTimeout(6000);
  const conv = space.tabs[0].terminal;
  await page.evaluate(conv => AM.select({ conv, mode: 'chat' }), conv);
  await page.route('**/api/voice/status*', r => r.fulfill({ json: { stt: { ok: true }, tts: { ok: true } } }));
  await page.route('**/api/tts/voices*', r => r.fulfill({ json: { voices: [{ id: 'nora', name: 'Nora' }] } }));
  const spoken = [];
  await page.route('**/api/tts/speech*', async r => {
    spoken.push([new URL(r.request().url()).searchParams.get('space'), r.request().postDataJSON().text]);
    // A pending response makes stop deterministic.
    await r.request().response();
  });
  await page.evaluate(() => AM.emit('settings.open'));
  await page.click('[data-section=voice]');
  await page.fill('#voice [name=stt]', 'http://localhost:8878');
  await page.fill('#voice [name=tts]', 'http://localhost:8883');
  await page.check('#voice [name=auto]');
  await page.click('#voice [type=submit]');
  await page.waitForSelector('#mic');
  await page.click('[data-scope=space]');
  await page.selectOption('#voice select', 'nora');
  await page.click('#voice [type=submit]');
  await page.waitForFunction(() => AM.space().voice?.tts?.voice === 'nora');
  assert.deepEqual(await page.evaluate(() => AM.space().voice), { tts: { voice: 'nora' } });
  await page.click('#settings [data-dismiss]');
  await page.evaluate(t => {
    AM.emit('live', { type: 'chat', t, items: [{ role: 'assistant', text: 'Old', id: 'a' }] });
    const reply = { type: 'items', t, items: [{ role: 'assistant', text: '**New** reply', id: 'b' }] };
    AM.emit('live', reply);
    AM.emit('live', reply);
  }, conv);
  await page.waitForSelector('[data-speak="a:b"][aria-pressed=true]');
  await page.click('[data-speak="a:b"]');
  await page.waitForSelector('[data-speak="a:b"][aria-pressed=false]');
  assert.deepEqual(spoken, [[space.id, 'New reply']]);
  await page.evaluate(() => AM.emit('settings.open', 'space'));
  await page.click('[data-section=voice]');
  await page.click('[data-reset]');
  await page.waitForFunction(() => AM.space().voice === null);
  await page.click('[data-scope=global]');
  await page.fill('#voice [name=tts]', '');
  await page.fill('#voice [name=stt]', '');
  await page.click('#voice [type=submit]');
  await page.waitForSelector('#mic', { state: 'hidden' });
  assert.equal(await page.locator('#msgs [data-speak]').count(), 0);
});

test('dictation posts mono WAV, edits at the caret and discards the next take', async t => {
  const app = await open({ spaces: [{ name: 'Test' }] });
  t.after(app.stop);
  const { page } = app;
  page.setDefaultTimeout(6000);
  const terminal = app.spaces[0].tabs[0].terminal;
  await page.evaluate(async conv => {
    AM.select({ conv, mode: 'chat' });
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator(), dest = ctx.createMediaStreamDestination();
      tone.connect(dest);
      tone.start();
      return dest.stream;
    };
    await fetch('/api/settings', { method: 'PATCH', body: JSON.stringify({ voice: { stt: { url: 'http://localhost:8878' } } }) });
  }, terminal);
  let wav;
  await page.route('**/api/stt/transcribe*', r => {
    wav = r.request().postDataBuffer();
    return r.fulfill({ json: { text: 'olá' } });
  });
  await page.fill('#input', 'um dois');
  await page.locator('#input').evaluate(el => el.setSelectionRange(2, 2));
  await page.click('#mic');
  await page.waitForSelector('.dict-live:not(:empty)');
  await page.click('#mic');
  await page.waitForSelector('.dict-landed');
  assert.equal(await page.inputValue('#input'), 'um olá dois');
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  await page.click('#mic');
  await page.click('.dict-discard');
  assert.equal(await page.inputValue('#input'), 'um olá dois');
});
