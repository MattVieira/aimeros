import { voiceFor, spaceQuery, speech, request } from './voice.js';

export function mountVoiceSettings(AM, form, space) {
  const { stt, tts } = voiceFor(space);
  const query = spaceQuery(space?.id);
  form.innerHTML = `
    ${space ? '<button type="button" data-reset>Same as global</button>' : ''}
    <h3><i data-service="stt"></i>Dictation</h3>
    <label>STT URL<input name="stt" type="url" placeholder="Off"></label>
    <label>Language<input name="language" placeholder="Auto" autocapitalize="none"></label>
    <h3><i data-service="tts"></i>Read aloud</h3>
    <label>TTS URL<input name="tts" type="url" placeholder="Off"></label>
    <label>Voice<select name="voice"><option value="">Engine default</option></select></label>
    <div class="params">
      <label>Guidance (CFG)<input name="cfg" type="number" step="any" placeholder="Default"></label>
      <label>Inference steps<input name="steps" type="number" min="1" placeholder="Default"></label>
    </div>
    <label class="auto"><input type="checkbox" name="auto">Auto-read new replies on this device</label>
    <div class="voice-actions"><button type="button" data-speak="test">Test</button><button type="submit">Save</button></div>
    <small hidden>Ask your agent: set up voice in aimeros</small>`;
  const fields = form.elements;
  const picker = fields.voice;
  fields.stt.value = stt.url || '';
  fields.language.value = stt.language || '';
  fields.tts.value = tts.url || '';
  fields.cfg.value = tts.params.cfg_value ?? '';
  fields.steps.value = tts.params.inference_timesteps ?? '';
  fields.cfg.required = tts.params.cfg_value != null;
  fields.steps.required = tts.params.inference_timesteps != null;
  fields.auto.checked = speech.auto;
  fields.auto.onchange = () => { speech.auto = fields.auto.checked; };
  const add = (id, name) => {
    const known = Array.from(picker.options).find(o => o.value === id);
    if (known && name) known.textContent = name;
    else if (id && !known) picker.add(new Option(name || id, id));
  };
  add(tts.voice);
  picker.value = tts.voice || '';
  if (tts.url) request('/api/tts/voices' + query).then(({ voices }) => {
    for (const v of voices) add(v.id || v, v.name);
  }).catch(() => {});

  async function probe() {
    const status = await request('/api/voice/status' + query).catch(() => ({}));
    for (const dot of form.querySelectorAll('[data-service]')) {
      const service = status[dot.dataset.service];
      dot.className = service?.ok ? 'ok' : 'off';
      dot.title = service?.ok ? 'Connected' : service?.error || 'Off';
    }
    form.querySelector('small').hidden = !!(status.stt?.ok && status.tts?.ok);
  }
  probe();
  speech.paint();
  const test = form.querySelector('[data-speak]');
  test.onclick = () => {
    probe();
    if (tts.url) speech.toggle('test', stt.language === 'pt' ? 'Olá, a voz está funcionando.' : 'Hello, voice is working.', space?.id, picker.value || null);
  };
  async function save(voice) {
    try {
      await request(space ? '/api/space/voice' : '/api/settings', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space: space?.id, voice }),
      });
      AM.ui.toast('Voice settings saved');
      probe();
    } catch (e) { AM.ui.toast(e.message); }
  }
  if (space) {
    const reset = form.querySelector('[data-reset]');
    reset.disabled = !space.voice;
    reset.onclick = () => save(null);
  }
  // Send changed leaves only. Saving one voice must leave language, URLs and
  // engine parameters inherited when the global settings change later.
  form.onsubmit = e => {
    e.preventDefault();
    const voice = {};
    function change(service, key, value, previous, param = false) {
      if (value === previous) return;
      const section = voice[service] ??= {};
      const dest = param ? (section.params ??= {}) : section;
      dest[key] = value;
    }
    change('stt', 'url', fields.stt.value.trim(), stt.url || '');
    change('stt', 'language', fields.language.value.trim() || null, stt.language ?? null);
    change('tts', 'url', fields.tts.value.trim(), tts.url || '');
    change('tts', 'voice', picker.value || null, tts.voice ?? null);
    change('tts', 'cfg_value', fields.cfg.value ? fields.cfg.valueAsNumber : null, tts.params.cfg_value ?? null, true);
    change('tts', 'inference_timesteps', fields.steps.value ? fields.steps.valueAsNumber : null, tts.params.inference_timesteps ?? null, true);
    if (Object.keys(voice).length) save(voice);
    else probe();
  };
}
