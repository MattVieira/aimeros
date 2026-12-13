# aimeros build: the cards

Eleven cards. Each section below from its `## T…` heading to the next is one brief, written to be pasted into a worker card as it stands. The spec is [README.md](README.md) and the shared shapes are [contracts.md](contracts.md).

## Order

| Wave | Cards | Why they can run together |
|---|---|---|
| 1 | T1 | everything stands on it |
| 2 | T2, T3, T4 | T2 is client only, T3 and T4 each own one route file |
| 3 | T5, T6, T7, T8, T9, T10 | one client module, one stylesheet and one test file each; T5 is the CLI |
| 4 | T11 | flips the switch, needs all of it |

| Card | What | Needs | Owns |
|---|---|---|---|
| T1 | server skeleton: store, herdr doc, model, route loader, state routes, preview service | | `lib/store.js`, `lib/herdr.js`, `lib/model.js`, `lib/routes.js`, `lib/routes/state.js`, `lib/routes/next.js`, `server.js`, `test/helpers/core.js` |
| T2 | client shell in layout A, sidebar, gestures, browser test harness | T1 | `public/next/` (frame, core, sidebar, stubs), `test/e2e/harness.js` |
| T3 | herdr writes: spaces, tabs, conversation titles | T1 | `lib/routes/herdr.js` |
| T4 | panes on the server: open, switch, close, file serving, framing check | T1 | `lib/routes/panes.js`, `lib/frame.js` |
| T5 | CLI and skill | T1, T4 | `bin/aimeros`, `lib/cli.js`, `skill/`, `docs/agents.md` |
| T6 | left half: chat and terminal | T2 | `public/next/features/chat.js`, `css/chat.css` |
| T7 | tab strip and sidebar edits | T2, T3 | `features/tabs.js`, `features/sidebar.js`, `css/tabs.css` |
| T8 | panes in the browser | T2, T4 | `features/panes.js`, `css/panes.css` |
| T9 | aim line, settings, themes | T2 | `features/aim.js`, `features/settings.js`, `themes.js`, `css/settings.css` |
| T10 | divider, hide panes, maximize and restore, phone switch | T2 | `features/layout.js`, `css/layout.css` |
| T11 | cutover and the end-to-end agent test | all | `server.js`, `README.md`, `deploy/`, `public/next/core.js`, `public/next/index.html` |

T1 is the largest card, closer to two hours than one. The rest are sized for one.

Two cards in a wave never own the same file. If a rebase conflicts anyway, the card that pushed second signals instead of resolving it by guess.

---

## T1 · Server skeleton

**Read first:** `docs/spec/README.md` §1, §5, §6 and all of `docs/spec/contracts.md`. The build rules there bind this card, and the shapes there are what you are building.

**Goal.** The server knows spaces. `GET /api/state` returns the state from contracts.md for the captain's real herdr, `/live` pushes it on every change, and a route folder exists that later cards drop files into. Today's UI and routes behave exactly as before.

**Owns.** `lib/store.js`, `lib/herdr.js`, `lib/model.js`, `lib/routes.js`, `lib/routes/state.js`, `lib/routes/next.js`, `server.js`, `public/next/index.html` (a placeholder), `package.json`, `package-lock.json`, `deploy/aimeros-next.service`, `test/helpers/core.js`, `test/store.test.js`, `test/herdr.test.js`, `test/model.test.js`, `test/state.test.js`.

**Build.**

1. `lib/store.js` as in contracts.md "Store", every op in the table, compaction included.
2. `lib/herdr.js` as in contracts.md "herdr". Give it its own `Hc` instance for the doc subscription: a subscribed `hc connect` line carries only notifications.
3. `lib/model.js`: `build({doc, terminals, state, says})` is a pure function that returns the state from contracts.md "The state". `spaceOf(address)` walks `parent`. Reuse `agentKind` from `lib/transcript.js` for `agent`.
4. `lib/routes.js`: the loader. It builds `ctx`, requires every file in `lib/routes/` in name order, applies the Origin guard, parses POST bodies, and exposes `handle(req, res, url)` that resolves true when a route answered.
5. `server.js`, the smallest edit that works: create the store, herdr and model; call `routes.handle` just before the final 404; send `{type: "state"}` on `/live` at connect and, debounced 80 ms, whenever the herdr doc, the terminal list or the store changes. Leave every existing route and message as it is.
6. `lib/routes/state.js`: the five T1 routes in the contracts.md route table. `lib/routes/next.js`: serve `public/next/**` at `/next/*` with `cache-control: no-cache`, the content type from the extension, and no path that escapes the folder. `/next` and `/next/` serve `index.html`.
7. `public/next/index.html`: one line that says "aimeros next". T2 replaces it.
8. `package.json`: `"test": "node --test 'test/*.test.js'"`, `"e2e": "node --test --test-concurrency=1 'test/e2e/*.e2e.js'"`, and `playwright-core` as a dev dependency.
9. `test/helpers/core.js` as in contracts.md "Tests". It picks a free port, starts `node server.js` as a child with the scratch env, and seeds the `herdr-app` doc and one `bash` terminal per tab with the `herdr.space` and `herdr.tab` labels.
10. `deploy/aimeros-next.service`: a copy of `deploy/aimeros.service` with `Environment=AIMEROS_PORT=7331` and `Environment=AIMEROS_STATE=%h/.local/state/aimeros-next`. After your push, install it to `~/.config/systemd/user/`, `systemctl --user daemon-reload`, `systemctl --user enable --now aimeros-next`, then `tailscale serve --bg --https=10001 http://127.0.0.1:7331`. If tailscale refuses, signal that and carry on.

