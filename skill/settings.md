# Voice settings and inheritance

`aimeros settings get` shows effective settings for the current terminal. Use `--space <name or id>` for a particular space, or `--global` for defaults shared by all spaces. Outside a terminal with no space selected, the default is global. Check `aimeros space show --json` for the raw `voice` override.

```sh
aimeros settings get --global voice
aimeros settings get voice.tts.voice
aimeros voice status
aimeros settings set --space Research voice.tts.voice "$voice_id"
aimeros settings set --global voice.stt.language pt voice.tts.params.cfg_value 2 voice.tts.params.inference_timesteps 14
```

Choose `voice_id` from the status response's `tts.voices`. Each write changes only the named fields. Other fields continue to inherit future global changes. Values persist in aimeros state and update connected clients.

- `voice.stt.url` and `voice.tts.url` take HTTP(S) service URLs. Use an empty string (`''`) to turn either off. Read [voice-setup.md](voice-setup.md) to discover and verify endpoints.
- `voice.stt.language` accepts a language code like `pt` or `null` for automatic detection. `voice.tts.voice null` delegates voice choice to the engine.
- `voice.tts.params.cfg_value` is numeric. `voice.tts.params.inference_timesteps` is a positive integer.
- `aimeros settings set --space Research voice null` clears **all** voice overrides in that space. Use it when the user wants the full global configuration back.
