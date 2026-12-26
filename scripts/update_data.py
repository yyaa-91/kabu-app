#!/usr/bin/env python3
"""
株アプリ - 毎日の株価・主要指標および日経平均関連ニュース自動更新スクリプト
GitHub Actions から定期実行され、data/market.json と data/news.json を更新します。
外部パッケージ不要（Python標準ライブラリのみ）。
"""
import datetime
import html
import json
import os
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT_DIR, "data")
MARKET_PATH = os.path.join(DATA_DIR, "market.json")
NEWS_PATH = os.path.join(DATA_DIR, "news.json")
TSE_STOCKS_PATH = os.path.join(DATA_DIR, "tse_stocks.json")

JST = datetime.timezone(datetime.timedelta(hours=9))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) KabuAppBot/1.0"

SYMBOLS = [
    {"id": "nk225", "symbol": "^N225", "name": "日経平均株価", "unit": "円", "subName": "東証プライム225銘柄"},
    {"id": "usdjpy", "symbol": "JPY=X", "name": "USD/JPY（ドル円）", "unit": "円", "subName": "為替レート"},
    {"id": "us10y", "symbol": "^TNX", "name": "米10年債利回り", "unit": "%", "subName": "米国長期金利"},
    {"id": "sox", "symbol": "^SOX", "name": "SOX指数（半導体）", "unit": "pt", "subName": "米フィラデルフィア半導体"},
]


def load_json_safe(path, default):
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def fetch_url(url, timeout=10):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fmt_num(val, decimals=2):
    return f"{val:,.{decimals}f}"


