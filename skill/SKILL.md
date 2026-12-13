---
name: aimeros
description: Use inside aimeros to set up voice, fix dictation or spoken replies, change global or space settings, show a file or page beside chat, set a space aim, or highlight a message for the user.
---

# aimeros

The user watches your terminal in a space with conversations, an aim and shared panes. Run `aimeros space show` for context. Commands target your terminal's space by default. Pass `--space <name or id>` for another.

- **Set up voice for the user** or troubleshoot the microphone or speech. Follow [voice-setup.md](voice-setup.md) through the round trip, even when settings start empty.
- **Change settings** or choose a different voice in one space. Read [settings.md](settings.md).
- **Show a file, page or live status** with `aimeros pane open <path-or-url>`. Read [panes.md](panes.md) for placement, switching and closing.
- **State the outcome** with `aimeros space aim set "…"` when the space needs an aim or its purpose changes.
- **Highlight a decision, result or blocker** with `aimeros say "…"`. Keep it to one or two sentences.

Run `aimeros --skill` for the manual or `aimeros --help` for syntax.
