import { pdf } from './pdf.js';

const md = new window.marked.Marked({ gfm: true });
const purify = window.DOMPurify(window);
const scripts = new Map();
function vendor(name) {
  if (!scripts.has(name)) scripts.set(name, new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/' + name + '.js', import.meta.url);
    script.onload = resolve;
    script.onerror = () => { scripts.delete(name); reject(new Error('Viewer unavailable. Reload to retry.')); };
    document.head.append(script);
  }));
  return scripts.get(name);
}

function element(tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
}

function copyButton(text) {
  const button = element('button', 'Copy');
  button.onclick = async () => {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(text);
      else {
        const field = element('textarea', text);
        document.body.append(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error();
      }
      button.textContent = 'Copied';
    } catch { button.textContent = 'Copy failed'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 1800);
  };
  return button;
}

async function highlight(code, lang) {
  if (!lang || code.textContent.length > 200000) return;
  await vendor('highlight.min');
  if (!window.hljs.getLanguage(lang)) return;
  code.className = 'language-' + lang;
  window.hljs.highlightElement(code);
}

function picture(src, title) {
  const img = element('img');
  img.src = src;
  img.alt = title;
  img.tabIndex = 0;
  img.title = 'Toggle zoom';
  img.onclick = () => img.classList.toggle('zoomed');
  img.onkeydown = (e) => { if (e.key === 'Enter') img.click(); };
  return img;
}

// Keep generated SVG in image context, outside the application's document.
function svgImage(svg, title) {
  return picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), title);
}

let diagramId = 0;
async function diagram(pre, text) {
  await vendor('mermaid.min');
  const mm = window.mermaid;
  mm.initialize({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, flowchart: { htmlLabels: false } });
  await mm.parse(text);
  const { svg } = await mm.render('paneDiagram' + ++diagramId, text);
  const img = svgImage(svg, 'Mermaid diagram');
  img.className = 'diagram';
  pre.replaceChildren(img);
}

async function drawing(text) {
  const scene = JSON.parse(text);
  if (!Array.isArray(scene.elements)) throw new Error('Invalid drawing.');
  window.EXCALIDRAW_ASSET_PATH = new URL('./vendor/excalidraw/', import.meta.url).href;
  await vendor('react.production.min');
  await vendor('react-dom.production.min');
  await vendor('excalidraw/excalidraw.production.min');
  const lib = window.ExcalidrawLib;
  const svg = await lib.exportToSvg({
    elements: lib.restoreElements(scene.elements.filter(e => !e.isDeleted), null),
    files: scene.files || {},
    appState: { exportBackground: true, viewBackgroundColor: scene.appState?.viewBackgroundColor || '#fff' },
  });
  return svgImage(new XMLSerializer().serializeToString(svg), 'Excalidraw scene');
}