**Tests.**

- `store.test.js`: `reduce` for every op; close picks the right neighbour; an unknown op changes nothing; reopen after writes gives the same state; compaction keeps the state.
- `herdr.test.js`, on a scratch core: `mutate` writes and bumps the version; a write that lands between its read and its set makes it retry and both edits survive; a field it does not know (`size`, a `mod` block) comes back untouched; a doc with no `spaces` array throws 409.
- `model.test.js`: a child terminal with no labels lands in its parent's space; a terminal in no space lands in `loose`; the title fallback order; `convs` is depth-first in tab order.
- `state.test.js`, over HTTP with `boot()`: `/api/state` lists the seeded spaces and tabs; `POST /api/space/aim` with `terminal` set to a seeded terminal sets that space's aim; a POST with `Origin: https://evil.example` gets 403; `/next/../server.js` is not served; the `/live` socket sends a `state` message after an aim change.

**Real-run proof.** With the preview up: `curl -s http://127.0.0.1:7331/api/state` lists the captain's real spaces with their tabs and conversations, and each `where` label in `hc ls` agrees with it. `curl -s http://127.0.0.1:7330/` still returns today's page, and `systemctl --user status aimeros` shows it was not restarted.

**Done when.** `npm test` passes, the proof holds, the preview is enabled, and `git diff origin/master -- public/index.html public/app.js public/app.css` is empty.

---

## T2 · Client shell and browser harness

**Read first:** `docs/spec/README.md` §2 and `docs/spec/contracts.md`: "Build rules", "The state", "The live socket", "Client", "Tests". The look is `design/split-view/a/index.html` with `design/split-view/shared/base.css` and `base.js`. Open https://radiant-realm-7ajb.here.now/ to see it move.

**Goal.** `/next/` shows layout A's frame on real data: the sidebar lists every space in its own theme with the current one's conversation tree, picking a space or a conversation updates the selection and the hash, and every slot from contracts.md exists for the wave-3 cards to fill. The browser test harness works.

**Owns.** `public/next/index.html`, `public/next/main.js`, `public/next/core.js`, `public/next/themes.js`, `public/next/css/shell.css`, `public/next/features/sidebar.js`, stub files `public/next/features/{tabs,chat,panes,aim,settings,layout}.js` and empty `public/next/css/{tabs,chat,panes,settings,layout}.css`, `test/e2e/harness.js`, `test/e2e/shell.e2e.js`.

**Build.**

1. `index.html`: layout A's markup with the slot ids from contracts.md "Client". The left half is, top to bottom, `#tabstrip`, a header row holding `#lhead` and `#lhead-tools`, `#aim`, `#lbody`. The right half is a strip row holding `#panestrip` and `#rtools`, then `#addr`, then `#view`. It links every stylesheet in `css/` and loads the vendor scripts and `main.js` with absolute URLs.
2. `css/shell.css`: the tokens, the frame, the sidebar, the space rows, the tree, toasts, sheets and the phone cut (drawer, header switch, one chip row) from `base.css`. Chat, tab-strip and pane styles belong to other cards.
3. `core.js`: `AM` exactly as in contracts.md. It owns the one `/live` socket, reconnects after 1.5 s, re-emits every message as `live`, and keeps `AM.state` and `AM.terminals` current. The selection lives in the hash, and the last conversation per space lives in `localStorage`. With no hash it selects the first space and its first conversation.
4. `themes.js`: the `THEMES` table and `themeVars` from `base.js`. `core.js` applies the effective theme to `:root` on every `state` and `select`, and emits `theme` with `{key, ...THEMES[key]}`.
5. The gestures from `base.js` (`startRename`, the press wiring for drag and hold), behind `AM.ui.rename.register` and `AM.ui.reorder.register`. Nothing registers yet. A registered `set` or `commit` returns a promise; on rejection the engine re-renders the old value.
6. `features/sidebar.js`: space rows in their own theme with the aim line and a blocked or working pill, the current space's conversation tree with indent by `depth`, status dots and `says` badges, "Other terminals" for `loose`, and the Settings button in the foot (it emits `settings.open`; T9 listens). Rows carry `data-rename` and `data-rid` so T7 can register on them.
7. Phone, under 900 px: the drawer opens from the header button and closes on pick; the chat/panes switch calls `AM.phone(mode)`, which sets `body[data-m]` and emits `phone`.
8. Each stub is `export function mount(AM) {}`.
9. `test/e2e/harness.js` as in contracts.md "Tests": `chromium.launch({channel: 'chrome', headless: true})` from `playwright-core`.

