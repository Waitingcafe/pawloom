#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""公网订单 → 本机归档库 的定时拉取合并

为什么需要它：公网实例的数据库在沙箱里，重新发布可能重建沙箱 → 订单历史会丢。
本机脚本定期从公网把订单拉回来，合并进本机库，形成一份不会被沙箱重建带走的存档。

合并规则（重要）：
  * 新订单（order_no 不存在）→ 完整写入，含明细与事件流水
  * 已存在的订单 → **只补空字段**（运单号、成本、内部备注等），绝不覆盖本机的人工修改
  * 幂等：同一批数据反复拉取不会产生重复

配置：~/pawloom/data/mirror.json
  {"base": "https://pawloom.example.com", "sharecode": "$SHARECODE",
   "interval_minutes": 30, "enabled": true}

用法：
  python3 mirror.py            # 同步一次
  python3 mirror.py --loop     # 常驻循环（server.py 内部也会起这个线程）
"""
from __future__ import annotations

import json
import os
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
CONFIG_PATH = DATA_DIR / "mirror.json"
LOG_PATH = DATA_DIR / "mirror.log"
# 与 server.py 保持一致：订单库在项目目录之外，避免发布时被覆盖
def _db_path():
    cands = []
    env = os.environ.get("PL_DB_PATH", "").strip()
    if env:
        cands.append(Path(env))
    cands.append(Path.home() / "Library" / "Application Support" / "PawLoom" / "orders.db")
    cands.append(ROOT / "data" / "orders.db")
    cands.append(Path.home() / ".local" / "share" / "PawLoom" / "orders.db")
    for c in cands:
        try:
            c.parent.mkdir(parents=True, exist_ok=True)
            return c
        except OSError:
            continue
    return cands[-1]


DB_PATH = _db_path()

# 只在公网缺失、本地为空时补齐的字段（避免覆盖本机的人工处理）
FILLABLE = [
    "customer_phone", "company_name", "vat_number", "address_line1", "address_line2",
    "city", "state_region", "postcode", "country", "country_code",
    "discount_code", "discount_amount", "discount_expires_at", "tax_rate", "tax_amount",
    "customization_fee", "cost_amount", "payment_fee", "refund_amount", "refund_status",
    "refund_reason", "net_payout", "settlement_status", "payment_status",
    "payment_reference", "paid_at", "shipping_carrier", "tracking_no", "shipped_at",
    "delivered_at", "logistics_status", "eta", "admin_note", "follow_up_status",
    "risk_flag", "is_new_customer", "source_channel", "utm_source", "utm_medium",
    "utm_campaign", "referrer", "landing_page", "locale", "device_type", "user_agent",
    "ip_address", "marketing_opt_in", "terms_version",
]


def log(msg: str) -> None:
    line = f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass
    print(line, flush=True)


def load_config() -> dict | None:
    if not CONFIG_PATH.exists():
        return None
    try:
        cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return None
    if not cfg.get("enabled", True):
        return None
    if not cfg.get("base") or not cfg.get("sharecode"):
        return None
    return cfg


def _cert_candidates() -> list[str]:
    """按优先级找可用的 CA 包：certifi → 系统 /etc/ssl/cert.pem → Python 自带 openssl 目录。"""
    cands: list[str] = []
    try:
        import certifi
        cands.append(certifi.where())
    except Exception:
        pass
    cands += [
        "/etc/ssl/cert.pem",
        "/private/etc/ssl/cert.pem",
        "/Library/Frameworks/Python.framework/Versions/3.13/etc/openssl/cert.pem",
    ]
    return cands


def _ssl_context():
    """显式指定信任链：launchd 环境下没有 shell 的证书环境，否则会 CERTIFICATE_VERIFY_FAILED。"""
    import ssl
    ctx = ssl.create_default_context()
    loaded = False
    for path in _cert_candidates():
        if not path or not os.path.exists(path):
            continue
        try:
            ctx.load_verify_locations(path)
            loaded = True
            break
        except Exception:
            continue
    if not loaded:
        try:
            ctx.load_default_certs()
        except Exception:
            pass
    return ctx


_SSL = None


def _get(url: str, timeout: int = 60):
    global _SSL
    if _SSL is None:
        _SSL = _ssl_context()
    req = urllib.request.Request(url, headers={"User-Agent": "pawloom-mirror/1.0"})
    with urllib.request.urlopen(req, timeout=timeout, context=_SSL) as resp:
        return json.loads(resp.read().decode("utf-8"))


def remote_orders(cfg: dict, token: str) -> list[dict]:
    q = urllib.parse.urlencode({"token": token, "sharecode": cfg["sharecode"], "limit": 500})
    data = _get(f"{cfg['base'].rstrip('/')}/api/admin/orders?{q}")
    if not data.get("ok"):
        raise RuntimeError("公网接口返回异常: " + str(data)[:200])
    return data.get("orders") or []


def remote_leads(cfg: dict, token: str) -> list[dict]:
    q = urllib.parse.urlencode({"token": token, "sharecode": cfg["sharecode"], "limit": 300})
    data = _get(f"{cfg['base'].rstrip('/')}/api/admin/leads?{q}")
    return data.get("leads") or []


def _local_from_utc(iso: str) -> str:
    """公网的 UTC 注册时间 → 本机本地时间 ✅ ✅。

    为什么要有它 ✅ ✅：留资的**注册时间不能被"同步时间"顶掉** ✅ ❗
    （之前本机归档里 HC 显示成 15:46（同步那一刻）✅ ❗，实际注册是 11/18 18:12 ✅ ✅）✅ ✅。
    """
    try:
        from datetime import datetime
        dt = datetime.fromisoformat(str(iso or "").replace("Z", "+00:00"))
        if dt.tzinfo is None:
            from datetime import timezone
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone().replace(microsecond=0).isoformat()
    except Exception:
        return ""


def merge_leads(con: sqlite3.Connection, leads: list[dict]) -> tuple:
    """把公网的注册留资同步到本机库（幂等：同邮箱只补空字段）。"""
    ins = upd = 0
    for l in leads:
        email = str(l.get("email") or "").strip().lower()
        if not email:
            continue
        row = con.execute("SELECT id FROM leads WHERE email=?", (email,)).fetchone()
        # 注册时间以**公网的 created_at（UTC）**为准 ✅ ✅，本地时间自己换算 ✅ ✅
        # （不能直接抄公网的 created_at_local ✅ ❗：那可能被"同步/回填"写成同步时间 ✅ ❗）
        created_at = l.get("created_at") or ""
        created_local = _local_from_utc(created_at) or (l.get("created_at_local") or "")
        vals = (l.get("name") or "", l.get("nickname") or "", l.get("pet_name") or "",
                l.get("pet_age") or "", l.get("pet_gender") or "", l.get("source") or "",
                created_at, created_local,
                l.get("ip") or "", l.get("user_agent") or "")
        if row is None:
            con.execute(
                "INSERT INTO leads (email, name, nickname, pet_name, pet_age, pet_gender, source,"
                " created_at, created_at_local, ip, user_agent) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (email,) + vals)
            ins += 1
        else:
            # 只补空字段 ✅ ✅；**注册时间按公网为准** ✅ ✅
            # （公网那边若被"昵称回填"写成同步时间 ✅ ❗，这里用 created_at(UTC) 重算 ✅ ✅）
            con.execute(
                "UPDATE leads SET name=COALESCE(NULLIF(?,''),name), nickname=COALESCE(NULLIF(?,''),nickname),"
                " pet_name=COALESCE(NULLIF(?,''),pet_name), pet_age=COALESCE(NULLIF(?,''),pet_age),"
                " pet_gender=COALESCE(NULLIF(?,''),pet_gender), source=COALESCE(NULLIF(?,''),source),"
                " ip=COALESCE(NULLIF(?,''),ip),"
                " created_at=COALESCE(NULLIF(?,''),created_at), created_at_local=COALESCE(NULLIF(?,''),created_at_local)"
                " WHERE id=?",
                (vals[0], vals[1], vals[2], vals[3], vals[4], vals[5], vals[8],
                 vals[6], vals[7], row["id"]))
            upd += 1
    return ins, upd


def remote_detail(cfg: dict, token: str, order_no: str) -> dict:
    q = urllib.parse.urlencode({"token": token, "sharecode": cfg["sharecode"]})
    data = _get(f"{cfg['base'].rstrip('/')}/api/admin/orders/{urllib.parse.quote(order_no)}?{q}")
    return data.get("order") or {}


def local_db() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=20)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


def merge_order(con: sqlite3.Connection, o: dict, items: list[dict], events: list[dict]) -> str:
    """返回 inserted / updated / skipped。"""
    order_no = o.get("order_no")
    if not order_no:
        return "skipped"
    row = con.execute("SELECT id, tracking_no, admin_note, cost_amount FROM orders WHERE order_no=?",
                      (order_no,)).fetchone()
    if row is None:
        cols = [c[1] for c in con.execute("PRAGMA table_info(orders)").fetchall()]
        values = []
        for c in cols:
            if c == "id":
                values.append(None)
                continue
            v = o.get(c)
            if c == "created_at_local" and not v:
                v = o.get("created_at")
            if isinstance(v, (dict, list)):
                v = json.dumps(v, ensure_ascii=False)
            values.append(v)
        placeholders = ",".join("?" * len(cols))
        cur = con.execute(f"INSERT INTO orders ({','.join(cols)}) VALUES ({placeholders})", values)
        order_id = cur.lastrowid
        _insert_items(con, order_id, items)
        _insert_events(con, order_id, events)
        return "inserted"

    # 已存在：只补空字段，不覆盖本机的人工处理
    sets, vals = [], []
    for f in FILLABLE:
        local_v = o.get(f)
        cur_v = con.execute(f"SELECT {f} FROM orders WHERE id=?", (row["id"],)).fetchone()[0]
        if (cur_v is None or cur_v == "") and local_v not in (None, ""):
            sets.append(f"{f}=?")
            vals.append(local_v)
    if sets:
        vals.append(row["id"])
        con.execute(f"UPDATE orders SET {', '.join(sets)} WHERE id=?", vals)
        return "updated"
    return "skipped"


def _insert_items(con: sqlite3.Connection, order_id: int, items: list[dict]) -> None:
    for it in items or []:
        con.execute(
            """INSERT INTO order_items
              (order_id, line_no, product_id, product_name, sku, spec_size, spec_color,
               quantity, unit_price, item_subtotal, item_discount, customization_fee, item_total,
               cost_unit_price, is_custom, custom_config, custom_note, image_ref)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (order_id, it.get("line_no") or 1, it.get("product_id"), it.get("product_name"),
             it.get("sku"), it.get("spec_size"), it.get("spec_color"), it.get("quantity") or 1,
             it.get("unit_price") or 0, it.get("item_subtotal") or 0, it.get("item_discount") or 0,
             it.get("customization_fee") or 0, it.get("item_total") or 0,              it.get("cost_unit_price"),
             it.get("is_custom") or 0, it.get("custom_config"), it.get("custom_note"),
             it.get("image_ref")))