function markdown(text, base) {
  const doc = element('div');
  doc.className = 'doc';
  const template = element('template');
  template.innerHTML = purify.sanitize(md.parse(text), {
    USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'button'], FORBID_ATTR: ['style', 'srcset'],
    ALLOW_DATA_ATTR: false,
  });
  for (const el of template.content.querySelectorAll('a[href],img[src],video[src],audio[src],source[src]')) {
    const attr = el.tagName === 'A' ? 'href' : 'src';
    const value = el.getAttribute(attr).trim();
    if (value.startsWith('#')) continue;
    if (!/^([a-z][a-z0-9+.-]*:|\/)/i.test(value)) {
      const url = new URL(value, location.origin + base);
      if (!url.href.startsWith(location.origin + base)) { el.removeAttribute(attr); continue; }
      el.setAttribute(attr, url.href);
    }
    if (attr === 'href') { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    if (el.tagName !== 'IMG') continue;
    const ext = value.split(/[?#]/)[0].split('.').pop();
    const tag = /^(mp4|mov|webm|m4v)$/i.test(ext) ? 'video' : /^(mp3|m4a|wav|ogg|oga|opus|aac|flac)$/i.test(ext) ? 'audio' : '';
    if (tag) el.replaceWith(player(tag, el.getAttribute(attr)));
  }
  doc.append(template.content);
  for (const code of doc.querySelectorAll('pre > code')) {
    const pre = code.parentNode;
    const lang = code.className.match(/language-([\w+-]+)/)?.[1];
    const text = code.textContent;
    pre.prepend(copyButton(text));
    const enhance = lang === 'mermaid' ? diagram(pre, text) : highlight(code, lang);
    enhance.catch(() => {}); // The escaped source is already a usable fallback.
  }
  return doc;
}

async function table(text, delimiter) {
  await vendor('papaparse.min');
  const table = element('table');
  const { data, errors } = window.Papa.parse(text, { delimiter, skipEmptyLines: true, preview: 2002 });
  if (errors.length) throw new Error('Could not parse the table. Download the original to inspect it.');
  let cells = 0;
  for (const row of data) {
    if ((cells += row.length) > 30000 || table.rows.length === 2001) {
      table.createCaption().textContent = 'Preview limited. Download for all rows.';
      break;
    }
    const tr = table.insertRow();
    for (const field of row) tr.append(element(tr.rowIndex ? 'td' : 'th', field));
  }
  return table;
}

function source(text, kind, ext) {
  const content = element('div');
  const tools = element('div');
  tools.className = 'tools';
  const wrap = element('button', 'Wrap');
  const pre = element('pre');
  pre.className = 'txt';
  wrap.onclick = () => wrap.setAttribute('aria-pressed', pre.classList.toggle('wrapped'));
  tools.append(wrap, copyButton(text));
  const code = element('code', text);
  pre.append(code);
  content.append(tools, pre);
  const aliases = { jsonl: 'json', ndjson: 'json', patch: 'diff', jsx: 'js', cjs: 'js', tsx: 'ts' };
  if (kind !== 'text') highlight(code, aliases[ext] || ext).catch(() => {});
  return content;
}

function player(tag, src) {
  const media = element(tag);
  media.controls = true;
  media.playsInline = true;
  media.preload = 'metadata';
  media.src = src;
  return media;
}

export function dispose(host) {
  host.controller?.abort();
  for (const media of host.querySelectorAll('audio,video')) media.pause();
}

export async function showFile(host, p) {
  const url = '/pane/' + p.id + '/raw';
  const ext = p.path.split('.').pop().toLowerCase();
  const { scrollTop, scrollLeft } = host;
  dispose(host);
  host.controller = new AbortController();
  const { signal } = host.controller;
  const note = element('p', 'Loading…');
  note.className = 'pnote';
  note.setAttribute('role', 'status');
  host.replaceChildren(note);
  function fail(message) {
    if (signal.aborted) return;
    note.textContent = message + ' ';
    const link = element('a', 'Download file');
    link.download = p.path.split('/').pop();
    link.href = url;
    note.append(link);
    host.replaceChildren(note);
  }
  try {
    if (p.kind === 'binary') return fail('No inline preview for this file type.');
    if (p.kind === 'pdf') return await pdf(host, url, signal, Number(host.dataset.page), p.path.split('/').pop());
    let content;
    if (p.kind === 'audio' || p.kind === 'video') {
      content = player(p.kind, url);
      content.onerror = () => fail('Cannot play this file in this browser.');
    } else if (p.kind === 'image') {
      content = picture(url, p.title);
      await content.decode();
    } else {
      const response = await fetch(url, { cache: 'no-store', signal });
      if (!response.ok) { note.textContent = response.status === 404 ? 'The file is gone from disk.' : 'Cannot read this file.'; return; }
      if (Number(response.headers.get('content-length')) > 5 * 1024 * 1024) {
        await response.body.cancel();
        return fail('Text preview limited to 5 MiB.');
      }
      const text = await response.text();
      if (text.includes('\0')) return fail('Binary file.');
      if (!text) { note.textContent = 'Empty file.'; return; }
      if (p.kind === 'md') content = markdown(text, '/pane/' + p.id + '/f/');
      else if (p.kind === 'drawing') content = await drawing(text);
      else if (p.kind === 'table') content = await table(text, ext === 'tsv' ? '\t' : ',');
      else content = source(text, p.kind, ext);
    }
    if (signal.aborted) return;
    host.replaceChildren(content);
    host.scrollTo(scrollLeft, scrollTop);
    host.dataset.loaded = '1';
  } catch {
    fail('Could not preview this file.');
  }
}
