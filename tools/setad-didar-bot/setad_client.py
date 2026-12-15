"""Client for fetching and filtering Setad Iran Central Board opportunities."""

import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

SETAD_CARDS_BASE = "https://gw.setadiran.ir/api/centralboard/cards/"
SETAD_CATEGORIES_URL = (
    "https://gw.setadiran.ir/api/centralboard/cards/setadCategory"
    "?categorySearch=&pageNumber=0&pageSize=100&sort=id,desc"
)

BOARD_NAMES = {
    1: "خرید جزئی و متوسط",
    2: "مناقصه",
    3: "مزایده",
}

IRAN_PROVINCES = [
    "تهران", "البرز", "اصفهان", "فارس", "خراسان رضوی", "آذربایجان شرقی",
    "آذربایجان غربی", "خوزستان", "مازندران", "گیلان", "کرمان", "کرمانشاه",
    "قم", "قزوین", "مرکزی", "همدان", "یزد", "گلستان", "هرمزگان", "بوشهر",
    "سیستان و بلوچستان", "اردبیل", "زنجان", "سمنان", "لرستان", "کردستان",
    "ایلام", "چهارمحال و بختیاری", "کهگیلویه و بویراحمد", "خراسان شمالی",
    "خراسان جنوبی",
]

_SSL_CTX = ssl.create_default_context()


def normalize_fa(text: Optional[str]) -> str:
    """Normalize Arabic Yeh/Kaf, Persian digits, ZWNJ, and whitespace for matching."""
    if not text:
        return ""
    s = str(text)
    s = s.replace("\u064a", "\u06cc").replace("\u0643", "\u06a9")
    s = s.replace("\u200c", " ").replace("\xa0", " ")
    # Convert Arabic-Indic and Extended Arabic-Indic digits to ASCII
    trans = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    s = s.translate(trans)
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


class SetadRateLimitError(RuntimeError):
    """Raised when Setad responds with HTTP 428 (CAPTCHA rate-limit trigger)."""


