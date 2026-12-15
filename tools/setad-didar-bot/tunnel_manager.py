"""SSH tunnel supervisor for routing Setad requests through the Iranian VPS."""

import json
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Optional


class VpsTunnelManager:
    """Starts and supervises the SSH port-forward to the VPS loopback relay."""

    def __init__(
        self,
        mode: str,
        vps_host: str,
        vps_user: str,
        vps_port: int,
        key_path: str,
        relay_port: int = 18089,
    ) -> None:
        self.mode = mode.strip().lower()
        self.vps_host = vps_host
        self.vps_user = vps_user
        self.vps_port = int(vps_port)
        self.key_path = key_path
        self.relay_port = int(relay_port)
        self.relay_url = f"http://127.0.0.1:{self.relay_port}"

        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._stop_event = threading.Event()
        self._watchdog_thread: Optional[threading.Thread] = None
        self._last_error: Optional[str] = None
        self._reused_existing = False

    def _check_relay_health(self, timeout: float = 3.0) -> bool:
        try:
            with urllib.request.urlopen(f"{self.relay_url}/health", timeout=timeout) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode("utf-8", "ignore"))
                    return bool(data.get("ok"))
        except Exception:
            return False
        return False

    def start(self) -> None:
        if self.mode != "vps_tunnel":
            return

        if not self._check_relay_health(timeout=2.0):
            self._spawn_ssh()
            # Wait briefly for tunnel and remote Python relay to bind
            deadline = time.time() + 30.0
            while time.time() < deadline:
                if self._check_relay_health(timeout=2.0):
                    self._last_error = None
                    break
                if self._proc and self._proc.poll() is not None:
                    break
                time.sleep(0.6)
        else:
            self._reused_existing = True
            self._last_error = None

        if not self._watchdog_thread or not self._watchdog_thread.is_alive():
            self._stop_event.clear()
            self._watchdog_thread = threading.Thread(
                target=self._watchdog_loop, name="vps-tunnel-watchdog", daemon=True
            )
            self._watchdog_thread.start()

    def _spawn_ssh(self) -> None:
        with self._lock:
            if self._proc and self._proc.poll() is None:
                return
            if not os.path.exists(self.key_path):
                self._last_error = f"SSH key not found: {self.key_path}"
                return

            remote_cmd = (
                f"fuser -k {self.relay_port}/tcp 2>/dev/null || true; "
                f"RELAY_PORT={self.relay_port} python3 -u /opt/setad-relay/relay.py"
            )
            cmd = [
                "ssh.exe",
                "-i",
                self.key_path,
                "-o",
                "BatchMode=yes",
                "-o",
                "ExitOnForwardFailure=yes",
                "-o",
                "ServerAliveInterval=15",
                "-o",
                "ServerAliveCountMax=3",
                "-o",
                "StrictHostKeyChecking=accept-new",
                "-p",
                str(self.vps_port),
                "-L",
                f"127.0.0.1:{self.relay_port}:127.0.0.1:{self.relay_port}",
                f"{self.vps_user}@{self.vps_host}",
                remote_cmd,
            ]
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            try:
                self._proc = subprocess.Popen(
                    cmd,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.PIPE,
                    creationflags=creationflags,
                )
                self._reused_existing = False
            except Exception as exc:
                self._last_error = str(exc)

    def _watchdog_loop(self) -> None:
        while not self._stop_event.wait(10.0):
            if self.mode != "vps_tunnel":
                continue
            if self._check_relay_health(timeout=2.5):
                self._last_error = None
                continue
            if self._proc and self._proc.poll() is not None:
                try:
                    err = (self._proc.stderr.read() or b"").decode("utf-8", "ignore").strip()
                    if err:
                        self._last_error = err[-300:]
                except Exception:
                    pass
                self._proc = None
            if not self._check_relay_health(timeout=1.5):
                self._spawn_ssh()

    def ensure_connected(self) -> bool:
        if self.mode != "vps_tunnel":
            return True
        if self._check_relay_health(timeout=2.5):
            self._last_error = None
            return True
        self._spawn_ssh()
        deadline = time.time() + 28.0
        while time.time() < deadline:
            if self._check_relay_health(timeout=2.0):
                self._last_error = None
                return True
            time.sleep(0.5)
        if not self._last_error:
            self._last_error = "Tunnel health check timed out"
        return False

    def stop(self) -> None:
        self._stop_event.set()
        with self._lock:
            if self._proc and self._proc.poll() is None:
                self._proc.terminate()
                try:
                    self._proc.wait(timeout=4)
                except Exception:
                    self._proc.kill()
                self._proc = None

    def status(self) -> Dict[str, Any]:
        if self.mode != "vps_tunnel":
            return {
                "mode": self.mode,
                "connected": True,
                "vpsHost": None,
                "relayUrl": None,
                "reusedExisting": False,
                "lastError": None,
            }
        healthy = self._check_relay_health(timeout=2.0)
        return {
            "mode": self.mode,
            "connected": healthy,
            "vpsHost": self.vps_host,
            "relayUrl": self.relay_url,
            "reusedExisting": self._reused_existing,
            "lastError": None if healthy else self._last_error,
        }