**Tests.** `shell.e2e.js`, desktop: both seeded spaces show; clicking the second selects it, changes the hash and shows its conversations; a reload restores it; a space whose theme was set through `POST /api/space/theme` has that theme's `--bg` on its row, and after you select it, on `:root`; a child terminal started with `t.hc` appears indented under its parent within 2 s. Phone viewport: the sidebar is off-screen, the header button brings it in, picking a space closes it.

**Real-run proof.** Push, `systemctl --user restart aimeros-next`, open http://127.0.0.1:7331/next/ in Chrome through playwright or the browser MCP, and screenshot it at 1440×900 and at 390×844: the captain's real spaces, each row in its theme, the current space's conversations nested the way `hc get <t>` reports `parent`.

**Done when.** `npm test` and `npm run e2e` pass, both screenshots are attached to the card, and every slot id from contracts.md is in the page.

---

## T3 · Herdr writes

**Read first:** `docs/spec/README.md` §1 and §8, and `docs/spec/contracts.md`: "Build rules", "herdr", "Routes", "Tests".

**Goal.** The eight T3 routes in the contracts.md route table work: rename, reorder and create spaces; create, rename, reorder and close tabs; rename a conversation. Every one writes to herdr through `herdr.mutate` or `terminal.label`, and the state push follows.

**Owns.** `lib/routes/herdr.js`, `test/herdr-routes.test.js`.

**Build.**

1. `space/rename`: a non-empty name, trimmed, at most 80 chars. `space/order`: `ids` must be exactly the current space ids, else 409.
2. `space/new`: `folder` must be an existing directory, else 400. The space id is `sp` plus 32 hex chars. It gets one shell tab, made the same way as `tab/new`.
3. `tab/new`: start the terminal and build the tab as contracts.md "herdr" says, with `argv` `[]` for `shell`, `["claude"]` or `["codex"]`. Append the tab inside one `mutate`. If the mutate fails, kill the terminal you started.
4. `tab/rename` writes `tabs[].name` and removes the `aimeros.title` label from the tab's terminal. `tab/order` takes exactly the current tab ids.
5. `tab/close`: `terminal.kill` on each terminal in the tab (a finished or missing terminal is fine), then remove the tab in a `mutate`. A space keeps at least one tab: closing the last one is a 409.
6. `conv/rename`: when the terminal is a tab's first terminal, do what `tab/rename` does. Otherwise set the label `aimeros.title`, and an empty title removes it.
7. After any change to a space's name or tab order, set the `where` label of each tab terminal to `<space name> / <position from 1>`, so `hc ls` and today's UI keep reading right.
8. End each route with `ctx.refresh()` and `ctx.act(…)`.

**Tests.** `herdr-routes.test.js`, over HTTP with `boot()`, checking both `t.get('/api/state')` and `doc.get` through `t.hc`: each route's happy path; a rename with emoji round-trips; a seeded tab that also holds a `mod` block and a `size` keeps both after a rename and a reorder; `tab/new` leaves a live terminal with the three labels and `terminal.get` shows `keep: true`; `tab/close` leaves the terminal finished and the tab gone; closing the last tab is 409; `order` with a missing id is 409; renaming a child conversation sets the label and its title in the state.

**Real-run proof.** Push and restart the preview. On the captain's real herdr: `curl -X POST http://127.0.0.1:7331/api/tab/new` in one space with `run: "shell"`, rename that tab to `am-proof`, see it in `curl :7331/api/state` and as `where` in `hc ls`, then `tab/close` it and see it gone from both. Rename nothing else.

**Done when.** `npm test` passes and the proof left the captain's `herdr-app` doc with the same spaces and tabs it had before, which you check by diffing `doc.get` before and after, ignoring `version`.

---

## T4 · Panes on the server

**Read first:** `docs/spec/README.md` §3 and `docs/spec/contracts.md`: "Build rules", "The state", "Store", "Routes", "The live socket", "Tests".

**Goal.** The nine T4 routes in the contracts.md route table work. An agent or a browser can open a file or a URL as a pane, the server serves the file safely, says whether a URL may be framed, and announces when a file changes.

**Owns.** `lib/routes/panes.js`, `lib/frame.js`, `test/panes.test.js`, `test/frame.test.js`.

**Build.**

