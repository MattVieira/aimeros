export function rmsDb(samples) {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  const rms = Math.sqrt(s / Math.max(1, samples.length));
  return rms > 0 ? 20 * Math.log10(rms) : -100;
}
export function encodeWav16k(chunks, rate) {
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const ratio = rate / 16000;
  const n = Math.max(0, Math.floor(total / ratio));
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  // box-filter decimation: average the source samples each output sample covers
  let ci = 0, si = 0;
  const next = () => {
    while (ci < chunks.length && si >= chunks[ci].length) { ci++; si = 0; }
    return ci < chunks.length ? chunks[ci][si++] : 0;
  };
  let acc = 0;   // source samples consumed
  for (let k = 0; k < n; k++) {
    const until = (k + 1) * ratio;
    let sum = 0, cnt = 0;
    while (acc < until) { sum += next(); cnt++; acc++; }
    const x = Math.max(-1, Math.min(1, cnt ? sum / cnt : 0));
    v.setInt16(44 + k * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

// ── what the engine made up ─────────────────────────────────────────────────
// Whisper, handed a breath or a chair creak, answers with the sign-off of the
// subtitles it was trained on. A short take that comes back as one of those is
// noise and is not sent to the lieutenant; a long one is taken at its word.
const PHANTOMS = /^(?:obrigad[oa]s?(?: (?:por assistir|pela aten[cç][aã]o))?|tchau|legendas?\b.*|amara\.org.*|inscreva-se.*|thank you|you|\.+|…+)[.!…]*$/i;
export function isPhantom(text, voicedMs) {
  const t = String(text || '').trim();
  if (!t) return true;
  return voicedMs < 1500 && PHANTOMS.test(t);
}
