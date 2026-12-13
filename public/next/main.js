// Boot: open the socket, wait for the first state, mount every feature, then say the page is ready.
// Tests wait for body[data-ready].
import { AM, start } from '/next/core.js';
import * as layout from '/next/features/layout.js';
import * as sidebar from '/next/features/sidebar.js';
import * as tabs from '/next/features/tabs.js';
import * as chat from '/next/features/chat.js';
import * as aim from '/next/features/aim.js';
import * as panes from '/next/features/panes.js';
import * as settings from '/next/features/settings.js';

const $ = (s) => document.querySelector(s);
window.AM = AM; // for the console and for tests

// What belongs to the frame and to no feature: the static icons, the socket dot, and on the phone the
// header's chat/panes switch with its pane count.
function shell() {
  document.querySelectorAll('[data-icon]').forEach((e) => { e.innerHTML = AM.ui.icon(e.dataset.icon); });
  document.querySelectorAll('[data-logo]').forEach((e) => { e.innerHTML = AM.ui.logo(); });
  $('#conn').classList.add('on');
  AM.on('conn', (up) => $('#conn').classList.toggle('on', up));
  $('#mseg').onclick = (e) => { const b = e.target.closest('button'); if (b) AM.phone(b.dataset.m); };
  AM.on('phone', (m) => $('#mseg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)));
  const count = () => { const sp = AM.space(); $('#mseg-count').textContent = sp && sp.panes.length ? sp.panes.length : ''; };
  AM.on('state', count); AM.on('select', count); count();
}

await start();
shell();
for (const [name, f] of Object.entries({ layout, sidebar, tabs, chat, aim, panes, settings })) {
  try { f.mount(AM); } catch (e) { console.error(`mount ${name}`, e); }
}
// The first `theme` went out before anything was listening.
AM.emit('theme', AM.ui.theme());
document.body.dataset.ready = '1';
