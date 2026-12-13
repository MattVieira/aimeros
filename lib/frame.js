// May a URL be shown in an iframe? Read from the response headers the site sends.

// headers: a fetch Headers, or a plain object with any casing.
function header(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  for (const k of Object.keys(headers)) if (k.toLowerCase() === name) return [].concat(headers[k]).join(', ');
  return null;
}

function verdict(headers) {
  const xfo = header(headers, 'x-frame-options');
  if (xfo != null) return { frameable: false, reason: `x-frame-options: ${String(xfo).trim().toLowerCase()}` };
  // Several policies arrive joined by commas, and each one has to allow us.
  for (const policy of String(header(headers, 'content-security-policy') || '').split(',')) {
    for (const directive of policy.split(';')) {
      const [name, ...sources] = directive.trim().split(/\s+/);
      if (name.toLowerCase() === 'frame-ancestors' && !sources.includes('*')) {
        return { frameable: false, reason: `content-security-policy: ${directive.trim().toLowerCase()}` };
      }
    }
  }
  return { frameable: true, reason: null };
}

async function check(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(5000) });
    const out = verdict(res.headers);
    if (res.body) res.body.cancel().catch(() => {}); // the headers are all we came for
    return out;
  } catch (e) {
    const reason = e.name === 'TimeoutError' ? 'timeout' : (e.cause && (e.cause.code || e.cause.message)) || e.message;
    return { frameable: null, reason: String(reason) };
  }
}

module.exports = { verdict, check };
