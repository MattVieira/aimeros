// CodeMirror 6 for the file editor (features/viewers/editor.js). Built once into ../codemirror.js by build.sh;
// nothing is bundled at runtime.
export { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, highlightSpecialChars, dropCursor, rectangularSelection, crosshairCursor } from '@codemirror/view';
export { EditorState, Compartment, Transaction } from '@codemirror/state';
export { history, defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands';
export { searchKeymap, highlightSelectionMatches, openSearchPanel, closeSearchPanel, search } from '@codemirror/search';
export { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
export { syntaxHighlighting, HighlightStyle, indentOnInput, bracketMatching, foldGutter, foldKeymap, indentUnit, StreamLanguage } from '@codemirror/language';
export { tags } from '@lezer/highlight';
import { StreamLanguage } from '@codemirror/language';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
import { sql } from '@codemirror/lang-sql';
import { yaml } from '@codemirror/lang-yaml';
import { rust } from '@codemirror/lang-rust';
import { go } from '@codemirror/lang-go';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { php } from '@codemirror/lang-php';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { perl } from '@codemirror/legacy-modes/mode/perl';
import { r } from '@codemirror/legacy-modes/mode/r';
import { swift } from '@codemirror/legacy-modes/mode/swift';
import { kotlin, scala, csharp, objectiveC } from '@codemirror/legacy-modes/mode/clike';
import { diff } from '@codemirror/legacy-modes/mode/diff';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { sCSS, less } from '@codemirror/legacy-modes/mode/css';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';

const legacy = (mode) => () => StreamLanguage.define(mode);
const LANGS = {
  js: () => javascript(), mjs: () => javascript(), cjs: () => javascript(), jsx: () => javascript({ jsx: true }),
  ts: () => javascript({ typescript: true }), tsx: () => javascript({ jsx: true, typescript: true }),
  py: () => python(), html: () => html(), htm: () => html(), css: () => css(),
  json: () => json(), jsonl: () => json(), ndjson: () => json(), map: () => json(), excalidraw: () => json(),
  md: () => markdown(), markdown: () => markdown(), xml: () => xml(), svg: () => xml(),
  sql: () => sql(), yml: () => yaml(), yaml: () => yaml(), rs: () => rust(), go: () => go(), java: () => java(),
  c: () => cpp(), h: () => cpp(), cpp: () => cpp(), hpp: () => cpp(), cc: () => cpp(), php: () => php(),
  sh: legacy(shell), bash: legacy(shell), zsh: legacy(shell), toml: legacy(toml), rb: legacy(ruby), lua: legacy(lua),
  pl: legacy(perl), r: legacy(r), swift: legacy(swift), kt: legacy(kotlin), scala: legacy(scala), cs: legacy(csharp),
  m: legacy(objectiveC), diff: legacy(diff), patch: legacy(diff), ini: legacy(properties), env: legacy(properties),
  properties: legacy(properties), dockerfile: legacy(dockerFile), scss: legacy(sCSS), less: legacy(less), ps1: legacy(powerShell),
};
// The language support for a file name, or null for plain text.
export function languageFor(name) {
  const base = String(name).split('/').pop().toLowerCase();
  const ext = base === 'dockerfile' ? 'dockerfile' : base.startsWith('.env') ? 'env' : base.includes('.') ? base.split('.').pop() : '';
  return LANGS[ext] ? LANGS[ext]() : null;
}
