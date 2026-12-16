"""Cicero local voice service: Kokoro on 127.0.0.1 only.

POST /v1/audio/speech {"input": str, "voice": str, "speed": float} -> audio/wav
GET  /v1/audio/voices -> {"voices": [...]}
"""
import io, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import soundfile as sf
from kokoro_onnx import Kokoro

HOST, PORT = "127.0.0.1", int(os.environ.get("CICERO_KOKORO_PORT", "8880"))
HERE = os.path.dirname(os.path.abspath(__file__))
MAX_CHARS = 4000
LANG = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "j": "ja", "p": "pt-br", "z": "cmn"}
ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}

kokoro = Kokoro(os.path.join(HERE, "kokoro-v1.0.onnx"), os.path.join(HERE, "voices-v1.0.bin"))
VOICES = sorted(kokoro.get_voices())
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def _allowed(self):
        # Refuse DNS-rebinding and web pages: only local hosts, and no browser origin other than Obsidian.
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in ALLOWED_HOSTS and origin in (None, "app://obsidian.md")

    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._allowed():
            return self._send(403, b'{"error":"forbidden"}')
        if self.path == "/v1/audio/voices":
            return self._send(200, json.dumps({"voices": VOICES}).encode())
        self._send(404, b'{"error":"not found"}')

    def do_POST(self):
        if not self._allowed():
            return self._send(403, b'{"error":"forbidden"}')
        if self.path != "/v1/audio/speech":
            return self._send(404, b'{"error":"not found"}')
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 64_000:
                raise ValueError("request too large")
            req = json.loads(self.rfile.read(length))
            text, voice = str(req["input"]), str(req["voice"])
            speed = min(2.0, max(0.5, float(req.get("speed", 1.0))))
            if not text.strip() or len(text) > MAX_CHARS or voice not in VOICES:
                raise ValueError("invalid input or voice")
            with lock:
                audio, sr = kokoro.create(text, voice=voice, speed=speed, lang=LANG.get(voice[0], "en-us"))
            buf = io.BytesIO()
            sf.write(buf, audio, sr, format="WAV", subtype="PCM_16")
            self._send(200, buf.getvalue(), "audio/wav")
        except Exception as exc:  # noqa: BLE001
            self._send(400, json.dumps({"error": str(exc)}).encode())

    def log_message(self, *_):
        pass  # never log note text


if __name__ == "__main__":
    print(f"Cicero local voices on http://{HOST}:{PORT} ({len(VOICES)} voices)", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
