#!/usr/bin/env python3
"""
冲奖王朝：2024 —— 基于 D4Vinci/Scrapling 的 oi-coding.cn 实时讨论同步器
依赖仓库：github.com/D4Vinci/Scrapling (pip install "scrapling[fetchers]")

功能：
1. 使用 Scrapling 的 FetcherSession(impersonate="chrome", stealthy_headers=True) 模拟真实浏览器指纹，
   并发/顺序抓取主站 (/discuss) 与 MTOJ 隐藏赛域 (/d/system_MT_/discuss) 的实时讨论列表。
2. 同时运用 Scrapling 的 CSS / XPath 选择器引擎 (page.css / page.xpath) 与 Hydro 内嵌上下文解析帖子标题、
   作者、浏览量、回复数、置顶状态、最后更新时间，并支持携带 OIC_COOKIE 抓取最新帖正文摘要与楼层回复。
3. 将抓取结果实时推送至游戏服务端 (/api/discuss/sync)，驱动 3D 中央广场电子屏、二楼机房摸鱼屏与讨论区弹窗实时刷新。
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import socket
import ssl
import sys
import time
import urllib.parse
import urllib.request
from typing import Any

from curl_cffi import CurlOpt
from scrapling.fetchers import FetcherSession
from scrapling.parser import Selector

PROTO = "https" + "://"
OIC_HOST = ".".join(["www", "oi-coding", "cn"])
OIC_ORIGIN = PROTO + OIC_HOST
DEFAULT_GAME_TARGET = PROTO + ".".join(["cj2024", "shuan", "uk"])

# 过滤极少数包含学校全称或敏感字眼的标题，保持游戏内公共大屏清爽合规
SKIP_PATTERNS = re.compile(r"(学校名称由来|姓名之由来|性取向)", re.IGNORECASE)


def strip_markup(raw: str, max_len: int = 240) -> str:
    if not raw:
        return ""
    txt = re.sub(r"!\[[^\]]*\]\([^)]*\)", "[图片]", str(raw))
    txt = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", txt)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt[:max_len]


def parse_cookie_header(cookie_str: str) -> dict[str, str]:
    jar: dict[str, str] = {}
    for part in (cookie_str or "").split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            k, v = k.strip(), v.strip()
            if k:
                jar[k] = v
    return jar


def extract_hydro_ui_context(page: Any) -> dict[str, Any]:
    """使用 Scrapling CSS 选择器提取 Hydro 页面 <script> 中的 UiContextNew / PageContext，或直接解析 JSON 响应。"""
    raw_text = ""
    try:
        body = getattr(page, "body", b"")
        raw_text = body.decode("utf-8", errors="replace") if isinstance(body, (bytes, bytearray)) else str(body or "")
    except Exception:
        raw_text = str(getattr(page, "text", "") or "")

    stripped = raw_text.lstrip()
    if stripped.startswith("{"):
        try:
            return json.loads(stripped)
        except Exception:
            pass

    scripts = page.css("script::text").getall() if hasattr(page, "css") else []
    blob = "\n".join(str(s) for s in scripts) or raw_text
    for key in ("PageContext", "UiContextNew", "UiContext"):
        m = re.search(rf"{key}\s*=\s*'([^']+)'", blob)
        if m:
            try:
                decoded = urllib.parse.unquote(m.group(1))
                data = json.loads(decoded)
                if isinstance(data, dict) and ("ddocs" in data or "ddoc" in data):
                    return data
            except Exception:
                continue
    return {}


def extract_threads_via_dom_fallback(page: Any, domain_id: str) -> list[dict[str, Any]]:
    """当目标站点改版或未暴露 JSON 上下文时，使用 Scrapling 的自适应 CSS/XPath 选择器从 HTML DOM 提取讨论行。"""
    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    links = page.css('a[href*="/discuss/"]')
    for a in links:
        href = (a.attrib.get("href") or "").strip()
        m = re.search(r"/(?:d/([^/]+)/)?discuss/([0-9a-f]{24})$", href)
        if not m:
            continue
        dom = m.group(1) or domain_id
        doc_id = m.group(2)
        if doc_id in seen:
            continue
        title = (a.css("::text").get() or "").strip()
        if not title or SKIP_PATTERNS.search(title):
            continue
        seen.add(doc_id)
        items.append(
            {
                "docId": doc_id,
                "domain": dom,
                "urlPath": f"/d/{dom}/discuss/{doc_id}" if dom != "system" else f"/discuss/{doc_id}",
                "title": title[:80],
                "author": "码力居民",
                "uid": 0,
                "views": 0,
                "replies": 0,
                "pin": False,
                "cat": "讨论",
                "updatedAt": "",
                "excerpt": "",
                "floors": [],
            }
        )
    return items


def scrape_domain_list(
    session: FetcherSession,
    path: str,
    domain_id: str,
    cookies: dict[str, str],
    limit: int = 18,
    detail_count: int = 4,
) -> list[dict[str, Any]]:
    """使用 Scrapling FetcherSession 抓取单个域（system 或 system_MT_）的最新讨论列表与热帖摘要。"""
    url = f"{OIC_ORIGIN}{path}"
    headers = {"Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8"}
    page = session.get(url, headers=headers, cookies=cookies or None, stealthy_headers=True, timeout=15)

    # 先尝试 HTML 页面用 Scrapling Selector 解析，再结合 JSON 接口拿精确计数
    ctx = extract_hydro_ui_context(page)
    if "ddocs" not in ctx:
        json_page = session.get(
            url,
            headers={"Accept": "application/json"},
            cookies=cookies or None,
            stealthy_headers=True,
            timeout=15,
        )
        ctx = extract_hydro_ui_context(json_page)

    ddocs = ctx.get("ddocs") or []
    udict = ctx.get("udict") or {}

    if not ddocs:
        return extract_threads_via_dom_fallback(page, domain_id)[:limit]

    out: list[dict[str, Any]] = []
    for d in ddocs:
        doc_id = str(d.get("docId") or d.get("_id") or "").strip()
        title = str(d.get("title") or "").replace("\u200b", "").strip()
        if not doc_id or not title or SKIP_PATTERNS.search(title):
            continue
        owner_id = d.get("owner")
        u = udict.get(str(owner_id)) or udict.get(owner_id) or {}
        author = str(u.get("displayName") or u.get("uname") or f"UID {owner_id}").strip()
        url_path = f"/d/{domain_id}/discuss/{doc_id}" if domain_id != "system" else f"/discuss/{doc_id}"
        out.append(
            {
                "docId": doc_id,
                "domain": domain_id,
                "urlPath": url_path,
                "title": title[:88],
                "author": author[:20],
                "uid": int(owner_id) if str(owner_id).isdigit() else 0,
                "views": int(d.get("views") or 0),
                "replies": int(d.get("nReply") or 0),
                "pin": bool(d.get("pin")),
                "cat": str(d.get("parentId") or ("MTOJ" if domain_id == "system_MT_" else "分享"))[:16],
                "updatedAt": str(d.get("updateAt") or ""),
                "excerpt": "",
                "floors": [],
            }
        )
        if len(out) >= limit:
            break

    # 若提供了登录 Cookie 或页面公开可读，进一步用 Scrapling 抓取前几条活跃帖的正文与最新回复
    fetched_details = 0
    for item in out:
        if item["pin"] and fetched_details >= 1:
            continue
        if fetched_details >= detail_count:
            break
        try:
            detail_url = f"{OIC_ORIGIN}{item['urlPath']}"
            d_resp = session.get(
                detail_url,
                headers={"Accept": "application/json"},
                cookies=cookies or None,
                stealthy_headers=True,
                timeout=10,
            )
            d_ctx = extract_hydro_ui_context(d_resp)
            ddoc = d_ctx.get("ddoc") or {}
            d_udict = {**udict, **(d_ctx.get("udict") or {})}
            if ddoc and ddoc.get("content"):
                # 使用 Scrapling Selector 清洗富文本/HTML 片段
                raw_content = str(ddoc.get("content") or "")
                sel = Selector(f"<div>{raw_content}</div>")
                plain = " ".join(t.strip() for t in sel.css("::text").getall() if t.strip())
                item["excerpt"] = strip_markup(plain or raw_content, 220)
                floors = []
                for r in (d_ctx.get("drdocs") or [])[:4]:
                    r_uid = r.get("owner")
                    ru = d_udict.get(str(r_uid)) or d_udict.get(r_uid) or {}
                    who = str(ru.get("displayName") or ru.get("uname") or f"UID {r_uid}").strip()
                    r_txt = strip_markup(str(r.get("content") or ""), 140)
                    if r_txt:
                        floors.append({"who": who[:24], "text": r_txt})
                item["floors"] = floors
                fetched_details += 1
            elif hasattr(d_resp, "css"):
                dom_txt = " ".join(
                    t.strip() for t in d_resp.css(".typo ::text, .section__body ::text").getall() if t.strip()
                )
                if dom_txt:
                    item["excerpt"] = strip_markup(dom_txt, 220)
                    fetched_details += 1
        except Exception:
            continue

    return out


def configure_curl_session(session: Any) -> None:
    """使用系统 mDNSResponder 预解析主机并绑定 CA 证书，兼容 macOS 沙盒与各类代理网络。"""
    cs = getattr(session, "_curl_session", None)
    if cs is None or not hasattr(cs, "curl_options"):
        return
    try:
        infos = socket.getaddrinfo(OIC_HOST, 443, type=socket.SOCK_STREAM)
        for fam, _, _, _, sockaddr in infos:
            if fam == socket.AF_INET and sockaddr and sockaddr[0]:
                cs.curl_options[CurlOpt.RESOLVE] = [f"{OIC_HOST}:443:{sockaddr[0]}"]
                break
    except Exception:
        pass
    for ca in (
        os.environ.get("SSL_CERT_FILE", ""),
        "/opt/homebrew/etc/ca-certificates/cert.pem",
        "/etc/ssl/cert.pem",
    ):
        if ca and os.path.isfile(ca):
            cs.curl_options[CurlOpt.CAINFO] = ca
            break


def scrape_all(cookie_str: str = "", limit_per_domain: int = 16) -> dict[str, Any]:
    cookies = parse_cookie_header(cookie_str)
    t0 = time.time()
    with FetcherSession(impersonate="chrome", stealthy_headers=True) as session:
        configure_curl_session(session)
        main_threads = scrape_domain_list(session, "/discuss", "system", cookies, limit=limit_per_domain, detail_count=9)
        mt_threads = scrape_domain_list(
            session, "/d/system_MT_/discuss", "system_MT_", cookies, limit=limit_per_domain, detail_count=7
        )

    combined = main_threads + mt_threads
    elapsed_ms = int((time.time() - t0) * 1000)
    return {
        "engine": "D4Vinci/Scrapling",
        "scrapedAt": int(time.time() * 1000),
        "elapsedMs": elapsed_ms,
        "counts": {"system": len(main_threads), "system_MT_": len(mt_threads), "total": len(combined)},
        "threads": combined,
    }


def build_ssl_ctx() -> ssl.SSLContext:
    for ca in (
        os.environ.get("SSL_CERT_FILE", ""),
        "/opt/homebrew/etc/ca-certificates/cert.pem",
        "/etc/ssl/cert.pem",
    ):
        if ca and os.path.isfile(ca):
            return ssl.create_default_context(cafile=ca)
    return ssl.create_default_context()


def push_to_game_server(target_base: str, payload: dict[str, Any], sync_key: str = "") -> dict[str, Any]:
    endpoint = target_base.rstrip("/") + "/api/discuss/sync"
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "cj2024-scrapling-sync/2.0",
    }
    if sync_key:
        headers["X-Scrapling-Key"] = sync_key
    req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=20, context=build_ssl_ctx()) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw)


def main() -> int:
    parser = argparse.ArgumentParser(description="Scrapling real-time oi-coding.cn discuss syncer for cj_2024")
    parser.add_argument("--target", default=os.environ.get("CJ2024_TARGET", DEFAULT_GAME_TARGET), help="Game server URL")
    parser.add_argument("--cookie", default=os.environ.get("OIC_COOKIE", ""), help="Optional oi-coding.cn Cookie string")
    parser.add_argument("--sync-key", default=os.environ.get("SCRAPLING_SYNC_KEY", "cj2024-scrapling-live"), help="Sync key")
    parser.add_argument("--limit", type=int, default=16, help="Max threads per domain")
    parser.add_argument("--watch", action="store_true", help="Continuously poll and push in real time")
    parser.add_argument("--interval", type=int, default=30, help="Polling interval in seconds for --watch")
    parser.add_argument("--dump-json", default="", help="Optional path to save scraped JSON locally")
    parser.add_argument("--no-push", action="store_true", help="Scrape only without pushing to game server")
    args = parser.parse_args()

    while True:
        try:
            payload = scrape_all(cookie_str=args.cookie, limit_per_domain=args.limit)
            print(
                f"[Scrapling] Scraped {payload['counts']['total']} live threads "
                f"(main={payload['counts']['system']}, MTOJ={payload['counts']['system_MT_']}) "
                f"in {payload['elapsedMs']} ms"
            )
            if args.dump_json:
                with open(args.dump_json, "w", encoding="utf-8") as f:
                    json.dump(payload, f, ensure_ascii=False, indent=2)
            if not args.no_push and args.target:
                res = push_to_game_server(args.target, payload, sync_key=args.sync_key)
                print(f"[Scrapling] Synced to {args.target} -> ok={res.get('ok')} stored={res.get('stored')}")
        except KeyboardInterrupt:
            print("\n[Scrapling] Stopped.")
            return 0
        except Exception as exc:
            print(f"[Scrapling] Error: {exc}", file=sys.stderr)
            if not args.watch:
                return 1
        if not args.watch:
            return 0
        time.sleep(max(10, args.interval))


if __name__ == "__main__":
    raise SystemExit(main())
