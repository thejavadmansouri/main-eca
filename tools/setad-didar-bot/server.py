"""Main HTTP server and scheduler for the Setad Iran -> Didar CRM bot."""

from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import signal
import sys
import threading
import time
import urllib.parse
from typing import Any, Dict, List, Optional

from db import BotDatabase
from didar_client import DidarClient
from setad_client import IRAN_PROVINCES, SetadClient
from tunnel_manager import VpsTunnelManager

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(BASE_DIR, "config.json")
ENV_PATH = os.path.join(BASE_DIR, ".env")
DB_PATH = os.path.join(BASE_DIR, "data.db")
STATIC_DIR = os.path.join(BASE_DIR, "static")
FONTS_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "..", "apps", "web", "public", "designer", "fonts"))


def load_env(path: str) -> Dict[str, str]:
    env: Dict[str, str] = {}
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    for k, v in os.environ.items():
        if k in {"DIDAR_API_KEY", "SETAD_MODE", "VPS_HOST", "VPS_USER", "VPS_PORT", "VPS_KEY_PATH", "RELAY_PORT", "BOT_PORT"}:
            env[k] = v
    return env


class BotRuntime:
    """Coordinates config, tunnel, Setad client, Didar client, DB, and scheduler."""

    def __init__(self, env: Dict[str, str]) -> None:
        self.env = env
        self._config_lock = threading.Lock()
        self._sync_lock = threading.Lock()
        self._stop_event = threading.Event()

        self.db = BotDatabase(DB_PATH)
        self.tunnel = VpsTunnelManager(
            mode=env.get("SETAD_MODE", "vps_tunnel"),
            vps_host=env.get("VPS_HOST", "95.38.177.36"),
            vps_user=env.get("VPS_USER", "root"),
            vps_port=int(env.get("VPS_PORT", "22")),
            key_path=env.get("VPS_KEY_PATH", os.path.expanduser("~/.ssh/id_ed25519_kardo")),
            relay_port=int(env.get("RELAY_PORT", "18089")),
        )
        self.setad = SetadClient(self.tunnel)
        self.didar = DidarClient(env.get("DIDAR_API_KEY", ""), tunnel_manager=self.tunnel)
        self._last_scheduler_run: float = 0.0
        self._scheduler_thread: Optional[threading.Thread] = None

    def get_config(self) -> Dict[str, Any]:
        with self._config_lock:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                return json.load(f)

    def save_config(self, new_cfg: Dict[str, Any]) -> Dict[str, Any]:
        with self._config_lock:
            with open(CONFIG_PATH, "w", encoding="utf-8") as f:
                json.dump(new_cfg, f, ensure_ascii=False, indent=2)
            return new_cfg

    def start(self) -> None:
        self.tunnel.start()
        self._scheduler_thread = threading.Thread(
            target=self._scheduler_loop, name="bot-scheduler", daemon=True
        )
        self._scheduler_thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self.tunnel.stop()

    def _scheduler_loop(self) -> None:
        while not self._stop_event.wait(15.0):
            try:
                cfg = self.get_config()
                sched = cfg.get("scheduler") or {}
                if not sched.get("enabled"):
                    continue
                interval_sec = max(5, int(sched.get("intervalMinutes") or 30)) * 60
                if (time.time() - self._last_scheduler_run) >= interval_sec:
                    self._last_scheduler_run = time.time()
                    self.run_sync(trigger_type="scheduled")
            except Exception as exc:
                sys.stderr.write(f"[scheduler] Error: {exc}\n")

    def preview(self, cfg_override: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        cfg = cfg_override if cfg_override is not None else self.get_config()
        res = self.setad.fetch_opportunities(cfg)
        synced_nums = self.db.get_synced_numbers()
        for item in res["items"]:
            item["alreadySynced"] = str(item.get("number")) in synced_nums
        return res

    def import_single_item(
        self, opp: Dict[str, Any], cfg_override: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        cfg = cfg_override if cfg_override is not None else self.get_config()
        didar_cfg = cfg.get("didar") or {}
        setad_num = str(opp.get("number") or "").strip()
        if not setad_num:
            raise RuntimeError("شماره فراخوان ستاد نامعتبر است.")

        if self.db.is_synced(setad_num):
            return {
                "ok": True,
                "skipped": True,
                "alreadySynced": True,
                "setadNumber": setad_num,
                "message": "این فراخوان قبلاً در دیدار ثبت شده است.",
            }

        company_name = (
            opp.get("orgName")
            if (didar_cfg.get("createCompany", True) and opp.get("orgName"))
            else "ستاد ایران"
        )
        company_id = self.didar.find_or_create_company(
            company_name, owner_id=didar_cfg.get("ownerId")
        )
        self.didar.polite_pause()

        deal_id = self.didar.create_deal(opp, didar_cfg, company_id=company_id)
        self.db.save_synced_opportunity(opp, didar_deal_id=deal_id, didar_company_id=company_id)
        return {
            "ok": True,
            "skipped": False,
            "alreadySynced": False,
            "setadNumber": setad_num,
            "didarDealId": deal_id,
            "didarCompanyId": company_id,
            "message": "فرصت با موفقیت در CRM دیدار ثبت شد.",
        }

    def run_sync(
        self,
        trigger_type: str = "manual",
        limit: Optional[int] = None,
        cfg_override: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if not self._sync_lock.acquire(blocking=False):
            return {"ok": False, "error": "یک عملیات همگام‌سازی در حال اجرا است."}

        started_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        fetched_count = 0
        matched_count = 0
        created_count = 0
        skipped_count = 0
        error_count = 0
        created_items: List[Dict[str, Any]] = []
        errors: List[str] = []

        try:
            cfg = cfg_override if cfg_override is not None else self.get_config()
            didar_cfg = cfg.get("didar") or {}
            res = self.setad.fetch_opportunities(cfg)
            fetched_count = res["fetchedCount"]
            matched_count = res["matchedCount"]
            items = res["items"]
            synced_nums = self.db.get_synced_numbers()

            for item in items:
                num = str(item.get("number") or "")
                if not num or num in synced_nums:
                    skipped_count += 1
                    continue
                if limit is not None and created_count >= int(limit):
                    skipped_count += 1
                    continue
                try:
                    company_name = (
                        item.get("orgName")
                        if (didar_cfg.get("createCompany", True) and item.get("orgName"))
                        else "ستاد ایران"
                    )
                    company_id = self.didar.find_or_create_company(
                        company_name, owner_id=didar_cfg.get("ownerId")
                    )
                    self.didar.polite_pause()

                    deal_id = self.didar.create_deal(item, didar_cfg, company_id=company_id)
                    self.db.save_synced_opportunity(item, deal_id, company_id)
                    synced_nums.add(num)
                    created_count += 1
                    created_items.append(
                        {
                            "setadNumber": num,
                            "title": item.get("title"),
                            "didarDealId": deal_id,
                            "didarCompanyId": company_id,
                        }
                    )
                    self.didar.polite_pause()
                except Exception as exc:
                    error_count += 1
                    errors.append(f"{num}: {exc}")

            status = "rate_limited" if res.get("rateLimited") else ("partial" if error_count else "success")
            msg = (
                f"دریافت: {fetched_count} | منطبق: {matched_count} | "
                f"ثبت جدید: {created_count} | تکراری/ردشده: {skipped_count} | خطا: {error_count}"
            )
            self.db.record_sync_run(
                started_at=started_at,
                trigger_type=trigger_type,
                fetched_count=fetched_count,
                matched_count=matched_count,
                created_count=created_count,
                skipped_count=skipped_count,
                error_count=error_count,
                status=status,
                message=msg,
            )
            return {
                "ok": True,
                "status": status,
                "fetchedCount": fetched_count,
                "matchedCount": matched_count,
                "createdCount": created_count,
                "skippedCount": skipped_count,
                "errorCount": error_count,
                "rateLimited": res.get("rateLimited", False),
                "createdItems": created_items,
                "errors": errors,
                "message": msg,
            }
        except Exception as exc:
            self.db.record_sync_run(
                started_at=started_at,
                trigger_type=trigger_type,
                fetched_count=fetched_count,
                matched_count=matched_count,
                created_count=created_count,
                skipped_count=skipped_count,
                error_count=error_count + 1,
                status="error",
                message=str(exc),
            )
            return {"ok": False, "error": str(exc)}
        finally:
            self._sync_lock.release()


RUNTIME: Optional[BotRuntime] = None


class BotHttpHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        sys.stderr.write(f"[bot-http] {self.address_string()} - {format % args}\n")

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8", "ignore")
        return json.loads(raw) if raw.strip() else {}

    def _send_json(self, code: int, payload: Any) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _send_file(self, path: str, content_type: str) -> None:
        if not os.path.isfile(path):
            self._send_json(404, {"error": "File not found"})
            return
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        assert RUNTIME is not None
        path = urllib.parse.urlparse(self.path).path

        if path == "/" or path == "/index.html":
            self._send_file(os.path.join(STATIC_DIR, "index.html"), "text/html; charset=utf-8")
            return
        if path == "/fonts/Vazirmatn-arabic.woff2":
            self._send_file(os.path.join(FONTS_DIR, "Vazirmatn-arabic.woff2"), "font/woff2")
            return
        if path == "/fonts/Vazirmatn-latin.woff2":
            self._send_file(os.path.join(FONTS_DIR, "Vazirmatn-latin.woff2"), "font/woff2")
            return

        if path == "/api/status":
            tunnel_st = RUNTIME.tunnel.status()
            try:
                didar_st = RUNTIME.didar.test_connection()
            except Exception as exc:
                didar_st = {"ok": False, "error": str(exc)}
            cfg = RUNTIME.get_config()
            hist = RUNTIME.db.get_history(limit_opps=1, limit_runs=1)
            self._send_json(
                200,
                {
                    "ok": True,
                    "tunnel": tunnel_st,
                    "didar": didar_st,
                    "scheduler": cfg.get("scheduler", {}),
                    "totalSynced": hist["totalSynced"],
                },
            )
            return

        if path == "/api/meta":
            try:
                pipelines = RUNTIME.didar.list_pipelines()
                users = RUNTIME.didar.list_users()
            except Exception as exc:
                pipelines, users = [], []
                sys.stderr.write(f"[meta] Didar error: {exc}\n")

            try:
                categories = RUNTIME.setad.fetch_categories()
            except Exception as exc:
                categories = []
                sys.stderr.write(f"[meta] Setad categories error: {exc}\n")

            self._send_json(
                200,
                {
                    "pipelines": pipelines,
                    "users": users,
                    "categories": categories,
                    "provinces": IRAN_PROVINCES,
                },
            )
            return

        if path == "/api/config":
            self._send_json(200, RUNTIME.get_config())
            return

        if path == "/api/history":
            self._send_json(200, RUNTIME.db.get_history())
            return

        self._send_json(404, {"error": "Not Found"})

    def do_POST(self):
        assert RUNTIME is not None
        path = urllib.parse.urlparse(self.path).path

        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": f"Invalid JSON: {exc}"})
            return

        if path == "/api/config":
            saved = RUNTIME.save_config(body)
            self._send_json(200, {"ok": True, "config": saved})
            return

        if path == "/api/preview":
            try:
                cfg_override = body.get("config") if isinstance(body, dict) and "config" in body else None
                res = RUNTIME.preview(cfg_override=cfg_override)
                self._send_json(200, {"ok": True, **res})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/sync":
            limit = body.get("limit") if isinstance(body, dict) else None
            cfg_override = body.get("config") if isinstance(body, dict) and "config" in body else None
            res = RUNTIME.run_sync(trigger_type="manual", limit=limit, cfg_override=cfg_override)
            self._send_json(200 if res.get("ok") else 500, res)
            return

        if path == "/api/import-one":
            try:
                opp = body.get("item") if isinstance(body, dict) else None
                if not isinstance(opp, dict):
                    self._send_json(400, {"ok": False, "error": "Missing item object"})
                    return
                res = RUNTIME.import_single_item(opp)
                self._send_json(200, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"error": "Not Found"})


def main() -> None:
    global RUNTIME
    env = load_env(ENV_PATH)
    port = int(env.get("BOT_PORT", "3880"))

    RUNTIME = BotRuntime(env)
    RUNTIME.start()

    server = ThreadingHTTPServer(("127.0.0.1", port), BotHttpHandler)
    sys.stderr.write(f"[bot] Dashboard running at http://127.0.0.1:{port}\n")
    sys.stderr.flush()

    def _shutdown(signum, frame):
        sys.stderr.write("[bot] Shutting down...\n")
        if RUNTIME:
            RUNTIME.stop()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    try:
        server.serve_forever()
    finally:
        RUNTIME.stop()
        server.server_close()


if __name__ == "__main__":
    main()