def fetch_yahoo_indicator(spec, existing_item):
    enc = urllib.parse.quote(spec["symbol"], safe="")
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{enc}?interval=1d&range=14d"
    raw = fetch_url(url, timeout=10)
    data = json.loads(raw)
    res0 = data["chart"]["result"][0]
    meta = res0.get("meta", {})
    price = meta.get("regularMarketPrice")
    if price is None:
        return None
    price = float(price)

    prev = meta.get("chartPreviousClose")
    if prev is None:
        prev = meta.get("previousClose", price)
    prev = float(prev)

    # Yahoo Financeの^TNXが10倍表記されるケースに対応
    if spec["id"] == "us10y" and price > 20:
        price /= 10.0
        prev /= 10.0

    # 直近6営業日履歴を抽出
    ts_arr = res0.get("timestamp") or []
    close_arr = (res0.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    valid = []
    for ts, cl in zip(ts_arr, close_arr):
        if cl is None:
            continue
        v = float(cl)
        if spec["id"] == "us10y" and v > 20:
            v /= 10.0
        dt = datetime.datetime.fromtimestamp(int(ts), tz=JST)
        valid.append({"date": f"{dt.month}/{dt.day}", "value": round(v, 2)})

    history = []
    if len(valid) >= 2:
        start_idx = max(0, len(valid) - 6)
        for j in range(start_idx, len(valid)):
            d_val = round(valid[j]["value"] - valid[j - 1]["value"], 2) if j > 0 else 0.0
            history.append({"date": valid[j]["date"], "value": valid[j]["value"], "diff": d_val})
        # 最新日の差分を前日終値ベースで正確に計算
        last_close = valid[-1]["value"]
        prev_close = valid[-2]["value"]
        diff = last_close - prev_close
        pct = (diff / prev_close * 100.0) if prev_close else 0.0
        price = last_close
    else:
        diff = price - prev
        pct = (diff / prev * 100.0) if prev else 0.0
        if existing_item and existing_item.get("history"):
            history = existing_item["history"]

    sign = "+" if diff > 0.0001 else ""
    direction = "up" if diff > 0.0001 else ("down" if diff < -0.0001 else "flat")
    change_str = (
        f"{sign}{fmt_num(diff, 2)}"
        if spec["id"] == "us10y"
        else f"{sign}{fmt_num(diff, 2)} ({sign}{fmt_num(pct, 2)}%)"
    )

    return {
        "id": spec["id"],
        "name": spec["name"],
        "subName": spec["subName"],
        "unit": spec["unit"],
        "value": fmt_num(price, 2),
        "rawPrice": round(price, 2),
        "change": change_str,
        "direction": direction,
        "source": "Yahoo Finance（自動更新）",
        "history": history,
    }


def update_market():
    now_str = datetime.datetime.now(JST).strftime("%Y-%m-%d %H:%M")
    prev_data = load_json_safe(MARKET_PATH, {"indicators": []})
    prev_map = {x["id"]: x for x in prev_data.get("indicators", []) if "id" in x}

    indicators = []
    live_count = 0
    for spec in SYMBOLS:
        old = prev_map.get(spec["id"])
        try:
            fetched = fetch_yahoo_indicator(spec, old)
            if fetched:
                indicators.append(fetched)
                live_count += 1
                continue
        except Exception as e:
            print(f"[market] fallback for {spec['id']}: {e}")
        if old:
            indicators.append(old)

    if indicators:
        payload = {
            "updatedAt": now_str,
            "liveCount": live_count,
            "mode": "live" if live_count > 0 else prev_data.get("mode", "verified_baseline"),
            "indicators": indicators,
        }
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(MARKET_PATH, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(f"[market] saved {len(indicators)} indicators (live={live_count})")


def classify_category(text):
    if re.search(r"半導体|SOX|AI|エヌビディア|NVIDIA|東エレク|アドバンテスト|レーザーテック|TSMC", text):
        return "半導体・AI"
    if re.search(r"日銀|植田|FOMC|FRB|利上げ|利下げ|CPI|雇用統計|米10年債|長期金利|インフレ|債券", text):
        return "日銀・FOMC"
    if re.search(r"原油|WTI|ホルムズ|中東|イラン|イスラエル|地政学|海運|関税", text):
        return "原油・地政学"
    if re.search(r"ドル円|円安|円高|為替|トヨタ|自動車|輸出|決算|自社株買い|日産|ホンダ", text):
        return "為替・輸出"
    return "日経・相場"


def strip_html(raw):
    if not raw:
        return ""
    no_tag = re.sub(r"<[^>]+>", " ", raw)
    return re.sub(r"\s+", " ", html.unescape(no_tag)).strip()


def fetch_google_news_rss(query, max_items=5):
    enc = urllib.parse.quote(query)
    url = f"https://news.google.com/rss/search?q={enc}&hl=ja&gl=JP&ceid=JP:ja"
    xml_text = fetch_url(url, timeout=10)
    root = ET.fromstring(xml_text)
    out = []
    for item in root.findall("./channel/item")[:max_items]:
        raw_title = (item.findtext("title") or "").strip()
        src_el = item.find("source")
        source_name = (src_el.text or "").strip() if src_el is not None and src_el.text else "ニュース"
        clean_title = raw_title
        if source_name and clean_title.endswith(f" - {source_name}"):
            clean_title = clean_title[: -(len(source_name) + 3)].strip()

        pub_raw = (item.findtext("pubDate") or "").strip()
        pub_fmt = pub_raw
        sort_key = 0
        try:
            dt = parsedate_to_datetime(pub_raw).astimezone(JST)
            pub_fmt = dt.strftime("%Y-%m-%d %H:%M")
            sort_key = int(dt.timestamp())
        except Exception:
            pass

        desc = strip_html(item.findtext("description") or "")
        if len(desc) > 160:
            desc = desc[:159] + "…"
        if not desc or desc == clean_title:
            desc = f"{clean_title}（配信元：{source_name}）"

        out.append(
            {
                "id": f"rss_{abs(hash(clean_title)) % 100000000}",
                "title": clean_title,
                "summary": desc,
                "source": source_name,
                "publishedAt": pub_fmt,
                "sortKey": sort_key,
                "category": classify_category(f"{clean_title} {desc}"),
                "link": (item.findtext("link") or "").strip(),
                "isLive": True,
            }
        )
    return out


def update_news():
    now_str = datetime.datetime.now(JST).strftime("%Y-%m-%d %H:%M")
    queries = [
        "日経平均 OR 日本株 OR 東証プライム when:3d",
        "日銀 利上げ OR FOMC OR ドル円 OR 米10年債 when:3d",
        "半導体株 SOX OR トヨタ 株価 OR 原油 ホルムズ海峡 when:3d",
    ]
    live_items = []
    for q in queries:
        try:
            live_items.extend(fetch_google_news_rss(q, 5))
        except Exception as e:
            print(f"[news] rss error for '{q}': {e}")

    seen = set()
    deduped = []
    for it in sorted(live_items, key=lambda x: x.get("sortKey", 0), reverse=True):
        if it["title"] not in seen:
            seen.add(it["title"])
            deduped.append(it)

    if len(deduped) >= 3:
        payload = {
            "updatedAt": now_str,
            "liveCount": len(deduped),
            "mode": "live_rss",
            "items": deduped[:12],
        }
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(NEWS_PATH, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(f"[news] saved {len(payload['items'])} live RSS news items")
    else:
        print("[news] live fetch returned too few items; keeping existing news.json")


def fetch_bytes(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def update_tse_stocks():
    """JPX公式の東証上場銘柄一覧(data_j.xls / .xlsx)からプライム・スタンダード・グロース全銘柄を抽出"""
    import io

    jpx_page = "https://www.jpx.co.jp/markets/statistics-equities/misc/01.html"
    fallback_xls = "https://www.jpx.co.jp/markets/statistics-equities/misc/tvdivq0000001vg2-att/data_j.xls"
    xls_url = fallback_xls
    try:
        page_html = fetch_url(jpx_page, timeout=12)
        m = re.search(r'href="([^"]*data_j\.xlsx?[^"]*)"', page_html, re.IGNORECASE)
        if m:
            href = m.group(1)
            xls_url = urllib.parse.urljoin(jpx_page, href)
    except Exception as e:
        print(f"[tse] index page lookup fallback: {e}")

    try:
        xls_bytes = fetch_bytes(xls_url, timeout=25)
        rows = []
        # ZIP先頭バイト(PK)なら .xlsx (openpyxl)、そうでなければ旧 .xls (xlrd)
        if xls_bytes[:2] == b"PK":
            import openpyxl  # type: ignore
            wb = openpyxl.load_workbook(io.BytesIO(xls_bytes), read_only=True, data_only=True)
            ws = wb.active
            for idx, r in enumerate(ws.iter_rows(values_only=True)):
                if idx == 0 or not r or len(r) < 6:
                    continue
                rows.append((r[1], r[2], r[3], r[5]))
            wb.close()
        else:
            import xlrd  # type: ignore
            wb = xlrd.open_workbook(file_contents=xls_bytes)
            sheet = wb.sheet_by_index(0)
            for r in range(1, sheet.nrows):
                rows.append((
                    sheet.cell_value(r, 1),
                    sheet.cell_value(r, 2),
                    sheet.cell_value(r, 3),
                    sheet.cell_value(r, 5),
                ))

        stocks = []
        for raw_code, raw_name, raw_market, raw_sector in rows:
            if raw_code is None or raw_name is None:
                continue
            code = (
                str(int(raw_code))
                if isinstance(raw_code, (int, float)) and float(raw_code).is_integer()
                else str(raw_code).strip()
            )
            name = str(raw_name).strip()
            market_raw = str(raw_market or "").strip()
            sector33 = str(raw_sector or "").strip()
            if not code or not name:
                continue
            if "プライム" in market_raw:
                market = "プライム"
            elif "スタンダード" in market_raw:
                market = "スタンダード"
            elif "グロース" in market_raw:
                market = "グロース"
            else:
                continue
            if sector33 in ("-", ""):
                sector33 = "その他"
            stocks.append([code, name, sector33, market])

        if len(stocks) >= 1000:
            now_date = datetime.datetime.now(JST).strftime("%Y-%m-%d")
            payload = {
                "updatedAt": now_date,
                "count": len(stocks),
                "source": "JPX 東証上場銘柄一覧",
                "stocks": stocks,
            }
            os.makedirs(DATA_DIR, exist_ok=True)
            with open(TSE_STOCKS_PATH, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
            print(f"[tse] saved {len(stocks)} TSE listed companies from JPX")
        else:
            print(f"[tse] unexpected row count ({len(stocks)}); keeping existing tse_stocks.json")
    except Exception as e:
        print(f"[tse] failed to fetch/parse JPX file: {e}")


if __name__ == "__main__":
    update_market()
    update_news()
    update_tse_stocks()
