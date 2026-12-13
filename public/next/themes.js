// Colour-only themes. The window takes the current space's theme (its own, or the global one), and every
// space row in the sidebar is drawn in its own, so colour says where you are. Every entry has the same keys.
export const THEMES = {
  aimeros: { name: 'Aimeros', bg: '#111216', bg2: '#0c0d10', s1: '#1a1b21', s2: '#23252d', s3: '#2c2f39', fg: '#ececf1', fg2: '#a6a9b6', fg3: '#6e717d', acc: '#8b9bff', ink: '#0d0f1a', ok: '#4ade80', warn: '#fbbf24', bad: '#f87171' },
  dracula: { name: 'Dracula', bg: '#282a36', bg2: '#21222c', s1: '#303241', s2: '#3a3c4e', s3: '#44475a', fg: '#f8f8f2', fg2: '#c3c6d6', fg3: '#7f8bb5', acc: '#bd93f9', ink: '#1b1c25', ok: '#50fa7b', warn: '#ffb86c', bad: '#ff5555' },
  nord: { name: 'Nord', bg: '#2e3440', bg2: '#272c36', s1: '#353c4a', s2: '#3b4252', s3: '#4c566a', fg: '#eceff4', fg2: '#c5cddb', fg3: '#8591a8', acc: '#88c0d0', ink: '#1f242d', ok: '#a3be8c', warn: '#ebcb8b', bad: '#bf616a' },
  'tokyo-night': { name: 'Tokyo Night', bg: '#1a1b26', bg2: '#16161e', s1: '#1f2335', s2: '#24283b', s3: '#343a55', fg: '#c0caf5', fg2: '#a9b1d6', fg3: '#636da6', acc: '#7aa2f7', ink: '#15161e', ok: '#9ece6a', warn: '#e0af68', bad: '#f7768e' },
  'catppuccin-mocha': { name: 'Catppuccin Mocha', bg: '#1e1e2e', bg2: '#181825', s1: '#26273a', s2: '#313244', s3: '#45475a', fg: '#cdd6f4', fg2: '#a6adc8', fg3: '#7f849c', acc: '#f5c2e7', ink: '#1e1e2e', ok: '#a6e3a1', warn: '#f9e2af', bad: '#f38ba8' },
  'gruvbox-dark': { name: 'Gruvbox Dark', bg: '#282828', bg2: '#1d2021', s1: '#32302f', s2: '#3c3836', s3: '#504945', fg: '#ebdbb2', fg2: '#d5c4a1', fg3: '#928374', acc: '#fe8019', ink: '#1d2021', ok: '#b8bb26', warn: '#fabd2f', bad: '#fb4934' },
  'one-dark': { name: 'One Dark', bg: '#282c34', bg2: '#21252b', s1: '#2c313a', s2: '#353b45', s3: '#3e4451', fg: '#dcdfe4', fg2: '#abb2bf', fg3: '#737a88', acc: '#61afef', ink: '#1b1f25', ok: '#98c379', warn: '#e5c07b', bad: '#e06c75' },
  monokai: { name: 'Monokai', bg: '#272822', bg2: '#1e1f1c', s1: '#2f302a', s2: '#3e3d32', s3: '#49483e', fg: '#f8f8f2', fg2: '#cfcfc2', fg3: '#8f8b76', acc: '#66d9ef', ink: '#1e1f1c', ok: '#a6e22e', warn: '#e6db74', bad: '#f92672' },
  'solarized-dark': { name: 'Solarized Dark', bg: '#002b36', bg2: '#00212b', s1: '#073642', s2: '#0b4554', s3: '#1b5868', fg: '#eee8d5', fg2: '#93a1a1', fg3: '#657b83', acc: '#2aa198', ink: '#002b36', ok: '#859900', warn: '#b58900', bad: '#dc322f' },
  'solarized-light': { name: 'Solarized Light', light: 1, bg: '#fdf6e3', bg2: '#f4edd9', s1: '#eee8d5', s2: '#e6dfca', s3: '#d6ceb7', fg: '#073642', fg2: '#586e75', fg3: '#8a9a9c', acc: '#268bd2', ink: '#ffffff', ok: '#859900', warn: '#b58900', bad: '#dc322f' },
  'github-light': { name: 'GitHub Light', light: 1, bg: '#ffffff', bg2: '#f6f8fa', s1: '#f3f5f7', s2: '#eaeef2', s3: '#d0d7de', fg: '#1f2328', fg2: '#59636e', fg3: '#8c959f', acc: '#0969da', ink: '#ffffff', ok: '#1a7f37', warn: '#9a6700', bad: '#d1242f' },
};

const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// Every colour token the stylesheets read, as one inline style: on :root it themes the window, on a row that row.
// A key the table does not have falls back to the default theme, so a stale stored key never leaves the page bare.
export const themeVars = (k) => { const t = THEMES[k] || THEMES.aimeros, l = t.light; return `--bg:${t.bg};--bg-2:${t.bg2};--surface:${t.s1};--surface-2:${t.s2};--surface-3:${t.s3};--fg:${t.fg};--fg-2:${t.fg2};--fg-3:${t.fg3};--hi:${l ? '#000' : '#fff'};--acc:${t.acc};--acc-ink:${t.ink};--acc-soft:${rgba(t.acc, 0.14)};--acc-line:${rgba(t.acc, 0.45)};--ok:${t.ok};--warn:${t.warn};--bad:${t.bad};--brand:${l ? '#996114' : '#f3bf60'};--line:${l ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.07)'};--line-2:${l ? 'rgba(0,0,0,.17)' : 'rgba(255,255,255,.12)'};color-scheme:${l ? 'light' : 'dark'}`; };