class SetadClient:
    """Fetches Setad Central Board feeds via VPS tunnel relay or direct HTTPS."""

    def __init__(self, tunnel_manager: Any) -> None:
        self.tunnel_manager = tunnel_manager
        self._categories_cache: Optional[List[Dict[str, Any]]] = None
        self._categories_ts: float = 0.0

    def _fetch_json(self, target_url: str) -> Any:
        if self.tunnel_manager.mode == "vps_tunnel":
            if not self.tunnel_manager.ensure_connected():
                raise RuntimeError(
                    self.tunnel_manager.status().get("lastError")
                    or "اتصال تونل به سرور ایران برقرار نیست."
                )
            encoded = urllib.parse.quote(target_url, safe="")
            req_url = f"{self.tunnel_manager.relay_url}/proxy?url={encoded}"
            headers = {"Accept": "application/json, text/plain, */*"}
            ctx = None
        else:
            req_url = target_url
            headers = {
                "User-Agent": "Mozilla/5.0",
                "Accept": "application/json, text/plain, */*",
                "Origin": "https://fe.setadiran.ir",
                "Referer": "https://fe.setadiran.ir/centralboard/",
            }
            ctx = _SSL_CTX

        req = urllib.request.Request(req_url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=30, context=ctx) as resp:
                raw = resp.read().decode("utf-8", "ignore")
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            if exc.code == 428:
                raise SetadRateLimitError(
                    "ستاد ایران به دلیل تعداد درخواست زیاد درخواست کد امنیتی (HTTP 428) داده است. لطفاً چند دقیقه صبر کنید."
                )
            body = exc.read().decode("utf-8", "ignore")[:300]
            raise RuntimeError(f"Setad HTTP {exc.code}: {body}") from exc

    def fetch_categories(self, force: bool = False) -> List[Dict[str, Any]]:
        if (
            not force
            and self._categories_cache is not None
            and (time.time() - self._categories_ts) < 3600
        ):
            return self._categories_cache

        data = self._fetch_json(SETAD_CATEGORIES_URL)
        items = data.get("content", []) if isinstance(data, dict) else []
        cleaned = [
            {
                "id": str(c.get("classificationCategoryId") or c.get("id")),
                "name": c.get("categoryName", "").strip(),
                "code": c.get("categoryCode", ""),
            }
            for c in items
            if c.get("categoryName")
        ]
        self._categories_cache = cleaned
        self._categories_ts = time.time()
        return cleaned

    def _build_cards_url(
        self,
        page: int,
        sort: str,
        board_code: Optional[int] = None,
        keyword: Optional[str] = None,
        category_ids: Optional[List[str]] = None,
    ) -> str:
        params: List[Tuple[str, str]] = [
            ("page", str(page)),
            ("size", "20"),
            ("isLogin", "false"),
            ("userRole", "0"),
        ]
        if sort:
            params.append(("sort", sort))
        if board_code is not None:
            params.append(("boardCode", str(board_code)))
        if keyword:
            params.append(("keyword", keyword))
            params.append(("searchTypeCode", "0"))
        if category_ids:
            params.append(("selectedCategory", ",".join(str(x) for x in category_ids)))
        return f"{SETAD_CARDS_BASE}?{urllib.parse.urlencode(params)}"

    def _normalize_item(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        num = str(raw.get("number") or "")
        bcode = raw.get("boardCode")
        bname = raw.get("boardName") or BOARD_NAMES.get(bcode, "سایر")
        direct_url = (
            f"https://fe.setadiran.ir/centralboard/#/central-board-0"
            f"?keyword={urllib.parse.quote(num)}&searchTypeCode=1"
            if num
            else "https://fe.setadiran.ir/centralboard/#/central-board-0"
        )
        base_price = raw.get("basePrice")
        try:
            base_price_num = float(base_price) if base_price is not None else 0.0
        except (TypeError, ValueError):
            base_price_num = 0.0

        return {
            "number": num,
            "title": (raw.get("title") or "").strip(),
            "boardCode": bcode,
            "boardName": bname,
            "tagCode": raw.get("tagCode"),
            "orgName": (raw.get("orgName") or "").strip(),
            "orgId": raw.get("orgId"),
            "provinceName": (raw.get("provinceName") or "").strip(),
            "cityName": (raw.get("cityName") or "").strip(),
            "categoryId": str(raw.get("categoryId") or ""),
            "categoryName": (raw.get("categoryName") or "").strip(),
            "basePrice": base_price_num,
            "jalaliDocumentDeadlineDate": (raw.get("jalaliDocumentDeadlineDate") or "").strip(),
            "jalaliFromProposalDate": (raw.get("jalaliFromProposalDate") or "").strip(),
            "jalaliSendDeadlineDate": (raw.get("jalaliSendDeadlineDate") or "").strip(),
            "jalaliLastEditDate": (raw.get("jalaliLastEditDate") or "").strip(),
            "tableId": raw.get("tableId"),
            "partyNumber": raw.get("partyNumber"),
            "directUrl": direct_url,
        }

    def _matches_filters(self, item: Dict[str, Any], cfg: Dict[str, Any]) -> bool:
        board_codes = [int(x) for x in (cfg.get("boardCodes") or [])]
        if board_codes and item.get("boardCode") not in board_codes:
            return False

        cat_ids = {str(x) for x in (cfg.get("categoryIds") or []) if str(x).strip()}
        if cat_ids and str(item.get("categoryId") or "") not in cat_ids:
            return False

        provinces = [normalize_fa(p) for p in (cfg.get("provinces") or []) if str(p).strip()]
        if provinces:
            item_prov = normalize_fa(item.get("provinceName"))
            if not any(p in item_prov or item_prov in p for p in provinces):
                return False

        min_price = float(cfg.get("minPrice") or 0)
        max_price = float(cfg.get("maxPrice") or 0)
        price = float(item.get("basePrice") or 0)
        if min_price > 0 and price < min_price:
            return False
        if max_price > 0 and price > max_price:
            return False

        haystack = normalize_fa(
            f"{item.get('title','')} {item.get('orgName','')} {item.get('categoryName','')}"
        )

        excludes = [normalize_fa(k) for k in (cfg.get("excludeKeywords") or []) if normalize_fa(k)]
        if any(ex in haystack for ex in excludes):
            return False

        includes = [normalize_fa(k) for k in (cfg.get("includeKeywords") or []) if normalize_fa(k)]
        if includes and not any(inc in haystack for inc in includes):
            return False

        return True

    def fetch_opportunities(self, cfg: Dict[str, Any]) -> Dict[str, Any]:
        """Fetch active Setad opportunities and filter them per config."""
        max_pages = max(1, min(int(cfg.get("maxPages") or 3), 10))
        sort = cfg.get("sort") or "newerInsertDate"
        board_codes = [int(x) for x in (cfg.get("boardCodes") or [])]
        cat_ids = [str(x) for x in (cfg.get("categoryIds") or []) if str(x).strip()]
        includes = [str(k).strip() for k in (cfg.get("includeKeywords") or []) if str(k).strip()]

        seen_raw: Dict[str, Dict[str, Any]] = {}
        rate_limited = False
        requests_made = 0

        # Build query plan: if includeKeywords has 1..5 entries, query Setad per keyword
        # so deep relevant matches are returned across all 20,000+ listings.
        board_arg = board_codes[0] if len(board_codes) == 1 else None
        keyword_queries: List[Optional[str]] = includes[:5] if (includes and len(includes) <= 5) else [None]

        for kw in keyword_queries:
            for page in range(max_pages):
                if requests_made > 0:
                    time.sleep(1.2)
                url = self._build_cards_url(
                    page=page,
                    sort=sort,
                    board_code=board_arg,
                    keyword=kw,
                    category_ids=cat_ids or None,
                )
                requests_made += 1
                try:
                    data = self._fetch_json(url)
                except SetadRateLimitError:
                    rate_limited = True
                    break

                content = data.get("content") or [] if isinstance(data, dict) else []
                if not content:
                    break
                for row in content:
                    norm = self._normalize_item(row)
                    num = norm["number"]
                    if num and num not in seen_raw:
                        seen_raw[num] = norm

                total_pages = data.get("totalPages") if isinstance(data, dict) else None
                if total_pages is not None and page + 1 >= int(total_pages):
                    break
            if rate_limited:
                break

        raw_list = list(seen_raw.values())
        matched = [item for item in raw_list if self._matches_filters(item, cfg)]

        return {
            "fetchedCount": len(raw_list),
            "matchedCount": len(matched),
            "rateLimited": rate_limited,
            "items": matched,
        }