1. `pane/open`. A `target` starting with `http://` or `https://` is a `url` pane, titled with its host plus path. Anything else must be an absolute path to an existing file, else 400; its kind comes from the extension (`.md` and `.markdown` are `md`, `.html` and `.htm` are `html`, png, jpg, jpeg, gif, webp, svg and avif are `image`, the rest `text`) and its title is the file name. The same path or URL already open in the space is not opened twice: switch to it unless `background`, and return `{id, existed: true}`. Ids are `p` plus six base-36 chars. `by` is `body.terminal` or `"user"`.
2. `pane/switch`, `close`, `rename`, `order`, `list`: thin wrappers over the store ops, with `pane` resolved as contracts.md says. Each ends with `ctx.act`.
3. `lib/frame.js`: `verdict(headers)` is pure and returns `{frameable, reason}`. Not frameable when `x-frame-options` is present, or when a `content-security-policy` has a `frame-ancestors` directive without `*`. `check(url)` does a GET with a 5 s timeout, follows redirects, reads the headers, aborts the body, and returns the verdict, or `{frameable: null, reason: <the error>}` when the fetch fails. After a `url` pane opens, run `check` in the background and store the result with a `pane.patch` op.
4. `GET /pane/<id>/raw` serves the pane's file. `GET /pane/<id>/f/<relpath>` serves a file under the pane file's folder; resolve with `realpath` and answer 403 for anything outside that folder. Both send `content-security-policy: sandbox allow-scripts allow-forms allow-popups`, `x-content-type-options: nosniff`, `cache-control: no-store`, and the content type from the extension (`md` as `text/plain; charset=utf-8`). An unknown pane id is 404.
5. Watching: for each open file pane, watch its folder with `fs.watch` and broadcast `{type: "pane.changed", space, id}`, debounced 150 ms, when that file changes. Start the watches at boot from the store, add on open, drop on close.
6. `GET /api/files`: the space's `folder`; `git ls-files -co --exclude-standard` there, kept to `.md` and `.html`, filtered by `q` as a case-insensitive substring, at most 200. Outside a git repo, walk three levels and skip `node_modules` and dot folders.

**Tests.** `frame.test.js`: `verdict` for `DENY`, `SAMEORIGIN`, `frame-ancestors 'none'`, `frame-ancestors *`, a CSP with no `frame-ancestors`, no headers. `panes.test.js`, over HTTP with `boot()`: open an md file, an html file and a URL, and see kinds and titles in the state; the same file twice returns `existed`; `background` leaves `active` alone; open with `terminal` set to a seeded terminal lands in that terminal's space with `by` set; switch and close by title; two panes with one title give 409; `/pane/<id>/f/../../etc/passwd` is 403; the raw response carries the sandbox header; a URL served by a local test server with `X-Frame-Options: DENY` ends with `frameable: false` in the state; writing to an open file produces `pane.changed` on `/live`; the state survives a server restart on the same state dir.

**Real-run proof.** Push and restart the preview. `curl -X POST http://127.0.0.1:7331/api/pane/open` with one real space id and `target` set to this repo's `README.md`, titled `am-proof`. See it in `/api/state`, fetch `/pane/<id>/raw`, open `https://github.com` in the background and read `frameable: false` from the state, then close both and see the space's panes back to what they were.

**Done when.** `npm test` passes and the proof holds.

---

## T5 · CLI and skill

**Read first:** `docs/spec/README.md` §4 and `docs/spec/contracts.md`: "Build rules", "Routes", "CLI", "Tests". Read `writing-for-agents` (the skill) before you write `docs/agents.md` and `skill/SKILL.md`.

**Goal.** An agent in a herdr terminal types `aimeros pane open docs/status.html` and the pane opens in its own space. The grammar in contracts.md "CLI" works in full, and an agent can learn it from `aimeros --skill`.

**Owns.** `bin/aimeros`, `lib/cli.js`, `skill/SKILL.md`, `docs/agents.md`, `test/cli.test.js`.

**Build.**

