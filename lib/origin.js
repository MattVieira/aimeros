// Browsers send Origin; local clients such as the CLI need not send one.
function allowed(req) {
  if (req.headers.origin === undefined) return true;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

module.exports = { allowed };
