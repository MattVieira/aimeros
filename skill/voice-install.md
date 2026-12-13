# Install a missing local voice service

Use this only when discovery in [voice-setup.md](voice-setup.md) finds no reusable service. The examples expose small HTTP adapters on loopback. Each first launch downloads model weights. Check free disk space and the host's Python and GPU support first. Use a fresh directory per service and a free port. The commands below assume Linux with a user systemd session and Python 3.11.

## Dictation

[SYSTRAN faster-whisper](https://github.com/SYSTRAN/faster-whisper) runs multilingual Whisper on CPU or GPU. This example uses the small model on CPU.

```sh
mkdir -p "$HOME/.local/share/aimeros-voice/stt"
cd "$HOME/.local/share/aimeros-voice/stt"
python3.11 -m venv .venv
.venv/bin/pip install fastapi uvicorn python-multipart faster-whisper
cat > app.py <<'PY'
from fastapi import FastAPI, Form, UploadFile
from faster_whisper import WhisperModel

app = FastAPI()
model = WhisperModel("small", device="cpu", compute_type="int8")

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/transcribe")
def transcribe(file: UploadFile, language: str | None = Form(None)):
    segments, _ = model.transcribe(file.file, language=language)
    return {"text": "".join(s.text for s in segments).strip()}
PY
unit=aimeros-stt
port=8878
```

Continue to **Start the service** before installing another engine.

## Read aloud

[OpenBMB VoxCPM](https://github.com/OpenBMB/VoxCPM) generates speech. Check the [deployment guide](https://voxcpm.readthedocs.io/) for compatible hardware and runtimes. The Python example assumes a CUDA-capable host and provides one generated default voice. For named voices, use a server with a voice library that exposes the two endpoints below.

```sh
mkdir -p "$HOME/.local/share/aimeros-voice/tts"
cd "$HOME/.local/share/aimeros-voice/tts"
python3.11 -m venv .venv
.venv/bin/pip install fastapi uvicorn voxcpm soundfile
cat > app.py <<'PY'
from io import BytesIO
import soundfile as sf
from fastapi import FastAPI, Response
from voxcpm import VoxCPM

app = FastAPI()
model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)

@app.get("/v1/voices")
def voices():
    return {"voices": [{"id": "default", "name": "Default"}]}

@app.post("/v1/audio/speech")
def speech(body: dict):
    params = body.get("params", {})
    samples = model.generate(text=body["input"], cfg_value=params.get("cfg_value", 2),
                             inference_timesteps=params.get("inference_timesteps", 14))
    audio = BytesIO()
    sf.write(audio, samples, model.tts_model.sample_rate, format="WAV")
    return Response(audio.getvalue(), media_type="audio/wav")
PY
unit=aimeros-tts
port=8883
```

## Start the service

In the same shell and directory, confirm `$unit` and `$port` and check for an existing unit before writing a new one. On hosts without systemd, use the same ExecStart command with the host's process manager.

```sh
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/$unit.service" <<UNIT
[Unit]
Description=Local speech service $unit
[Service]
WorkingDirectory=$PWD
ExecStart=$PWD/.venv/bin/uvicorn app:app --host 127.0.0.1 --port $port
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now "$unit.service"
journalctl --user -u "$unit.service" -n 30 --no-pager
```

Wait for model loading to finish. Return to [voice-setup.md](voice-setup.md) and check the HTTP probes before saving settings.
