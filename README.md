# aimeros

![aimeros: Atalanta at full draw](docs/brand/full-draw/cover.png)

Say "Aimer-OS". A simple harness for working with AI agents, opinionated about one thing: **one space, one aim.**

aimeros is a window onto [herdr](https://herdr.dev): its spaces, terminals, and the agents running in them. Each herdr space is one aim, the problem you're focused on. The conversation runs on one side, and the panes you watch sit on the other: a status page, a plan, any file or link. Agents can open, switch and close those panes alongside you.

The rest of your process lives in your repos, like how leads, workers or a chief of staff behave. aimeros doesn't care which.

That is where it's going, and [docs/vision](docs/vision/index.html) has the whole picture. Today it lists your herdr terminals and gives each one a chat view and a live terminal. Spaces, aims and panes aren't built yet.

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

Dictation is optional. It needs a Whisper server at `AIMEROS_WHISPER`, and browsers only hand over the microphone on HTTPS or localhost. On Tailscale, `tailscale serve` gives you HTTPS.
