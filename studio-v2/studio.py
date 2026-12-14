"""LiveCanvas 2 | local web shell. Projects stay in the browser."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from threading import Lock
import json
from analysis_data import analyze_public, public_model, Problem
import mcp_tasks, documents, agent5a, planner
import handoff

import argparse, socket, webbrowser, urllib.request

busy = Lock()

BASE = Path(__file__).resolve().parent
PORT = 8766
URL = f"http://127.0.0.1:{PORT}/"
ASSETS = {"/"+n: BASE / n for n in ("planning.js","index.html","style.css","app.js","sky.js","math.js","data.js","prompt.txt","intake.js")}
ASSETS["/"] = ASSETS["/index.html"]
ASSETS["/katex.mjs"] = BASE / "katex.mjs"
ASSETS["/LiveCanvas.ico"] = BASE / "LiveCanvas.ico"
for name in ("OrbitControls.js","three.module.min.js","three.core.min.js","LICENSE"):
    ASSETS["/vendor/"+name] = BASE.parent / "frontend/vendor/three" / name
for name in ("A.png","B.png","C.png","result.json","single.json"):
    ASSETS["/sample/"+name] = BASE.parent / "output/playwright/astudio" / name
MIME = {".ico":"image/x-icon",".mjs":"text/javascript",".js":"text/javascript",".png":"image/png",".json":"application/json",".html":"text/html",".css":"text/css"}

class StudioServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can silently bind over another live instance.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        if self.path not in ("/agent/plan","/agent/models","/agent/ask","/document","/mcp/auto","/mcp/wait","/mcp/start","/mcp/check","/mcp/cancel","/mcp/task","/mcp/node","/mcp/submit","/analysis/ready","/analysis/start","/analysis/check","/analysis/cancel","/analysis/public"):
            return self.send_error(404)
        if (self.headers.get("Host") != f"127.0.0.1:{PORT}" or
                self.headers.get("Origin") != URL.rstrip("/") or
                self.headers.get("Content-Type") != "application/json"):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return self.send_error(400)
        if not 0 < size <= 32 * 1024**2:
            return self.send_error(413)
        holds = False
        try:
            self.connection.settimeout(20)
            data = json.loads(self.rfile.read(size))
            if self.path == "/agent/models":
                result = agent5a.models()
            elif self.path == "/document":
                result = documents.read_document(data)
            elif self.path.startswith("/mcp/"):
                result = mcp_tasks.handle(self.path[5:], data)
            elif self.path == "/analysis/ready":
                result = {"mcp":True, "model":public_model(), "agent":mcp_tasks.agent_state()}
            elif self.path == "/analysis/start":
                result = handoff.create(data)
            elif self.path in ("/analysis/check","/analysis/cancel"):
                if not isinstance(data.get("key"), str):
                    raise ValueError()
                result = (handoff.cancel if self.path.endswith("/cancel") else handoff.check)(data["key"])
            else:
                holds = busy.acquire(False)
                if not holds:
                    raise Problem("busy", "已有实时分析正在运行。", 429)
                if self.path == "/agent/plan":
                    result = planner.plan(data)
                elif self.path == "/agent/ask":
                    result = agent5a.ask(data)
                else:
                    result = analyze_public(data["items"], data["model"])
            status = 200
        except Problem as e:
            status, result = e.status, {"error":str(e), "code":e.code}
        except (ValueError, TypeError, KeyError, AttributeError):
            status, result = 400, {"error":"资料格式不正确或超出限制，请减少资料后重试"}
        except (OSError, RuntimeError, RecursionError):
            status, result = 500, {"error":"本地处理失败，请检查临时目录和文件权限。"}
        finally:
            if holds:
                busy.release()
        blob = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(blob)))
        self.end_headers()
        self.wfile.write(blob)

    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            self.send_error(403); return
        f = ASSETS.get(urlsplit(self.path).path)
        if not f or not f.is_file():
            self.send_error(404); return
        blob = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", MIME.get(f.suffix,"text/plain")+"; charset=utf-8")
        self.send_header("Content-Length",str(len(blob)))
        self.send_header("X-LiveCanvas", "studio-v2")
        self.send_header("X-LiveCanvas-Analysis", "6")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Cross-Origin-Resource-Policy","same-origin")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Security-Policy","default-src 'self'; script-src 'self' 'nonce-lcstudio'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(blob)

if __name__ == "__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--serve",action="store_true")
    args=ap.parse_args()
    try:
        server=StudioServer(("127.0.0.1",PORT),Handler)
    except OSError:
        with urllib.request.urlopen(URL,timeout=2) as res:
            if res.headers.get("X-LiveCanvas")!="studio-v2": raise
        if not args.serve: webbrowser.open(URL)
    else:
        print("LiveCanvas Studio:",URL,flush=True)
        if not args.serve: webbrowser.open(URL)
        server.serve_forever()
