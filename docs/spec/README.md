# aimeros: the build spec

What aimeros becomes when layout A is built for real. Product first, then how the code is cut.

- [contracts.md](contracts.md) holds the shapes every build task shares: state, routes, client API, CLI, test helpers, build rules. Read it before writing code.
- [tasks.md](tasks.md) is the work, cut into 11 cards.
- The look is settled: `design/split-view/a/` plus `design/split-view/shared/` (live at https://radiant-realm-7ajb.here.now/). The mockup is canned data. This spec says what feeds it.

## 1. The model

A space is one problem. herdr owns the space and what runs in it. aimeros adds three things to it: an aim line, panes, a theme.

| Thing | Owner | Where it lives | aimeros can |
|---|---|---|---|
| Space: name, order, folder | herdr | hc doc `herdr-app`, `spaces[]` | rename, reorder, create |
| Tab: name, order | herdr | `spaces[].tabs[]` in the same doc | rename, reorder, create, close |
| Terminal: status, title, parent | herdr | `terminal.list` | read, send, attach |
| Conversation | herdr | a terminal, shown as chat when an agent runs in it | rename (see below) |
| Aim line | aimeros | `state.jsonl` | set, clear |
| Panes and the active pane | aimeros | `state.jsonl` | open, switch, close, rename, reorder |
| Theme, global and per space | aimeros | `state.jsonl` | set |
| Divider, hidden panes, maximized side | the browser | `localStorage` | set |

What recon found, since none of it is documented by herdr:

- The Herdr app keeps its spaces and tabs in one hc document named `herdr-app`. The shape is `{spaces: [{id, name, folder, tabs: [{id, name, root: {id, type: "row", children: [{id, type: "block", content: {terminal: "t7"} | {mod, props}, size?}]}}]}]}`. Writes are compare-and-set on a version (`doc.set` fails with `kind: "conflict"`), and `events.subscribe {docs: ["herdr-app"]}` announces every change.
- Each terminal in a tab carries the labels `herdr.space` and `herdr.tab`. A terminal an agent starts with `hc run` gets `parent` set and inherits no labels. So a terminal's space is its own `herdr.space` label, or its nearest ancestor's.
- Ovis already adds tabs to that document from outside the Herdr app (tab ids `ovis-<uuid>`), and the app accepts them. aimeros does the same with `am-<uuid>`.

A conversation is a terminal. Parent and child come from `terminal.parent` and nothing else. Sub-agents that live inside one Claude Code transcript are part of that conversation's chat, as today.

Titles. A tab's title is `tabs[].name`. When that is empty, the title falls back to the terminal's name, then its title, then the agent kind. Renaming a tab writes `tabs[].name`. A child conversation has no tab, so renaming it writes the label `aimeros.title` on its terminal. Both live in herdr.

## 2. Screens

### Desktop

```
┌──────────────┬────────────────────────────────┬─┬──────────────────────────────┐
│ aimeros   +  │ [● lead][○ shell][● bench] +  ⤢│ │ [status][plan.md][PR #482] +⊟⤢│
│ SPACES       │ ◎ Export 50k images in < 30 s   │ │ exporter/docs/aim/status.html │
│ 📦 Export    │                                 │d│ ┌──────────────────────────┐ │
│   ● lead     │   chat, or the live terminal,   │i│ │                          │ │
│     ● fetch  │   of the active tab             │v│ │   the active pane        │ │
│     ○ bench  │                                 │i│ │                          │ │
│ ⌨️ Review     │                                 │d│ │                          │ │
│ 🌙 Soak      │ ┌─────────────────────────────┐ │e│ │                          │ │
│              │ │ Message…          📎 🎤  ↑ │ │r│ └──────────────────────────┘ │
│ ⚙ Settings   │ └─────────────────────────────┘ │ │                              │
└──────────────┴────────────────────────────────┴─┴──────────────────────────────┘
   sidebar          left: herdr tabs                    right: panes
```

- **Sidebar.** Every space, each row drawn in its own theme, with its aim line under the name. The current space is open and shows its conversations as a tree: tab terminals in tab order, children indented under their parent. Terminals in no space sit in "Other terminals" at the bottom. Settings is in the foot.
- **Left half.** A strip with one handle per herdr tab of the space, then the aim line, then the active tab's terminal as chat or as a live terminal. The toggle, the composer, the mic, attachments and the model chip are today's, unchanged. `+` opens a new tab in the same space: Shell, Claude or Codex, started in the space's folder.
- **Right half.** A strip with one handle per pane, an address line (source, reload, open in browser), and the active pane.
- **Divider.** Drag to resize. Double-click to reset.

A child conversation has no handle in the tab strip. Pick it in the sidebar tree and the left half shows it, with its root tab's handle marked and "child of …" under the title.

### Layout modes

| Mode | What you see | How |
|---|---|---|
| split | sidebar, left, divider, right | default |
| panes hidden | sidebar, left | `⊟` in the pane strip. A "Panes (3)" button appears in the left header and brings them back |
| left maximized | left only, no sidebar | `⤢` in the left header. It becomes restore |
| right maximized | right only, no sidebar | `⤢` in the pane strip. It becomes restore |

Restore returns to what was there before, hidden panes included. The mode and the divider position are per browser, so the phone and the desk do not fight.

### Phone

Layout A's phone cut, one column:

- The header has the drawer button and the chat/panes switch with the pane count.
- The drawer is the sidebar.
- Under the header sits one row of chips. In chat it holds the space's tabs. In panes it holds the panes.
- A pane you open yourself takes you to it. A pane an agent opens does not: the count on the switch pulses and you stay where you are.

### Settings

One sheet. Theme only, colour only. A "Global" and "This space" switch, then a grid of themes: the mockup's eleven and at least five more of the well-known ones. "Same as global" clears a space's theme. The window takes the current space's theme, and the terminal's colours follow it.

### Rename and reorder

- Rename: double-click a name. On touch, hold until it lifts, then let go. Any text, emoji included. Enter saves, Esc cancels.
- Reorder: drag. On touch, hold until it lifts, then drag.
- Renameable: space, tab, child conversation, pane, aim line. Reorderable: spaces, tabs, panes.
- A toast says where it went: "Saved to herdr" or "Saved in aimeros".

## 3. Panes

A pane belongs to the space. Switching conversations leaves the panes alone.

| Target | Kind | Shown as |
|---|---|---|
| `*.md` on this machine | `md` | rendered markdown, re-rendered when the file changes |
| `*.html` on this machine | `html` | live in a sandboxed iframe, with its sibling files, reloaded when the file changes |
| an image file | `image` | the image |
| any other file | `text` | plain text |
| `http(s)://…` | `url` | an iframe, or the fallback card |

here.now pages and board artifacts need no kind of their own. A here.now page is a URL. A board artifact is a file on this machine.

- **Framing check.** When a URL pane opens, the server fetches the URL and reads `X-Frame-Options` and the CSP `frame-ancestors`. A site that refuses framing gets the fallback card: favicon, title, the reason, "Open in browser", "Copy link". An `http://` URL under an `https://` aimeros gets the card too, since the browser would block it.
- **Kept alive.** Each pane gets one DOM node the first time you look at it, and keeps it until it closes. Switching panes or spaces hides nodes and never moves or rebuilds them, so a page keeps its scroll and its state.
- **Sandbox.** File panes are served with `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups`, and every write route rejects requests that carry a foreign `Origin`. A page in a pane cannot send keys to a terminal. Its origin is opaque, so a pane file answers a request with `Origin: null` with `Access-Control-Allow-Origin: null`: the page can `fetch()` files in its own folder. `/api` never answers CORS.
- **Add a pane.** `+` opens a picker: paste a URL, or pick a markdown or HTML file from the space's folder.

## 4. The agent interface

Agents drive the panes with the same freedom you have.

```sh
aimeros pane open docs/status.html          # prints the pane id; relative paths resolve from the cwd
aimeros pane open https://example.com --title "Example" --background
aimeros pane list
aimeros pane switch plan.md                  # by id or by title
aimeros pane close plan.md
aimeros space aim set "Export 50k images in under 30 s"
aimeros space aim                            # print it
aimeros space show                           # name, aim, tabs, panes
aimeros say "Blocked: which staging bucket?" # exists today
aimeros --skill                              # the manual, for agents
```

- **Which space.** `--space <id|name>` wins. Otherwise the CLI sends `$HC_TERMINAL_ID` and the server finds the space from the labels, walking up `parent`. A child agent lands in its lead's space without being told.
- **Skill.** `skill/SKILL.md` is a short pointer an agent installs with `aimeros skill install`. It says when to reach for aimeros and to run `aimeros --skill`, which prints the manual. The manual lives in one file, `docs/agents.md`.
- **Live.** The server pushes the whole state to every open window on each change, over the `/live` WebSocket it already has. An agent's `pane open` shows up in under a second, with a toast naming the terminal that did it.

## 5. How it is built

Node, no framework, no build step, same as today. The server gains four modules and a route folder. The client is a new page of ES modules beside the old one.

```
server.js               boots; today's routes stay where they are
lib/store.js            aimeros state: state.jsonl, folded in memory
lib/herdr.js            the herdr-app doc: read, compare-and-set, change events
lib/model.js            herdr doc + terminals + store → the state the UI renders
lib/routes/*.js         one file per feature, loaded at boot
public/next/            the new UI: index.html, core.js, features/*.js, css/*.css
bin/aimeros             the CLI
skill/SKILL.md          the agent skill
test/*.test.js          unit and HTTP tests
test/e2e/*.e2e.js       real-browser tests
```

Each feature owns its own route file, its own client module, its own stylesheet and its own tests. That is what lets six cards run at once without touching the same file.

## 6. Migration

The captain uses today's app all day, and a push to master lands in the checkout the live service runs from. Two facts shape the plan. The running process serves `public/*` from disk on every request, so an edit to `public/app.js` is live the moment it is pushed. And a crash or a reboot starts whatever `server.js` master holds.

1. **Until cutover, today's UI is frozen.** Nobody edits `public/index.html`, `public/app.js`, `public/app.css`, `public/manifest.json` or `public/logo/`. Today's routes in `server.js` keep their behaviour. Master always boots and serves today's UI at `/`.
2. **The new UI grows at `/next/`** in `public/next/`, on new routes.
3. **A preview service** runs master on port 7331 with its own state dir (`~/.local/state/aimeros-next`), on the tailnet at `:10001`. Workers restart it after each push. The live service is never restarted before cutover.
4. **Cutover** is the last card: `/` serves the new UI, today's UI moves to `/classic`, old `#/t/<terminal>` links land on the right space and tab, the preview's `state.jsonl` moves to the real state dir, and `aimeros.service` restarts once, on the lieutenant's go.

## 7. Tests

- **Unit**, `npm test`: `node --test` over `test/*.test.js`. Pure functions (the store's fold, the model builder, the framing verdict, CLI argument parsing) and HTTP tests against a real server on a scratch hc core.
- **Browser**, `npm run e2e`: `playwright-core` driving the installed Chrome against the same scratch setup, one file per feature. Every feature card adds at least one.
- **Scratch core.** `HC_SESSION` plus three `XDG_*` dirs give a private herdr-core that starts on first use and never sees the captain's terminals. `test/helpers/core.js` wraps it. No test touches the real core.

## 8. Decisions the captain did not make

Each is the cheapest reading of what he said. Any of them can be reversed in one card.

1. **Child conversations stay out of the tab strip.** The strip is herdr's tabs. Children show in the sidebar tree and open in the left half from there.
2. **Renaming a child conversation writes the label `aimeros.title`** on its terminal. herdr has no rename for a terminal, and a label is state that lives in herdr.
3. **A tab shows its first terminal.** Other blocks in a herdr tab (a second terminal, a markdown-viewer mod) are not drawn. A tab with no terminal is listed, greyed.
4. **"Hide the panes" and "maximize left" are two things.** Hiding keeps the sidebar. Maximizing takes the whole window.
5. **Layout modes and the divider are per browser,** not shared state.
6. **An agent opening a pane never changes your layout.** With panes hidden, the "Panes" button pulses. On the phone you stay in chat.
7. **here.now and board artifacts are not a pane kind.** They are a URL and a file.
8. **New space and close tab are in.** He asked for new tabs. A `+` for spaces is in the mockup, and a tab you can open you should be able to close. Closing kills the terminal, so it asks first.
9. **A preview on :7331 until cutover,** instead of restarting the live service after each card.
10. **aimeros writes the Herdr app's own document.** The format is undocumented. All writes go through `lib/herdr.js`, keep every field they do not understand, and refuse a document that has no `spaces` array.

## 9. Not in this build

- A proxy for `localhost` dev servers. From the phone, a pane pointing at `http://127.0.0.1:3000` gets the fallback card.
- Opening a link from the chat as a pane.
- Terminals on other machines.
- Drawing a herdr tab's split layout or its mods.