1. `lib/cli.js`: `parse(argv, env, cwd)` is pure and returns `{method, path, body}` or `{usage: message}`, or for local verbs `{local: "skill" | "install", …}`. `bin/aimeros` stays a thin shell around it: fetch, print, exit code.
2. `~/.local/bin/aimeros` is a symlink into the live checkout, so your push is what every agent on this machine runs within the second. `aimeros say` must work at every commit you push, against the old server on 7330.
3. The live server on 7330 has none of the new routes until cutover. A 404 from a new verb prints `aimeros: this server does not know panes yet (<url>)` and exits 1.
4. Output is one fact per line, built for an agent to read: `pane open` prints the pane id; `pane list` prints `<id>  <kind>  <title>  <path or url>` with `*` before the active one; `space show` prints the name, the aim, then tabs and panes. `--json` prints the server's reply.
5. `docs/agents.md` is the manual `aimeros --skill` prints. Keep what it says about `say`. Add when to open a pane (a status page the user should watch, a plan, a result they will read), that panes belong to the space and stay open across conversations, that `--background` opens one without taking the user's eyes, and the aim line as one sentence that states what the space is for. Write it as steps and facts an agent acts on, in the positive.
6. `skill/SKILL.md`: frontmatter `name: aimeros` and a description that names the triggers (showing the user a file, page or status beside the conversation; setting the space's aim; a message the user must read). The body says to run `aimeros --skill` and follow it. `aimeros skill install` copies it to `<dir>/aimeros/SKILL.md`.

**Tests.** `cli.test.js`: `parse` for every line of the grammar, for a relative path resolved against `cwd`, for `--space` and `$AIMEROS_SPACE` beating `$HC_TERMINAL_ID`, and for the no-space usage error. Then against `boot()`, running `bin/aimeros` as a child with `t.env` and `HC_TERMINAL_ID` set to a seeded terminal: `pane open` on a relative path prints an id and the state shows the pane in that terminal's space; `pane list` marks it active; `pane close` by title removes it; `space aim set` then `space aim` round-trips; `say` still posts; `skill install --dir <tmp>` writes the file; a verb against a server with no pane routes exits 1 with the message from step 3.

**Real-run proof.** Push and restart the preview. In a real herdr terminal of your own (`hc run --bg --name am-proof bash`, started from a terminal that sits in a space), `hc send am-proof "AIMEROS_URL=http://127.0.0.1:7331 aimeros pane open $PWD/README.md --title am-proof"`, then read the id from `hc read am-proof` and see the pane in that space in `curl :7331/api/state`, with `by` set to the terminal. Run `aimeros say "T5 proof" --to am-proof` with no `AIMEROS_URL` and see `said to am-proof`, which shows `say` still reaches the live server. Then close the pane with the CLI and `hc kill am-proof; hc rm am-proof`.

**Done when.** `npm test` passes, the proof holds, and `aimeros --skill` prints a manual that covers every verb in the grammar.

---

## T6 · Left half: chat and terminal

**Read first:** `docs/spec/README.md` §2 and `docs/spec/contracts.md`: "Build rules", "The live socket", "Client", "Tests". Your source is today's app: `public/app.js`, `public/index.html`, `public/app.css`. Read them whole before you move a line.

**Goal.** The left half of `/next/` shows the selected conversation exactly as today's app does: the chat with markdown, tool groups, pins and `say` messages, the composer with attachments, the mic and the model chip, and the live terminal with its key bar. Nothing about the chat is redesigned. It is moved.

**Owns.** `public/next/features/chat.js` (split it into more files under `public/next/features/chat/` if you like), `public/next/css/chat.css`, `test/e2e/chat.e2e.js`.

**Build.**

1. Copy, then adapt. Start `chat.js` as a copy of `public/app.js` and `chat.css` as a copy of the chat, composer, terminal, menu and sheet rules of `public/app.css`. Leave the originals untouched.
2. Build the DOM from your module: the header parts into `#lhead` (icon, title, sub-line, the chat/terminal toggle, the `⋯` menu), and the chat section, the terminal section, the SVG symbol sprite, `#menu` and `#sheet` into `#lbody` and `#overlays`. Keep today's element ids so the copied code finds them.
3. Replace what the shell now owns. Today's drawer list, `route()`, the home screen and the socket go. `cur` becomes `AM.sel` (`conv` is the terminal address, `mode` is chat or term), `terminals` becomes `AM.terminals`, incoming messages come from `AM.on('live')`, `watch` goes out through `AM.send`, and the toggle calls `AM.select({mode})`.
4. Re-run on `AM.on('select')`. With no conversation selected, show the empty state.
5. The sub-line under the title reads "child of <parent's title>" when the conversation has a `parent`.
6. The terminal takes its colours from `AM.on('theme')`: background, foreground and cursor from `bg2`, `fg` and `acc`, and the 16 ANSI colours from `ansi` when the theme has that key (T9 adds it), else today's. It refits through a `ResizeObserver` on its container, so the divider and the layout modes need no call into your code.
7. Keep the phone behaviour: the viewport-height handling for the keyboard, the key bar, the line input.

**Tests.** `chat.e2e.js`. Terminal: select a seeded tab in term mode, see a prompt, type `echo am-$((40+2))` and Enter, see `am-42`. Chat: post through `POST /api/say` to that terminal and see the highlighted message in chat mode; type in the composer and send, then find the text with `t.hc.call('terminal.read', …)`; attach a small png through the file input and see its chip. Selecting another tab swaps the chat and keeps the first tab's unsent draft when you come back. Phone viewport: chat mode shows the composer inside the viewport.

**Real-run proof.** Push, restart the preview, open http://127.0.0.1:7331/next/ and pick a real agent conversation: its transcript renders as it does at http://127.0.0.1:7330/ (screenshot both side by side at the same conversation), terminal mode shows that terminal's live screen, and the model chip opens its sheet. Send nothing to the captain's agents. The mic needs a person: say in your done report that it was not exercised.

**Done when.** `npm run e2e` passes, the two screenshots match message for message, and `git diff origin/master -- public/app.js public/index.html public/app.css` is empty.

---

## T7 · Tab strip and sidebar edits

**Read first:** `docs/spec/README.md` §2 and §8, and `docs/spec/contracts.md`: "Build rules", "The state", "Routes", "Client", "Tests". The handle's look is the mockup's `.tab` in `design/split-view/shared/base.css`.

**Goal.** The left half has herdr's tabs as a strip: pick one, open a new one in the same space, rename, reorder, close. In the sidebar, spaces rename and reorder, a new space can be made, and a child conversation renames. Everything saves to herdr through the T3 routes.

**Owns.** `public/next/features/tabs.js`, `public/next/css/tabs.css`, `public/next/features/sidebar.js` (T2 wrote it; you extend it), `test/e2e/tabs.e2e.js`.

**Build.**

1. `#tabstrip`: one handle per `space.tabs`, in order. A handle shows the agent icon with the status dot of the tab's terminal, the title of that conversation, its `says` badge, and a close button on the active one. A tab with no terminal is greyed and does nothing on click. The strip scrolls sideways and keeps the active handle in view.
2. The active handle is the tab whose terminal is the selected conversation, or the root ancestor of it when a child is selected. Clicking a handle calls `AM.select({conv: tab.terminal})`.
3. `+` at the end opens a small menu: Shell, Claude, Codex. It posts `/api/tab/new` and selects the new terminal when the next state arrives, in term mode for a shell.
4. Close asks first ("Close this tab? Its terminal ends."), then posts `/api/tab/close` and selects the neighbour.
5. Register with the gesture engine: rename `tab` → `/api/tab/rename`, reorder `tabs` → `/api/tab/order`, rename `space` → `/api/space/rename`, reorder `spaces` → `/api/space/order`, rename `conv` → `/api/conv/rename`. All toast "Saved to herdr". While a request is out, render the new value; on failure the engine puts the old one back.
6. The `+` in the sidebar head opens a sheet with a name and a folder (prefilled with the current space's folder) and posts `/api/space/new`, then selects the new space.
7. Under 900 px the strip is the chip row while `body[data-m="chat"]`: pills, the active one wider with its close button.

**Tests.** `tabs.e2e.js`, desktop: the strip shows the seeded tabs in order; clicking the second selects its terminal; `+` then Shell adds a handle and `doc.get` has the new tab with a live terminal; double-click, type `🚀 build`, Enter, and the doc has that name; dragging the third handle before the first changes the doc's order; close, confirm, and the tab and terminal are gone; selecting a child conversation in the sidebar marks its root tab's handle; renaming a space in the sidebar changes `spaces[].name` in the doc; dragging a space reorders the doc. Phone viewport: the chips show in chat mode and a tap selects.

**Real-run proof.** Push, restart the preview, open http://127.0.0.1:7331/next/. In one real space: `+` → Shell, rename the new tab to `am-proof`, check `hc ls` shows it under that space, drag it to the front and back to the end, then close it. Screenshot the strip with `am-proof` in it. Leave every other name and order as you found it.

**Done when.** `npm run e2e` passes and the proof left the captain's spaces and tabs as they were.

---

## T8 · Panes in the browser

**Read first:** `docs/spec/README.md` §2, §3 and §8, and `docs/spec/contracts.md`: "Build rules", "The state", "Routes", "The live socket", "Client", "Tests". The look and most of the code are in the mockup: `renderPanes`, `paneHTML`, `renderView`, `openAdder` in `design/split-view/shared/base.js`, and the `.tabbar`, `.tab`, `.addr`, `.view`, `.pane`, `.bcard`, `#adder` rules in `base.css`.

**Goal.** The right half works: a strip of the space's panes, the active one shown, each kind rendered, every pane kept alive when you switch, and the screen following along when an agent opens, switches or closes one.

**Owns.** `public/next/features/panes.js`, `public/next/css/panes.css`, `test/e2e/panes.e2e.js`.

**Build.**

1. `#panestrip`: one handle per pane with icon, title and close, plus `+`. Click posts `/api/pane/switch`, close posts `/api/pane/close`. Render from `AM.state` only, and render the click's result at once without waiting for the push.
2. `#view`: one node per pane id, made the first time that pane is active, kept until the pane leaves the state. Switching panes or spaces toggles a class. Reordering sets CSS `order`. A node is never moved or rebuilt, because moving an iframe reloads it.
3. Kinds. `md`: fetch `/pane/<id>/raw`, render with `marked` and `DOMPurify`, in the mockup's `.doc` style. `html`: `<iframe sandbox="allow-scripts allow-forms allow-popups" src="/pane/<id>/f/<file name>">`. `image`: an `<img>` on `/pane/<id>/raw`. `text`: a `<pre>`. `url`: an iframe with `referrerpolicy="no-referrer"` when `frameable` is true or null, the fallback card when it is false or when the URL is `http:` and the page is `https:`. When the state later turns `frameable` to false, swap that one node for the card.
4. `#addr`: the source (the path relative to the space's folder, or the URL without its scheme), reload, and "open in browser" (`/pane/<id>/raw` or the URL in a new tab).
5. On `pane.changed`: re-fetch and re-render an `md`, `text` or `image` pane keeping its scroll position, and reload an `html` iframe.
6. On `act` with `by` other than `"user"`: toast "<title of the conversation `by`> opened <pane title>", or switched to, or closed.
7. The picker on `+`: a URL field (Enter or paste opens it) and the files from `GET /api/files?space=&q=` with a filter box; a file already open is marked and picking it switches. It posts `/api/pane/open` with the space's `folder` joined to the relative path.
8. Register rename `pane` → `/api/pane/rename` and reorder `panes` → `/api/pane/order`, both toasting "Saved in aimeros".
9. Phone: the strip is the chip row while `body[data-m="panes"]`. A pane you open from the picker calls `AM.phone('panes')`. One an agent opens leaves the mode alone.
10. With no panes, the view says so and offers the picker.

**Tests.** `panes.e2e.js`, desktop. Open an md file through the API: a handle appears and the heading renders. Rewrite the file on disk: the new text shows within 2 s. Open an html file whose script counts clicks, click it three times, switch to the md pane and back: the count is still 3. Switch space and back: still 3. A local test server with `X-Frame-Options: DENY` gets the fallback card with a working "Open in browser" link; one without gets an iframe. An open posted with `terminal` set shows the toast. The picker lists a `docs/plan.md` the test wrote into `t.folder`, and opens it. Rename by double-click and reorder by drag both reach `/api/state`. A pane's page cannot write: from inside the html pane, `fetch('/api/space/aim', {method: 'POST', …})` leaves the aim unchanged. Phone viewport: picker-opened switches to panes, API-opened with `terminal` does not.

**Real-run proof.** Push, restart the preview, open http://127.0.0.1:7331/next/ on a real space. Open this repo's `docs/spec/README.md` from the picker and `https://radiant-realm-7ajb.here.now/` and `https://github.com/` by URL: markdown rendered, here.now framed, GitHub on the fallback card. Screenshot each, then close all three.

**Done when.** `npm run e2e` passes, the three screenshots are on the card, and the proof left the space's panes as they were.

---

## T9 · Aim line, settings, themes

**Read first:** `docs/spec/README.md` §2 and `docs/spec/contracts.md`: "Build rules", "The state", "Routes", "Client", "Tests". The mockup has all of it: `openSettings`, `drawSettings`, `setTheme` and the aim line in `design/split-view/shared/base.js`, with `.aimstrip`, `.aimline`, `#settings`, `.themes`, `.th` in `base.css` and `design/split-view/a/index.html`.

**Goal.** The aim line shows under the left header and edits in place. Settings picks a colour theme, global or for the current space, from at least sixteen, and the whole window, the sidebar rows and the terminal follow.

**Owns.** `public/next/features/aim.js`, `public/next/features/settings.js`, `public/next/themes.js` (T2 wrote it; you extend it), `public/next/css/settings.css`, `test/e2e/themes.e2e.js`.

**Build.**

1. `#aim`: the bullseye icon and the space's aim. With none it reads "Add an aim", dimmed, and a click starts the edit. Register rename `aim` → `POST /api/space/aim`, toasting "Saved in aimeros". Saving an empty line clears it.
2. Settings: a sheet in `#overlays`, opened on the `settings.open` event. A "Global" and "<space name>" switch, then the theme cards. In space scope the first card is "Same as global". A click posts `/api/theme` or `/api/space/theme` and the recolour shows behind the sheet at once.
3. `themes.js`: keep the eleven in the table and add at least five: Catppuccin Latte, Rosé Pine, Everforest Dark, Ayu Dark, GitHub Dark. Each needs every key the others have, from the theme's published palette. Body text on `bg` must reach a contrast ratio of 4.5.
4. The terminal: add `ansi`, an array of the theme's 16 ANSI colours, to every entry of the table. `core.js` emits the whole entry on `theme`, and T6's terminal reads `ansi` from it. If T6 has landed, check a themed terminal by eye.
5. On the phone the sheet rises from the bottom, as in the mockup.

**Tests.** `themes.e2e.js`. Click "Add an aim", type a line with an emoji, Enter: the line shows in `#aim` and under the space's name in the sidebar, and survives a reload. An aim set through `POST /api/space/aim` appears without a reload. Pick Dracula globally: `:root` has Dracula's `--bg`. Give the second space Nord: its sidebar row has Nord's `--bg` while the window keeps Dracula; select that space and the window turns Nord; "Same as global" returns it. Both survive a reload. A unit-style check in the same file walks the table: every theme has the same keys and passes the contrast floor.

**Real-run proof.** Push, restart the preview, open http://127.0.0.1:7331/next/. Give two real spaces different themes and screenshot the sidebar showing both rows in their colours, then the window in each. Set an aim on one space and screenshot it. The preview has its own state dir, so leave them: the captain will see them at cutover and can change them.

**Done when.** `npm run e2e` passes and the screenshots are on the card.

---

## T10 · Layout modes and the phone switch

**Read first:** `docs/spec/README.md` §2 ("Layout modes", "Phone") and §8, and `docs/spec/contracts.md`: "Build rules", "The live socket", "Client", "Tests". The divider is `dividers()` in `design/split-view/shared/base.js`.

**Goal.** On the desk you can drag the divider, hide the panes, maximize the left or the right half and restore. On the phone the header switch and its count behave as the spec says when an agent acts.

**Owns.** `public/next/features/layout.js`, `public/next/css/layout.css`, `test/e2e/layout.e2e.js`.

**Build.**

1. One state object in `localStorage` under `aimeros.layout`: `{split: 46, panes: true, max: null}`, where `max` is `null`, `"left"` or `"right"`. Apply it as `--split` on `:root` and the body classes `panes-off`, `max-left`, `max-right`. Emit `layout` on every change.
2. `#divider`: drag sets `split` between 26 and 72, double-click resets to 46. While dragging, put a transparent cover over `#view` so an iframe cannot swallow the pointer.
3. Buttons, appended from your module. In `#rtools`: hide panes, and maximize right. In `#lhead-tools`: maximize left, and, only while the panes are hidden, "Panes (n)" to bring them back. A maximize button turns into restore while its side is maximized.
4. `max-left` and `max-right` hide the sidebar, the divider and the other half. `panes-off` hides the divider and the right half and keeps the sidebar. Restore clears `max` and leaves `panes` as it was.
5. Hidden panes stay in the DOM (`display: none` on the half, nothing removed), so their state survives.
6. `Esc` restores from a maximized side when no sheet or field has focus.
7. On `act` of kind `pane.open` or `pane.switch` with `by` other than `"user"`: while the panes are hidden, pulse "Panes (n)"; on the phone in chat mode, pulse the count on the header switch. The layout itself does not change.
8. Under 900 px none of the desktop modes apply: ignore the stored state and hide your buttons.

**Tests.** `layout.e2e.js`, desktop, with two panes opened through the API. Drag the divider right by 200 px: the left half is wider, and still is after a reload. Hide panes: `#right` is not visible, the sidebar is, "Panes (2)" shows; click it and the right half is back. Maximize left: only the left half is visible; restore returns the sidebar and the right half. Hide panes, maximize left, restore: the panes are still hidden. Maximize right: only the right half; `Esc` restores. An html pane with a click counter keeps its count through hide, show, maximize and restore. An open posted with `terminal` set while the panes are hidden adds the pulse class and leaves them hidden. Phone viewport: your buttons are absent, and the same API open pulses the switch count while the mode stays chat.

**Real-run proof.** Push, restart the preview, open http://127.0.0.1:7331/next/ at 1440×900 and screenshot the four modes: split, panes hidden, left maximized, right maximized.

**Done when.** `npm run e2e` passes and the four screenshots are on the card.

---

## T11 · Cutover

**Read first:** `docs/spec/README.md` §6 and `docs/spec/contracts.md` in full. Every other card has landed. Run `npm test` and `npm run e2e` on master before you change anything, and signal if either is red.

**Goal.** aimeros at `/` is the new UI, on the captain's live service, with his state carried over and today's UI one click away. An agent in a real herdr terminal can drive the panes of the window he is looking at.

**Owns.** `server.js`, `lib/routes/next.js`, `public/next/core.js`, `public/next/index.html`, `README.md`, `.env.example`, `deploy/`, `test/e2e/agent.e2e.js`, `test/e2e/classic.e2e.js`. Step 1 may also touch any file under `public/next/`, `lib/` or `bin/` to fix a bug the chain test finds.

**Build.**

1. `test/e2e/agent.e2e.js`, the whole chain, written first: in a seeded `bash` tab, `hc send` the line `AIMEROS_URL=<t.url> node <repo>/bin/aimeros pane open <a seeded md file>`; the pane appears in the browser in that tab's space, with the toast; `aimeros pane switch`, `aimeros space aim set` and `aimeros pane close` sent the same way each show in the page. Fix what it finds in the owning file, and name each fix in your done report.
2. Routing: `/` serves `public/next/index.html`. `/classic` serves `public/index.html`. `/next/` keeps working. Add a "Classic view" link to `#sidefoot` in `index.html`.
3. Old links: when the hash is `#/t/<address>` or `#/t/<address>/<mode>`, `core.js` selects the space and conversation that hold that terminal and rewrites the hash.
4. `test/e2e/classic.e2e.js`: `/classic` lists the seeded terminals and opens one in terminal mode.
5. `README.md`: the "Today it lists your herdr terminals…" paragraph becomes what is built now: spaces, aims, panes, the CLI, with `docs/spec/README.md` linked.
6. Before the restart, signal the lieutenant with: tests green, the exact commands of step 7, and that the captain's open aimeros pages will reconnect after about two seconds. Wait for the go.
7. On the go, in this order: `systemctl --user disable --now aimeros-next`; `cp ~/.local/state/aimeros-next/state.jsonl ~/.local/state/aimeros/state.jsonl` (the target must not exist; if it does, signal instead); `tailscale serve --https=10001 off`; `rm ~/.config/systemd/user/aimeros-next.service` and `git rm deploy/aimeros-next.service`; `systemctl --user restart aimeros`.
8. Rollback, which you write into your done report and do not run: `git revert` of your routing commit, push, `systemctl --user restart aimeros`. Today's UI files were never edited, so that is the whole of it.

**Tests.** The two e2e files above, plus the full `npm test` and `npm run e2e`.

**Real-run proof.** After the restart: `systemctl --user status aimeros` is active; https://host.tailnet.ts.net:10000/ shows the new UI with the themes and aims from the preview; `/classic` shows today's UI; `#/t/<a real address>` lands on that conversation. Then, from a real terminal of your own in a space (`hc run --bg --name am-proof bash`), send `aimeros pane open <repo>/docs/spec/README.md --title am-proof` and screenshot the live window showing the pane and the toast. Close the pane, kill and remove `am-proof`.

**Done when.** The proof holds, the screenshot is on the card, and your done report carries the rollback commands and says that the skill is not installed for the captain's agents yet: `aimeros skill install` is his call.
