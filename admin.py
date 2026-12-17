#!/usr/bin/env python3
"""Локальный сервер сайта + API конструктора кейсов.

Запуск:   python tools/admin.py            (порт 8000)
          python tools/admin.py 8080       (другой порт)

Сайт:         http://localhost:8000/
Конструктор:  http://localhost:8000/admin/

Сервер слушает только 127.0.0.1 — он для локальной работы, не для продакшена.
"""
from __future__ import annotations

import importlib
import json
import re
import sys
import webbrowser
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build  # noqa: E402

ROOT = build.ROOT
CASES_DIR = ROOT / "content" / "cases"
IMG_DIR = ROOT / "assets" / "img" / "cases"
SLUG_RE = build.SLUG_RE
ALLOWED_EXT = {".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg"}
MAX_UPLOAD = 25 * 1024 * 1024

def fresh_build() -> list[str]:
    """Пересобрать сайт, перечитав tools/build.py (правки сборки работают без перезапуска сервера)."""
    importlib.reload(build)
    return build.build()

def safe_filename(name: str) -> str:
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", stem).strip("-").lower() or "image"
    return f"{stem[:60]}.{ext.lower()}" if ext else stem[:60]

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):  # тише в консоли
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        # как на хостинге: несуществующие страницы показывают 404.html
        page = ROOT / "404.html"
        if code == HTTPStatus.NOT_FOUND and page.exists() and not self.path.startswith("/api/"):
            body = page.read_bytes()
            self.send_response(code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)

    def send_json(self, data, status=HTTPStatus.OK):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def error_json(self, msg, status=HTTPStatus.BAD_REQUEST):
        self.send_json({"ok": False, "error": msg}, status)

    def read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_UPLOAD:
            raise ValueError("Файл слишком большой (максимум 25 МБ)")
        return self.rfile.read(length)

    def same_origin(self) -> bool:
        origin = self.headers.get("Origin")
        return origin is None or origin.endswith(f"//{self.headers.get('Host')}")

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/cases":
            items = []
            for p in sorted(CASES_DIR.glob("*.json")):
                try:
                    items.append(json.loads(p.read_text(encoding="utf-8")))
                except json.JSONDecodeError:
                    items.append({"slug": p.stem, "name": f"{p.stem} (ошибка JSON)"})
            items.sort(key=lambda c: float(c.get("order", 999)))
            return self.send_json({"ok": True, "cases": items})
        return super().do_GET()

    def do_POST(self):
        if not self.same_origin():
            return self.error_json("Запрещено", HTTPStatus.FORBIDDEN)
        url = urlparse(self.path)
        q = parse_qs(url.query)
        try:
            if url.path == "/api/upload":
                slug = (q.get("slug") or [""])[0]
                name = safe_filename((q.get("name") or ["image.png"])[0])
                if not SLUG_RE.match(slug):
                    return self.error_json("Сначала укажите корректный slug (латиница, цифры, дефисы)")
                if Path(name).suffix not in ALLOWED_EXT:
                    return self.error_json("Допустимы: " + ", ".join(sorted(ALLOWED_EXT)))
                data = self.read_body()
                folder = IMG_DIR / slug
                folder.mkdir(parents=True, exist_ok=True)
                target = folder / name
                i = 2
                while target.exists():
                    target = folder / f"{Path(name).stem}-{i}{Path(name).suffix}"
                    i += 1
                target.write_bytes(data)
                return self.send_json({"ok": True, "src": target.relative_to(ROOT).as_posix()})

            if url.path == "/api/case":
                case = json.loads(self.read_body().decode("utf-8"))
                slug = case.get("slug", "")
                if not SLUG_RE.match(slug):
                    return self.error_json("Некорректный slug: только латиница в нижнем регистре, цифры и дефисы")
                old = (q.get("old") or [""])[0]
                (CASES_DIR / f"{slug}.json").write_text(json.dumps(case, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                if old and old != slug and SLUG_RE.match(old):
                    (CASES_DIR / f"{old}.json").unlink(missing_ok=True)
                written = fresh_build()
                return self.send_json({"ok": True, "written": written, "url": f"/cases/{slug}.html"})

            if url.path == "/api/delete":
                slug = (q.get("slug") or [""])[0]
                if not SLUG_RE.match(slug):
                    return self.error_json("Некорректный slug")
                (CASES_DIR / f"{slug}.json").unlink(missing_ok=True)
                return self.send_json({"ok": True, "written": fresh_build()})

            if url.path == "/api/build":
                return self.send_json({"ok": True, "written": fresh_build()})
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            return self.error_json(str(e))
        except SystemExit as e:  # ошибки валидации из build.py
            return self.error_json(str(e))
        return self.error_json("Неизвестный адрес", HTTPStatus.NOT_FOUND)

def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    port = next((int(a) for a in sys.argv[1:] if a.isdigit()), 8000)
    fresh_build()
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(ROOT)))
    print(f"Сайт:         http://localhost:{port}/")
    print(f"Конструктор:  http://localhost:{port}/admin/")
    print("Остановить: Ctrl+C")
    if "--open" in sys.argv:
        webbrowser.open(f"http://localhost:{port}/admin/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен.")

if __name__ == "__main__":
    main()
