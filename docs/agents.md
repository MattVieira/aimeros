# aimeros for agents

aimeros is the window the user watches you in. Your terminal sits in a space. The space shows your conversation on the left and its panes on the right, under one aim line. You have three tools: `say`, panes, and the aim line.

## Say: a message the user reads first

```sh
aimeros say "Blocked: which staging bucket?"
```

It shows up highlighted in your chat view in aimeros, and the user can pin it. Use it for what they need from you or you need from them: a decision you want, a result, a blocker. One or two sentences. It posts to your own terminal, `$HC_TERMINAL_ID`. Pass `--to <terminal>` to post into another one. It prints `said to <terminal>`.

## Panes: a file or a page beside the conversation

Open a pane when the user will read or watch something longer than a message: a status page they should watch while you work, a plan they will approve, a result they will read.

```sh
aimeros pane open docs/status.html                 # prints the pane id, e.g. p3k9x2
aimeros pane open https://example.com --title "Example" --background
aimeros pane list                                  # <id>  <kind>  <title>  <path or url>, * marks the active one
aimeros pane switch plan.md                        # by id or by title; prints "switched to <id>"
aimeros pane close plan.md                         # by id or by title; prints "closed <id>"
```

- **What opens.** A path on this machine, relative to your cwd or absolute, or an `http(s)://` URL. Markdown is rendered. HTML runs live with the files beside it, so a page can load its own CSS, scripts and images by relative path. An image shows as the image, any other file as text.
- **A file pane follows its file.** aimeros reloads the pane each time the file changes on disk. For a status page, open it once and keep rewriting the file.
- **Opening the same target again** switches to the pane that is already open and prints its id. Run `pane open` freely.
- **Panes belong to the space.** They stay open across conversations and after you finish, so the next agent in the space sees them in `pane list`. Close a pane when its content is done with.
- **`--background`** opens the pane and leaves the user looking at what they had. Use it for anything they did not just ask to see. Without it the new pane becomes the active one.
- **`--title`** names the pane's handle. The default is the file name, or the URL's host and path.
- **Two panes with the same title** make a title ambiguous: the error lists their ids, and you pick one by id.
- **A site that refuses framing** shows as a card with an "Open in browser" link. For your own output, open the file.

## The aim line: what the space is for

```sh
aimeros space aim set "Export 50k images in under 30 s"
aimeros space aim                                  # prints the line
aimeros space aim clear
aimeros space show                                 # name, aim, id, folder, then tabs and panes
```

The aim is one sentence that states what the space is for, the outcome that ends the work. The user sees it above every conversation in the space and under the space's name in the sidebar. Set it when you start a problem in a space that has none, and set it again when the problem changes. aimeros stores one line of at most 200 characters, and `set` prints the line as stored.

`space show` lists each conversation as `<terminal>  <agent or shell>  <status>  <title>`, children indented under their parent, then the panes in `pane list` format.

## Which space

Every `pane` and `space` command acts on the space your terminal sits in. aimeros finds it from `$HC_TERMINAL_ID`, and a child agent started with `hc run` lands in its parent's space. To act on another space, pass `--space <id or name>` or set `$AIMEROS_SPACE`. A name matches with or without its leading emoji.

## Output and exit codes

- stdout holds the answer, one fact per line. `--json` on any `pane` or `space` command prints the server's reply as JSON.
- An empty answer prints nothing to stdout and a note to stderr: `no panes open`, `no aim set`.
- Exit 0 is done. Exit 1 means the server refused, with its reason on stderr. Exit 2 is a usage error: `no space: run inside herdr or pass --space` tells you to add `--space`.
- The server is `$AIMEROS_URL`, by default `http://127.0.0.1:7330`.

## The skill

`aimeros skill install` writes `~/.claude/skills/aimeros/SKILL.md`, a short pointer that sends an agent to this manual. `--dir <skills dir>` writes it under another skills folder. It prints the file it wrote.
