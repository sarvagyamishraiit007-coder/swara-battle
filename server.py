"""SwaraBattle Local Server & Optional Sarvam AI (Indus) Proxy.

Runs with Python 3 standard library only (zero pip dependencies required).
- Without SARVAM_API_KEY: serves the static web app in Browser Voice Engine mode.
- With SARVAM_API_KEY in .env or environment: enables Saaras STT, Bulbul TTS, and Sarvam 105B.
"""

from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
import urllib.error
import urllib.request
import uuid

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def load_env_file(env_path: str) -> None:
    """Load key=value pairs from a local .env file without overriding existing env vars."""
    if not os.path.isfile(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


load_env_file(os.path.join(BASE_DIR, ".env"))


def get_sarvam_key() -> str:
    return os.environ.get("SARVAM_API_KEY", "").strip()


def sarvam_json_request(url: str, payload: dict, api_key: str) -> dict:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "api-subscription-key": api_key,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def parse_multipart(content_type: str, body: bytes) -> dict:
    """Parse multipart/form-data cleanly in Python 3.12+ without deprecated cgi module."""
    raw = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8") + body
    msg = BytesParser(policy=email_policy).parsebytes(raw)
    parts = {}
    if msg.is_multipart():
        for part in msg.iter_parts():
            name = part.get_param("name", header="content-disposition")
            if not name:
                continue
            filename = part.get_filename()
            payload = part.get_payload(decode=True) or b""
            parts[name] = {
                "filename": filename,
                "content_type": part.get_content_type(),
                "data": payload,
            }
    return parts


def build_multipart_body(fields: dict, file_field: tuple) -> tuple:
    """Build multipart/form-data payload for Sarvam STT upload."""
    boundary = uuid.uuid4().hex
    chunks = []
    for key, val in fields.items():
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(f'Content-Disposition: form-data; name="{key}"\r\n\r\n{val}\r\n'.encode("utf-8"))

    field_name, filename, content_type, file_bytes = file_field
    chunks.append(f"--{boundary}\r\n".encode("utf-8"))
    chunks.append(
        f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
    )
    chunks.append(file_bytes)
    chunks.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


class SwaraHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, status: int, data: dict) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/api/health":
            self.send_json(200, {"ok": True, "sarvam_connected": bool(get_sarvam_key())})
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = self.path.split("?")[0]
        api_key = get_sarvam_key()
        if not api_key:
            self.send_json(400, {"error": "SARVAM_API_KEY is not configured in .env"})
            return

        try:
            if path == "/api/tts":
                self.handle_tts(api_key)
            elif path == "/api/stt":
                self.handle_stt(api_key)
            elif path == "/api/generate":
                self.handle_generate(api_key)
            else:
                self.send_json(404, {"error": "Unknown endpoint"})
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="replace")
            self.send_json(err.code, {"error": f"Sarvam API error: {err_body}"})
        except Exception as exc:
            self.send_json(500, {"error": str(exc)})

    def handle_tts(self, api_key: str) -> None:
        data = self.read_json_body()
        payload = {
            "text": str(data.get("text", ""))[:2400],
            "language_code": data.get("language_code", "hi-IN"),
            "model": "bulbul:v4-flash",
            "speaker": data.get("speaker", "shubh"),
            "speech_sample_rate": 22050,
            "enable_preprocessing": True,
        }
        resp = sarvam_json_request("https://api.sarvam.ai/text-to-speech", payload, api_key)
        audios = resp.get("audios") or []
        audio_b64 = audios[0] if audios else resp.get("audio", "")
        self.send_json(200, {"audio_base64": audio_b64})

    def handle_stt(self, api_key: str) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)
        parts = parse_multipart(self.headers.get("Content-Type", ""), body)
        file_part = parts.get("file")
        if not file_part:
            self.send_json(400, {"error": "Missing audio file"})
            return

        lang_code = "hi-IN"
        if "language_code" in parts:
            lang_code = parts["language_code"]["data"].decode("utf-8", errors="ignore").strip() or "hi-IN"

        mp_body, mp_ct = build_multipart_body(
            fields={"model": "saaras:v4", "mode": "verbatim", "language_code": lang_code},
            file_field=(
                "file",
                file_part["filename"] or "recording.webm",
                file_part["content_type"] or "audio/webm",
                file_part["data"],
            ),
        )
        req = urllib.request.Request(
            "https://api.sarvam.ai/speech-to-text",
            data=mp_body,
            headers={
                "Content-Type": mp_ct,
                "api-subscription-key": api_key,
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = json.loads(resp.read().decode("utf-8"))
        self.send_json(200, {"transcript": result.get("transcript", ""), "raw": result})

    def handle_generate(self, api_key: str) -> None:
        data = self.read_json_body()
        language = data.get("language", "Hindi")
        topic = data.get("topic", "Techfest IIT Bombay")
        difficulty = data.get("difficulty", "Medium")

        prompt = (
            f"Create 1 original {difficulty}-difficulty tongue twister in {language} about '{topic}' "
            "that tests Indian Swaram/Swaraha (vowel length & tricky consonants). "
            'Return ONLY valid JSON with keys: "script", "romanized", "meaning", "swaraFocus".'
        )
        payload = {
            "model": "sarvam-105b",
            "messages": [
                {"role": "system", "content": "You are an Indian linguistics & tongue-twister creator. Output strict JSON only."},
                {"role": "user", "content": prompt},
            ],
            "temperature": 0.7,
            "max_tokens": 350,
        }
        resp = sarvam_json_request("https://api.sarvam.ai/v2/chat/completions", payload, api_key)
        content = resp["choices"][0]["message"]["content"]
        match = re.search(r"\{.*\}", content, re.DOTALL)
        twister = json.loads(match.group(0) if match else content)
        self.send_json(200, {"twister": twister})


def run_server(port: int = 8000) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), SwaraHandler)
    mode = "Indus / Sarvam AI Live" if get_sarvam_key() else "Browser Voice Engine (Free Public Mode)"
    print(f"SwaraBattle running at http://127.0.0.1:{port} [{mode}]")
    server.serve_forever()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    run_server(port)
