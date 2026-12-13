const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../lib/store');
const settings = require('../lib/routes/settings');

test('first boot imports the legacy endpoint once, even after dictation is disabled', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'am-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  delete process.env.AIMEROS_STT_URL;
  process.env.AIMEROS_WHISPER = 'http://localhost:8878/v1/audio/transcriptions';
  const routes = {};
  const messages = [];
  function boot() {
    const store = open(dir);
    settings({ store, route: (method, url, fn) => { routes[method + url] = fn; }, broadcast: (m) => messages.push(m) });
    return store.state.settings.voice;
  }
  assert.equal(boot().stt.url, process.env.AIMEROS_WHISPER);
  const saved = routes['PATCH/api/settings']({ body: { voice: { stt: { url: '' } } } });
  assert.deepEqual(messages, [{ type: 'settings', settings: saved }]);
  process.env.AIMEROS_WHISPER = 'http://localhost:9999';
  assert.equal(boot().stt.url, '');
});
