# Local voices (optional, Mac)

Cicero can use voices from a small voice service on your own computer. It runs [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (Apache 2.0), listens on `127.0.0.1:8880` only, and never logs or sends text anywhere. Cicero refuses any address that is not on this computer.

## Set up

```bash
mkdir -p ~/.local/share/cicero-kokoro && cd ~/.local/share/cicero-kokoro
uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python kokoro-onnx soundfile
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
cp /path/to/obsidian-cicero/tools/local-voices/server.py .
.venv/bin/python server.py
```

Then turn on **Local voices** in Cicero settings and choose a voice under **Local voices**. About 350 MB on disk.

## Limits

- Desktop only. iPhone and iPad keep using Apple voices.
- Highlighting follows sentences, not words.
- English (UK and US), Spanish, French, Italian, Portuguese, Hindi, Japanese and Chinese. No Swedish.
- The first sentence takes about a second to start. Cicero prepares the next sentences while one is playing.
