# aimeros

![aimeros: Atalanta at full draw](docs/brand/full-draw/cover.png)

Say "Aimer-OS". A simple harness for working with AI agents, opinionated about one thing: **one space, one aim.**

aimeros is a window onto [herdr](https://herdr.dev): its spaces, terminals, and the agents running in them. Each herdr space is one aim, the problem you're focused on. The conversation runs on one side, and the panes you watch sit on the other: a status page, a plan, any file or link. Agents can open, switch and close those panes alongside you.

The rest of your process lives in your repos, like how leads, workers or a chief of staff behave. aimeros doesn't care which.

Open a space at `/` to set its aim, pick a theme and switch between chat and the live terminal. Panes stay with the space as you move between conversations. From a herdr terminal, run `bin/aimeros pane open README.md` to show this file in that space, or `bin/aimeros --skill` for the CLI manual. See the [build spec](docs/spec/README.md) and [vision](docs/vision/index.html).

## Run it

You need Node 22.9 or newer and [herdr-core](https://github.com/herdrdev/herdr-core), which puts `hc` on your PATH:

```sh
curl -fsSL https://releases.herdr.dev/core/install.sh | sh
```

Then:

```sh
git clone <this repo> aimeros && cd aimeros
npm install && npm start
```

Open http://127.0.0.1:7330.

On Linux `npm install` compiles node-pty, so it needs python3, make and g++.

## Configure

It listens on loopback by default. To change that, copy `.env.example` to `.env` and edit it:

```sh
AIMEROS_HOST=127.0.0.1
AIMEROS_PORT=7330
```

Set `AIMEROS_HOST` to your Tailscale IP to reach it from your phone. `.env.example` lists the other variables.

Configure dictation and spoken replies in **Settings → Voice**, globally or for one space. Empty service URLs turn them off. The [voice setup guide](skill/voice-setup.md) covers local Whisper and VoxCPM services and the CLI. Microphone access requires HTTPS or localhost. On Tailscale, `tailscale serve` gives you HTTPS.
