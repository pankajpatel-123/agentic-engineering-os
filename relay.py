import json
import os
import re
import socket
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REF = "https://github.com/mckinsey/agents-at-scale-ark/tree/main/ark/api/extensions/query/v1/ref"
NAME = re.compile(r"[a-z0-9][a-z0-9.-]{0,251}[a-z0-9]")
SLOT = threading.BoundedSemaphore(4)


def paths(name):
    if not isinstance(name, str) or not NAME.fullmatch(name):
        raise ValueError("Invalid query name")
    directory = Path("/tmp") / name
    return directory, directory / "request", directory / "reply"


def exchange():
    directory, request, reply = paths(sys.argv[2])
    for _ in range(100):
        if request.is_file():
            break
        time.sleep(0.1)
    with (directory / "claimed").open("x"):
        print(request.read_text(), flush=True)
        line = sys.stdin.buffer.readline(131073)
        if not line or len(line) > 131072:
            line = b'{"error":"Local Codex client disconnected"}'
        tmp = directory / "result"
        tmp.write_bytes(line)
        os.replace(tmp, reply)


def dispatch(handler, name, text):
    directory, request, reply = paths(name)
    if not SLOT.acquire(blocking=False):
        return {"error": "Personal executor busy"}
    try:
        directory.mkdir(mode=0o700)
    except OSError:
        SLOT.release()
        return {"error": "Duplicate or unavailable query"}
    try:
        tmp = directory / "message"
        tmp.write_text(json.dumps({"name": name, "input": text}))
        os.replace(tmp, request)
        start = time.monotonic()
        handler.connection.setblocking(False)
        while time.monotonic() - start < 290:
            if reply.exists():
                return json.loads(reply.read_bytes())
            if time.monotonic() - start > 20 and not (directory / "claimed").exists():
                return {"error": "Open the personal dashboard on port 3275 and submit again"}
            try:
                if not handler.connection.recv(1, socket.MSG_PEEK):
                    return {"error": "Query cancelled"}
            except BlockingIOError:
                pass
            time.sleep(0.15)
        return {"error": "Personal executor timeout"}
    finally:
        handler.connection.setblocking(True)
        for child in directory.iterdir():
            child.unlink(missing_ok=True)
        directory.rmdir()
        SLOT.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(10)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 131072:
                return self.send_error(413)
            rpc = json.loads(self.rfile.read(length))
            message = rpc["params"]["message"]
            ref = message["metadata"][REF]
            if rpc["method"] != "message/send" or ref["namespace"] != "default":
                return self.send_error(403)
            text = message["parts"][0]["text"]
            if not isinstance(text, str) or not text or len(text) > 24000:
                return self.send_error(400)
            response = dispatch(self, ref["name"], text)
            data = {"jsonrpc": "2.0", "id": rpc["id"]}
            if "error" in response:
                data["error"] = {"code": -32000, "message": response["error"]}
            else:
                data["result"] = {
                    "kind": "message",
                    "messageId": str(uuid.uuid4()),
                    "role": "agent",
                    "parts": [{"kind": "text", "text": response["answer"]}],
                }
        except (ValueError, KeyError, IndexError, TypeError):
            return self.send_error(400)
        encoded = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == "__main__":
    if sys.argv[1] == "exchange":
        exchange()
    else:
        ThreadingHTTPServer(("", 8080), Handler).serve_forever()
