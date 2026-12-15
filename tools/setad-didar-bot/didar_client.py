"""Client for Didar CRM API (pipelines, users, companies, deals)."""

import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

DIDAR_BASE_URL = "https://app.didar.me"
_SSL_CTX = ssl.create_default_context()


class DidarClient:
    """Lightweight client for Didar CRM REST endpoints (routes via VPS relay when active)."""

    def __init__(self, api_key: str, tunnel_manager: Optional[Any] = None) -> None:
        self.api_key = (api_key or "").strip()
        self.tunnel_manager = tunnel_manager

    def _post(self, endpoint: str, payload: Optional[Dict[str, Any]] = None) -> Any:
        if not self.api_key:
            raise RuntimeError("کلید API دیدار تنظیم نشده است.")

        target_url = f"{DIDAR_BASE_URL}/api/{endpoint.lstrip('/')}?apikey={self.api_key}"
        body = json.dumps(payload if payload is not None else {}, ensure_ascii=False).encode("utf-8")

        use_relay = (
            self.tunnel_manager is not None
            and getattr(self.tunnel_manager, "mode", "direct") == "vps_tunnel"
            and self.tunnel_manager.ensure_connected()
        )
        if use_relay:
            encoded = urllib.parse.quote(target_url, safe="")
            req_url = f"{self.tunnel_manager.relay_url}/proxy?url={encoded}"
            ctx = None
        else:
            req_url = target_url
            ctx = _SSL_CTX

        req = urllib.request.Request(
            req_url,
            data=body,
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25, context=ctx) as resp:
                raw = resp.read().decode("utf-8", "ignore")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", "ignore")
            raise RuntimeError(f"Didar HTTP {exc.code} on {endpoint}: {err_body[:400]}") from exc

    def test_connection(self) -> Dict[str, Any]:
        pipelines = self.list_pipelines()
        users = self.list_users()
        return {
            "ok": True,
            "pipelineCount": len(pipelines),
            "userCount": len(users),
        }

    def list_pipelines(self) -> List[Dict[str, Any]]:
        res = self._post("pipeline/list/0", {})
        return res.get("Response") or []

    def list_users(self) -> List[Dict[str, Any]]:
        res = self._post("user/list", {})
        return res.get("Response") or []

    def search_deals(self, keywords: str = "", limit: int = 10) -> List[Dict[str, Any]]:
        criteria: Dict[str, Any] = {}
        if keywords:
            criteria["Keywords"] = keywords
        res = self._post("deal/search", {"Criteria": criteria, "From": 0, "Limit": limit})
        resp = res.get("Response") or {}
        return resp.get("List") or []

    def search_company(self, name: str) -> Optional[Dict[str, Any]]:
        clean = (name or "").strip()
        if not clean:
            return None
        res = self._post(
            "contact/companysearch",
            {"Criteria": {"Keywords": clean}, "From": 0, "Limit": 10},
        )
        items = (res.get("Response") or {}).get("List") or []
        for item in items:
            candidate = (
                item.get("FirstName")
                or item.get("DisplayName")
                or item.get("Name")
                or ""
            ).strip()
            if candidate == clean:
                return item
        return items[0] if items else None

    def create_company(self, name: str, owner_id: Optional[str] = None) -> str:
        clean = (name or "").strip()
        if not clean:
            raise RuntimeError("نام شرکت برای ثبت در دیدار خالی است.")
        contact_obj: Dict[str, Any] = {
            "Type": "Company",
            "FirstName": clean,
            "VisibilityType": "Owner",
        }
        if owner_id:
            contact_obj["OwnerId"] = owner_id

        res = self._post("contact/save", {"Contact": contact_obj})
        resp = res.get("Response")
        if isinstance(resp, dict) and resp.get("Id"):
            return str(resp["Id"])
        if isinstance(resp, str) and len(resp) > 10:
            return resp
        raise RuntimeError(f"پاسخ غیرمنتظره هنگام ثبت شرکت در دیدار: {res}")

    def find_or_create_company(self, name: str, owner_id: Optional[str] = None) -> str:
        clean = (name or "").strip() or "ستاد ایران"
        existing = self.search_company(clean)
        if existing and existing.get("Id"):
            return str(existing["Id"])
        return self.create_company(clean, owner_id=owner_id)

    def _format_description(self, opp: Dict[str, Any]) -> str:
        price_val = opp.get("basePrice") or 0
        price_str = f"{int(price_val):,} ریال" if price_val and float(price_val) > 0 else "نامشخص / بدون مبلغ پایه"
        lines = [
            f"شماره معامله ستاد: {opp.get('number') or '-'}",
            f"نوع معامله: {opp.get('boardName') or '-'}",
            f"دستگاه اجرایی: {opp.get('orgName') or '-'}",
            f"استان / شهر: {opp.get('provinceName') or '-'} / {opp.get('cityName') or '-'}",
            f"دسته‌بندی: {opp.get('categoryName') or '-'}",
            f"مبلغ پایه: {price_str}",
            f"مهلت دریافت اسناد: {opp.get('jalaliDocumentDeadlineDate') or '-'}",
            f"شروع ارسال پیشنهاد: {opp.get('jalaliFromProposalDate') or '-'}",
            f"مهلت ارسال پیشنهاد: {opp.get('jalaliSendDeadlineDate') or '-'}",
            f"آخرین ویرایش: {opp.get('jalaliLastEditDate') or '-'}",
            f"لینک مستقیم ستاد ایران: {opp.get('directUrl') or ''}",
        ]
        return "\n".join(lines)

    def create_deal(
        self,
        opp: Dict[str, Any],
        didar_cfg: Dict[str, Any],
        company_id: str,
    ) -> str:
        raw_title = (opp.get("title") or "فرصت ستاد ایران").strip()
        num = str(opp.get("number") or "")
        board = (opp.get("boardName") or "").strip()
        if didar_cfg.get("titlePrefix", True) and board:
            title = f"[{board}] {raw_title} ({num})"
        else:
            title = f"{raw_title} ({num})" if num else raw_title
        if len(title) > 180:
            title = title[:176].rstrip() + "..."

        deal_obj: Dict[str, Any] = {
            "Title": title,
            "Description": self._format_description(opp),
            "CompanyId": company_id,
            "PipelineId": didar_cfg["pipelineId"],
            "PipelineStageId": didar_cfg["pipelineStageId"],
            "Status": "Pending",
            "VisibilityType": "Owner",
        }
        if didar_cfg.get("ownerId"):
            deal_obj["OwnerId"] = didar_cfg["ownerId"]

        price_val = opp.get("basePrice") or 0
        try:
            if float(price_val) > 0:
                deal_obj["Price"] = str(int(float(price_val)))
        except (TypeError, ValueError):
            pass

        res = self._post("deal/save_v2", {"Deal": deal_obj})
        resp = res.get("Response")
        if isinstance(resp, dict) and resp.get("Id"):
            return str(resp["Id"])
        if isinstance(resp, str) and len(resp) > 10:
            return resp
        raise RuntimeError(f"پاسخ غیرمنتظره هنگام ثبت معامله در دیدار: {res}")

    def polite_pause(self) -> None:
        time.sleep(0.5)