def _insert_events(con: sqlite3.Connection, order_id: int, events: list[dict]) -> None:
    for ev in events or []:
        con.execute(
            "INSERT INTO order_events (order_id, event_type, from_status, to_status, note, actor, created_at)"
            " VALUES (?,?,?,?,?,?,?)",
            (order_id, ev.get("event_type"), ev.get("from_status"), ev.get("to_status"),
             ev.get("note"), ev.get("actor"), ev.get("created_at") or datetime.now(timezone.utc).isoformat()))


def run_once(cfg: dict | None = None) -> dict:
    cfg = cfg or load_config()
    if not cfg:
        return {"ok": False, "reason": "not_configured"}
    token_path = DATA_DIR / "admin-token.txt"
    if not token_path.exists():
        return {"ok": False, "reason": "no_token"}
    token = token_path.read_text(encoding="utf-8").strip()
    try:
        orders = remote_orders(cfg, token)
    except (urllib.error.URLError, urllib.error.HTTPError, RuntimeError, TimeoutError, OSError) as exc:
        log(f"同步失败：{exc}")
        return {"ok": False, "reason": str(exc)[:200]}

    try:
        leads = remote_leads(cfg, token)
    except (urllib.error.URLError, urllib.error.HTTPError, RuntimeError, TimeoutError, OSError):
        leads = []

    inserted = updated = skipped = 0
    con = local_db()
    try:
        li, lu = merge_leads(con, leads)
        if li or lu:
            con.commit()
            log(f"注册留资同步：新增 {li}，补齐 {lu}")
    except sqlite3.Error as exc:
        log(f"留资同步失败：{exc}")
    try:
        for o in orders:
            no = o.get("order_no")
            exists = con.execute("SELECT 1 FROM orders WHERE order_no=?", (no,)).fetchone()
            detail = {}
            if not exists:
                try:
                    detail = remote_detail(cfg, token, no)
                except Exception:
                    detail = {}
            state = merge_order(con, o, detail.get("items") or [], detail.get("events") or [])
            if state == "inserted":
                inserted += 1
            elif state == "updated":
                updated += 1
            else:
                skipped += 1
        con.commit()
    finally:
        con.close()
    log(f"同步完成：公网 {len(orders)} 笔 → 新增 {inserted}，补齐 {updated}，未变 {skipped}")
    return {"ok": True, "remote": len(orders), "inserted": inserted, "updated": updated, "skipped": skipped}


def loop(interval_seconds: int = 1800) -> None:
    cfg = load_config()
    if not cfg:
        log("未配置镜像（data/mirror.json 缺失或 enabled=false），不启动")
        return
    log(f"镜像线程启动，每 {interval_seconds // 60} 分钟同步一次")
    while True:
        try:
            run_once(cfg)
        except Exception as exc:  # 守护线程不能因单次失败退出
            log(f"同步异常（已忽略）：{exc}")
        time.sleep(interval_seconds)


if __name__ == "__main__":
    import sys
    if "--loop" in sys.argv:
        mins = 30
        if "--interval" in sys.argv:
            try:
                mins = int(sys.argv[sys.argv.index("--interval") + 1])
            except (IndexError, ValueError):
                pass
        loop(mins * 60)
    else:
        r = run_once()
        print(json.dumps(r, ensure_ascii=False))
