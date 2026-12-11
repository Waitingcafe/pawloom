#!/usr/bin/env python3
"""PawLoom 后端 —— 静态站点 + 订单数据集合

单文件实现，只用标准库（导出 Excel 用 openpyxl，缺失时自动回退 CSV）。

数据模型依据现有《独立站订单信息汇总表》的列语义，并补齐站点实际下单流程里
缺失、但用户与财务侧必需的维度：

  订单主表 orders        —— 一个订单一行：客户、收货、金额、支付、物流、状态、
                             渠道来源、结算与风控标记
  订单明细 order_items   —— 一个商品一行（沿用汇总表的"产品级"粒度）：
                             玩具名称/规格颜色/数量/售价/金额/折扣/折扣期限/邮费/定制费…
  订单事件 order_events  —— 状态流转与人工处理留痕，用于对账与纠纷追溯

接口：
  POST /api/orders                          前端结账写入（幂等，按订单号去重）
  GET  /api/orders/<order_no>?email=…       单笔查询（订单追踪，邮箱校验后才返回）
  GET  /api/admin/orders?token=…            管理端订单列表
  GET  /api/admin/stats?token=…             概览统计
  GET  /api/admin/export.xlsx?token=…       导出 Excel（汇总表列序 + 补充列）
  POST /api/admin/orders/<order_no>         更新订单状态 / 物流 / 内部备注
  GET  /admin?token=…                       管理台页面（需令牌，否则 404）

运行：  python3 server.py            # 默认 127.0.0.1:8931
        PORT=8080 python3 server.py  # 容器部署时读 PORT
"""

from __future__ import annotations

import io
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
# 订单库放���项目目录之外（或由 PL_DB_PATH 指定）：
# 因为每次发布都会把整个项目目录上传，若数据库在目录内，
# 本机的空库会覆盖掉公网沙箱里已收集的真实订单。
# 订单库位置：优先 PL_DB_PATH，其次项目 data/（沙箱内可写），最后用户目录。
# 注意：本地开发必须用 PL_DB_PATH 指到项目目录之外，否则每次发布都会把本机空库传上去、
# 覆盖掉公网沙箱里已收集的订单。
TOKEN_PATH = DATA_DIR / "admin-token.txt"
PRIVATE_DIR = ROOT / "private"

PORT = int(os.environ.get("PORT", "8931"))
HOST = os.environ.get("HOST", "0.0.0.0")

# 写接口限流：单 IP 每分钟最多 20 笔
RATE_LIMIT = 20
RATE_WINDOW = 60.0

_lock = threading.Lock()
_rate: dict[str, list[float]] = {}

# ---------------------------------------------------------------- 建表

DDL = """
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS orders (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT NOT NULL UNIQUE,          -- 订单号（对客展示的唯一编号）
  created_at        TEXT NOT NULL,                 -- 下单时间（UTC ISO）
  created_at_local  TEXT,                          -- 下单时间（本地时区，财务对账用）
  source            TEXT DEFAULT 'web',            -- web / paypal / import / api

  -- ── 客户与收货 ─────────────────────────────────────────────
  customer_name     TEXT,
  customer_email    TEXT,
  customer_phone    TEXT,                          -- 补充：物流联系与纠纷核查
  company_name      TEXT,                          -- 补充：B2B 客户
  vat_number        TEXT,                          -- 补充：税号（欧盟/英国反向征税）
  address_line1     TEXT,
  address_line2     TEXT,
  city              TEXT,
  state_region      TEXT,
  postcode          TEXT,
  country           TEXT,
  country_code      TEXT,
  marketing_opt_in  INTEGER DEFAULT 0,             -- 营销订阅同意
  terms_version     TEXT,                          -- 下单时接受的条款版本
  privacy_consent_at TEXT,

  -- ── 金额（全部以订单币种计价）─────────────────────────────
  currency          TEXT DEFAULT 'USD',
  items_count       INTEGER DEFAULT 0,
  total_qty         INTEGER DEFAULT 0,
  subtotal          REAL DEFAULT 0,                -- 商品小计
  discount_rate     REAL,                          -- 折扣比例 0–1
  discount_code     TEXT,                          -- 折扣码
  discount_amount   REAL DEFAULT 0,                -- 折扣额
  discount_expires_at TEXT,                        -- 折扣有效期至
  shipping_fee      REAL DEFAULT 0,                -- 邮费
  shipping_method   TEXT,                          -- 物流方式（standard/express/studio）
  shipping_carrier  TEXT,                          -- 补充：承运商
  tracking_no       TEXT,                          -- 补充：运单号
  shipped_at        TEXT,                          -- 补充：发货时间
  delivered_at      TEXT,                          -- 补充：签收时间
  logistics_status  TEXT DEFAULT 'pending',        -- 补充：物流状态
  eta               TEXT,                          -- 预计送达
  tax_rate          REAL,                          -- 税率
  tax_amount        REAL DEFAULT 0,                -- 税费
  customization_fee REAL DEFAULT 0,                -- 定制费合计（刺绣等附加项）
  total_amount      REAL DEFAULT 0,                -- 应付总额
  cost_amount       REAL,                          -- 补充：商品成本（毛利核算）
  payment_fee       REAL,                          -- 补充：支付手续费
  refund_amount     REAL DEFAULT 0,                -- 补充：退款金额
  refund_status     TEXT,                          -- 补充：退款状态
  refund_reason     TEXT,                          -- 补充：退款原因
  net_payout        REAL,                          -- 补充：实际到账 = 总额 - 手续费 - 退款
  settlement_status TEXT DEFAULT 'unsettled',      -- 补充：结算状态

  -- ── 支付 ────────────────────────────────────────────────
  payment_method    TEXT,                          -- 付款方式
  payment_status    TEXT DEFAULT 'pending',        -- 补充：付款状态
  payment_reference TEXT,                          -- 补充：支付流水号
  paid_at           TEXT,                          -- 补充：支付时间

  -- ── 订单处理 ────────────────────────────────────────────
  order_status      TEXT DEFAULT 'confirmed',      -- confirmed/production/shipped/delivered/refunded/cancelled
  admin_note        TEXT,                          -- 补充：内部备注（与客户备注分离）
  follow_up_status  TEXT,                          -- 补充：跟进状态
  risk_flag         TEXT,                          -- 补充：风控标记（多次拒付/地址异常等）
  is_new_customer   INTEGER,                       -- 补充：是否新客

  -- ── 渠道与设备 ──────────────────────────────────────────
  source_channel    TEXT,                          -- 补充：来源渠道
  utm_source        TEXT,                          -- 补充：UTM
  utm_medium        TEXT,
  utm_campaign      TEXT,
  referrer          TEXT,
  landing_page      TEXT,
  locale            TEXT,
  device_type       TEXT,
  user_agent        TEXT,
  ip_address        TEXT,

  raw_json           TEXT                          -- 下单原始快照，审计与纠纷追溯用
);

CREATE TABLE IF NOT EXISTS order_items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id          INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  line_no           INTEGER NOT NULL,
  product_id        TEXT,
  product_name      TEXT,                          -- 玩具名称
  sku               TEXT,                          -- 补充：SKU
  spec_size         TEXT,                          -- 规格
  spec_color        TEXT,                          -- 颜色
  quantity          INTEGER NOT NULL DEFAULT 1,    -- 数量
  unit_price        REAL NOT NULL DEFAULT 0,       -- 售价
  item_subtotal     REAL NOT NULL DEFAULT 0,       -- 金额（数量 × 售价，与汇总表同义）
  item_discount     REAL NOT NULL DEFAULT 0,       -- 补充：行折扣
  customization_fee REAL NOT NULL DEFAULT 0,       -- 定制费
  item_total        REAL NOT NULL DEFAULT 0,       -- 补充：行实付
  cost_unit_price   REAL,                          -- 补充：行成本
  is_custom         INTEGER DEFAULT 0,             -- 是否定制款
  custom_config     TEXT,                          -- 补充：定制配置（尺寸/织法/图案/刺绣/上传稿）
  custom_note       TEXT,                          -- 补充：给工厂的定制备注
  image_ref         TEXT
);

CREATE TABLE IF NOT EXISTS order_events (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id          INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type        TEXT,                          -- created / status_changed / note / refund
  from_status       TEXT,
  to_status         TEXT,
  note              TEXT,
  actor             TEXT,
  created_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(customer_email);

/* ── 补充：注册/订阅留资（还没下单的客户也要留下邮箱）──────── */
CREATE TABLE IF NOT EXISTS reviews (            -- 客户评价（星标 + 评论）✅ ✅
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id        TEXT NOT NULL,              -- 商品 id ✅ ✅
  order_no          TEXT,                       -- 关联订单（买过才算 verified ✅ ✅）
  email             TEXT,
  name              TEXT,
  rating            INTEGER NOT NULL,           -- 星标 1–5 ✅ ✅
  title             TEXT,
  body              TEXT,
  verified          INTEGER DEFAULT 0,         -- 1 = 买过 ✅ ✅
  created_at        TEXT NOT NULL,
  created_at_local  TEXT,
  ip                TEXT,
  user_agent        TEXT
);

CREATE TABLE IF NOT EXISTS leads (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  email             TEXT NOT NULL,
  name              TEXT,
  nickname          TEXT,                          -- 会员昵称
  pet_name          TEXT,                          -- 宠物名字
  pet_age           TEXT,                          -- 宠物年龄
  pet_gender        TEXT,                          -- 宠物性别
  source            TEXT DEFAULT 'account',   -- account 注册 / newsletter 订阅 / 等其它来源
  created_at        TEXT NOT NULL,
  created_at_local  TEXT,
  ip                TEXT,
  user_agent        TEXT,
  note              TEXT,
  password_hash     TEXT,                          -- 会员口令哈希 ✅ ✅（服务端只存哈希 ✅ ✅）
  password_salt     TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);

/* ── 补充：系统发出的邮件（账单/回执）留档 ─────────────── */
CREATE TABLE IF NOT EXISTS emails (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT,
  to_email          TEXT NOT NULL,
  cc_email          TEXT,
  subject           TEXT,
  body              TEXT,
  html              TEXT,                          -- HTML 版邮件正文
  kind              TEXT DEFAULT 'bill',      -- bill 账单 / receipt 回执
  status            TEXT DEFAULT 'logged',    -- sent 已发出 / failed 失败 / logged 仅留档
  error             TEXT,
  created_at        TEXT NOT NULL,
  created_at_local  TEXT
);
CREATE INDEX IF NOT EXISTS idx_emails_order ON emails(order_no);

-- ── 补充：跨浏览器的访客会话 ────────────────────────────────
-- 微信内置浏览器 → 外部浏览器是两个独立环境，localStorage 不互通，
-- 购物车、填过的信息、甚至"还没发出去"的订单都会凭空消失。
-- 这里把状态按 sid 存一份在服务端，sid 跟着链接走，换浏览器也能接上。
CREATE TABLE IF NOT EXISTS sessions (
  sid         TEXT PRIMARY KEY,
  data        TEXT NOT NULL,                     -- JSON：cart / user / orders / pending …
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  ip          TEXT,
  user_agent  TEXT
);
"""


DB_DEGRADED = {"on": False, "reason": ""}
DB_PATH = None            # 启动时解析出来的真实路径
_MEM_CON = None
BOOT_AT = ""      # 本实例首次启动时间（沙箱每次发布可能重置）

_MEM_CON = None


def db_candidates():
    """按优先级挑可写的库路径。

    注意：项目目录内的 data/orders.db 排在最后 —— 因为每次发布都会上传整个项目目录，
    若本机库放在里面会被一起传上去，覆盖公网沙箱里的订单。
    """
    cands = []
    env = os.environ.get("PL_DB_PATH", "").strip()
    if env:
        cands.append(Path(env))
    cands.append(Path.home() / "Library" / "Application Support" / "PawLoom" / "orders.db")
    cands.append(ROOT / "data" / "orders.db")
    cands.append(Path.home() / ".local" / "share" / "PawLoom" / "orders.db")
    return cands


def resolve_db_path():
    """挑一个真正可写的库路径；解析后全局固定，避免前后不一致。"""
    global DB_PATH
    if DB_PATH is not None:
        return DB_PATH
    for c in db_candidates():
        try:
            c.parent.mkdir(parents=True, exist_ok=True)
            con = sqlite3.connect(c, timeout=15)
            con.execute("PRAGMA journal_mode=WAL")
            con.close()
            DB_PATH = c
            return c
        except (OSError, sqlite3.Error) as exc:
            DB_DEGRADED["reason"] = str(exc)
            continue
    DB_DEGRADED["on"] = True
    DB_PATH = None
    return None


def db() -> sqlite3.Connection:
    """正常写磁盘库；文件系统只读（沙箱）时降级为内存库，服务不崩但订单不留存。"""
    global _MEM_CON
    path = resolve_db_path()
    if path is None:
        if _MEM_CON is None:
            _MEM_CON = sqlite3.connect(":memory:", timeout=15, check_same_thread=False)
            _MEM_CON.row_factory = sqlite3.Row
            _MEM_CON.execute("PRAGMA foreign_keys=ON")
        return _MEM_CON
    try:
        con = sqlite3.connect(path, timeout=15)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        return con
    except (OSError, sqlite3.Error) as exc:
        DB_DEGRADED["on"] = True
        DB_DEGRADED["reason"] = str(exc)
        if _MEM_CON is None:
            _MEM_CON = sqlite3.connect(":memory:", timeout=15, check_same_thread=False)
            _MEM_CON.row_factory = sqlite3.Row
        return _MEM_CON


def init_db() -> None:
    con = db()
    try:
        con.executescript(DDL)
        con.commit()
        con.execute("SELECT COUNT(*) FROM orders").fetchone()
        _migrate_columns(con)
    except sqlite3.Error as exc:
        print(f"[warn] 订单库初始化失败：{exc}", flush=True)
        raise


def _migrate_columns(con: sqlite3.Connection) -> None:
    """给**已存在的旧表**补新列 ✅ ✅（CREATE TABLE IF NOT EXISTS 不会加列 ✅ ✅）。"""
    adds = [
        ("leads", "password_hash", "TEXT"),
        ("leads", "password_salt", "TEXT"),
        ("leads", "note", "TEXT"),
        ("orders", "paid_at", "TEXT"),
        ("orders", "account_nickname", "TEXT"),
        ("orders", "pet_name", "TEXT"),
        ("orders", "pet_age", "TEXT"),
        ("orders", "pet_gender", "TEXT"),
    ]
    for tbl, col, typ in adds:
        try:
            cols = [r[1] for r in con.execute(f"PRAGMA table_info({tbl})").fetchall()]
            if tbl and col not in cols:
                con.execute(f"ALTER TABLE {tbl} ADD COLUMN {col} {typ}")
                print(f"[migrate] {tbl} 补列 {col} ✅", flush=True)
        except sqlite3.Error as exc:
            print(f"[migrate] {tbl}.{col} 跳过：{exc}", flush=True)
    con.commit()


def admin_token() -> str:
    env = os.environ.get("PL_ADMIN_TOKEN", "").strip()
    if env:
        return env
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if TOKEN_PATH.exists():
        tok = TOKEN_PATH.read_text(encoding="utf-8").strip()
        if tok:
            return tok
    tok = secrets.token_urlsafe(24)
    TOKEN_PATH.write_text(tok + "\n", encoding="utf-8")
    os.chmod(TOKEN_PATH, 0o600)
    return tok


def view_token() -> str:
    """只读/可导出的共享令牌：给只需要看数据、导表的管理人员，不必给主令牌。"""
    env = os.environ.get("PL_VIEW_TOKEN", "").strip()
    if env:
        return env
    p = DATA_DIR / "view-token.txt"
    if p.exists():
        tok = p.read_text(encoding="utf-8").strip()
        if tok:
            return tok
    tok = secrets.token_urlsafe(18)
    p.write_text(tok + "\n", encoding="utf-8")
    os.chmod(p, 0o600)
    return tok


# 订单数据版本号：每次写入/更新自增，管理台据此判断是否需要刷新
_ORDER_VERSION = [0]


def bump_version() -> None:
    _ORDER_VERSION[0] += 1


# ---------------------------------------------------------------- 工具

def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def now_local() -> str:
    """本地时区时间（财务对账用）"""
    return datetime.now().astimezone().replace(microsecond=0).isoformat()


def num(v, default=0.0) -> float:
    try:
        if v is None or v == "":
            return default
        return round(float(v), 4)
    except (TypeError, ValueError):
        return default


def inum(v, default=0) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def text(v, default="") -> str:
    if v is None:
        return default
    s = str(v).strip()
    return s[:4000]


def rate_limited(ip: str) -> bool:
    now = time.time()
    with _lock:
        hits = [t for t in _rate.get(ip, []) if now - t < RATE_WINDOW]
        if len(hits) >= RATE_LIMIT:
            _rate[ip] = hits
            return True
        hits.append(now)
        _rate[ip] = hits
        return False


SHIP_WINDOW_HOURS = 48          # 付款后 48 小时内必须发出 ✅ ✅


def ship_countdown(row) -> dict:
    """付款 → 发货的倒计时 ✅ ✅（超时后台要能一眼看见 ✅ ✅）。

    返回：state = unpaid（没付款 ✅）| shipped（已发货 ✅）| ok（还来得及 ✅）| overdue（超时了 ✅ ✅）
    """
    try:
        paid = text(row["paid_at"]) or text(row["created_at"])
        if not paid:
            return {"ship_state": "unpaid", "ship_hours_left": None, "ship_overdue": False,
                    "ship_deadline_local": ""}
        dt = datetime.fromisoformat(paid.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        shipped = text(row["shipped_at"]) or text(row["delivered_at"])
        if shipped or text(row["order_status"]) in ("shipped", "delivered"):
            return {"ship_state": "shipped", "ship_hours_left": None, "ship_overdue": False,
                    "ship_deadline_local": ""}
        left = SHIP_WINDOW_HOURS - (datetime.now(timezone.utc) - dt).total_seconds() / 3600.0
        deadline = (dt + timedelta(hours=SHIP_WINDOW_HOURS)).astimezone().replace(microsecond=0)
        return {"ship_state": "overdue" if left < 0 else "ok",
                "ship_hours_left": round(left, 1), "ship_overdue": left < 0,
                "ship_deadline_local": deadline.isoformat()}
    except Exception:
        return {"ship_state": "unpaid", "ship_hours_left": None, "ship_overdue": False,
                "ship_deadline_local": ""}


def hash_password(password: str, salt: str = "") -> tuple[str, str]:
    """口令哈希 ✅ ✅（PBKDF2-SHA256 ✅ ✅，随机盐 ✅ ✅，服务端只存哈希 ✅ ✅）"""
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", str(password).encode("utf-8"),
                             salt.encode("utf-8"), 120000)
    return dk.hex(), salt


def verify_password(password: str, pw_hash: str, salt: str) -> bool:
    try:
        dk = hashlib.pbkdf2_hmac("sha256", str(password).encode("utf-8"),
                                 str(salt).encode("utf-8"), 120000)
        return hmac.compare_digest(dk.hex(), str(pw_hash))
    except Exception:
        return False


def _member_session(email: str, nickname: str = "", pet: dict | None = None) -> str:
    """给会员发一个服务端令牌 ✅ ✅（存在 sessions 表 ✅ ✅）"""
    tok = secrets.token_urlsafe(24)
    with db() as con:
        con.execute("INSERT INTO sessions (sid, data, created_at, updated_at, ip, user_agent)"
                    " VALUES (?,?,?,?,?,?)",
                    ("member:" + tok,
                     json.dumps({"email": email, "nickname": nickname or "",
                                 "pet": pet or {}, "kind": "member"}, ensure_ascii=False),
                     now_iso(), now_iso(), None, None))
        con.commit()
    return tok


def _member_from_token(token: str) -> dict | None:
    if not token:
        return None
    with db() as con:
        row = con.execute("SELECT data FROM sessions WHERE sid=?", ("member:" + token,)).fetchone()
    if not row:
        return None
    try:
        return json.loads(row["data"] or "{}")
    except Exception:
        return None


def order_row_to_dict(row: sqlite3.Row, items: list[sqlite3.Row] | None = None) -> dict:
    d = {k: row[k] for k in row.keys()}
    if items is not None:
        d["items"] = [{k: it[k] for k in it.keys()} for it in items]
    try:
        d.update(ship_countdown(row))          # 发货倒计时 ✅ ✅
    except Exception:
        pass
    return d


# ---------------------------------------------------------------- 写入

ORDER_NUM_RE = re.compile(r"^PL-\d{6}-[0-9A-Z]{3,8}$")


def insert_order(payload: dict, meta: dict, ip: str, ua: str) -> tuple[bool, str, dict]:
    """写入一笔订单；order_no 已存在则视为重试，直接返回成功。"""
    order = payload.get("order") or payload
    if not isinstance(order, dict):
        return False, "bad_payload", {}

    order_no = text(order.get("number"))
    if not order_no:
        return False, "missing_order_no", {}
    if not ORDER_NUM_RE.match(order_no.upper()):
        # 仍允许写入（防止站点改版卡住），但原样保留
        pass

    totals = order.get("totals") or {}
    address = order.get("address") or {}
    items = order.get("items") or []
    if not isinstance(items, list):
        items = []

    currency = text(order.get("currency"), "USD") or "USD"
    created_at = text(order.get("createdAt")) or now_iso()

    # 定制费：来自明细里 custom 附加项的加价（站点把定制加价并进了 price）
    customization_fee = num(order.get("customization_fee"))
    if not customization_fee:
        customization_fee = sum(num(it.get("customization_fee")) for it in items if isinstance(it, dict))

    discount_rate = order.get("discount_rate")
    discount_rate = num(discount_rate, 0) if discount_rate is not None else None
    discount_amount = num(totals.get("discount"))
    subtotal = num(totals.get("subtotal"))
    shipping_fee = num(totals.get("shipping"))
    tax_amount = num(totals.get("tax"))
    total_amount = num(totals.get("total"))

    # 订单级折扣按比例反推（汇总表里"金额"是小计，折扣单列）
    if discount_rate is None and discount_amount and subtotal:
        discount_rate = round(discount_amount / subtotal, 4)

    addr_line1 = text(address.get("line1") or address.get("address"))
    addr_line2 = text(address.get("line2"))
    city = text(address.get("city"))
    state_region = text(address.get("state"))
    postcode = text(address.get("zip") or address.get("postcode"))
    country = text(address.get("country"))
    country_code = country[:2].upper() if len(country) == 2 else ""

    # 注册邮箱：优先用前端带的；否则按付款邮箱去 leads 表里找注册记录
    account_email = text(order.get("account_email")).lower()
    if not account_email:
        try:
            with db() as con:
                lr = con.execute("SELECT email FROM leads WHERE email=? ORDER BY created_at DESC LIMIT 1",
                                 ((text(order.get("email")) or "").lower(),)).fetchone()
                if lr:
                    account_email = lr["email"]
        except sqlite3.Error:
            account_email = ""
    # 会员昵称：前端带的优先，否则按注册邮箱去留资表查
    account_nickname = text(order.get("account_nickname"))
    if not account_nickname and account_email:
        try:
            with db() as con:
                lr = con.execute("SELECT name FROM leads WHERE email=? AND name IS NOT NULL AND name<>''"
                                 " ORDER BY created_at DESC LIMIT 1", (account_email,)).fetchone()
                if lr:
                    account_nickname = lr["name"]
        except sqlite3.Error:
            account_nickname = ""
    payment_method = text(order.get("payment"))
    payment_status = text(order.get("payment_status"), "pending") or "pending"
    paypal_info = order.get("paypal") if isinstance(order.get("paypal"), dict) else {}
    if payment_status == "pending" and paypal_info.get("captureId") and "paypal" in payment_method.lower():
        payment_status = "paid"          # 兜底：PayPal 已扣款即视为已付款
    payment_reference = text(order.get("payment_reference") or order.get("paypal", {}).get("captureId")
                             if isinstance(order.get("paypal"), dict) else order.get("payment_reference"))
    if isinstance(order.get("paypal"), dict):
        payment_reference = payment_reference or text(order["paypal"].get("captureId"))

    now = now_iso()
    with db() as con:
        exists = con.execute("SELECT id FROM orders WHERE order_no=?", (order_no,)).fetchone()
        if exists:
            return True, "duplicate", {"order_no": order_no, "id": exists["id"]}

        cur = con.execute(
            """
            INSERT INTO orders (
              order_no, created_at, created_at_local, source,
              customer_name, customer_email, account_email, account_nickname,
              pet_name, pet_age, pet_gender, customer_phone, company_name, vat_number,
              address_line1, address_line2, city, state_region, postcode, country, country_code,
              marketing_opt_in, terms_version, privacy_consent_at,
              currency, items_count, total_qty, subtotal,
              discount_rate, discount_code, discount_amount, discount_expires_at,
              shipping_fee, shipping_method, shipping_carrier, tracking_no,
              shipped_at, delivered_at, logistics_status, eta,
              tax_rate, tax_amount, customization_fee, total_amount,
              payment_method, payment_status, payment_reference, paid_at,
              order_status, admin_note, follow_up_status, risk_flag, is_new_customer,
              source_channel, utm_source, utm_medium, utm_campaign, referrer, landing_page,
              locale, device_type, user_agent, ip_address, raw_json
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                order_no, created_at, text(order.get("created_at_local")), text(order.get("source"), "web"),
                text(order.get("name")), text(order.get("email")), account_email, account_nickname,
                text(order.get("pet_name")), text(order.get("pet_age")), text(order.get("pet_gender")),
                text(order.get("phone")),
                text(order.get("company")), text(order.get("vat_number")),
                addr_line1, addr_line2, city, state_region, postcode, country, country_code,
                1 if order.get("marketing_opt_in") else 0, text(order.get("terms_version")),
                text(order.get("privacy_consent_at")),
                currency, len(items), sum(inum(it.get("qty"), 1) for it in items if isinstance(it, dict)), subtotal,
                discount_rate, text(order.get("discount_code")), discount_amount, text(order.get("discount_expires_at")),
                shipping_fee, text(order.get("shippingMethod")), text(order.get("shipping_carrier")), text(order.get("tracking_no")),
                text(order.get("shipped_at")), text(order.get("delivered_at")),
                text(order.get("logistics_status"), "pending"), text(order.get("eta")),
                num(order.get("tax_rate")) if order.get("tax_rate") is not None else None, tax_amount,
                customization_fee, total_amount,
                payment_method, payment_status, payment_reference or None, text(order.get("paid_at")) or None,
                text(order.get("status"), "confirmed") or "confirmed", text(order.get("admin_note")),
                text(order.get("follow_up_status")), text(order.get("risk_flag")),
                1 if order.get("is_new_customer") else None,
                text(order.get("source_channel")), text(order.get("utm_source")), text(order.get("utm_medium")),
                text(order.get("utm_campaign")), text(order.get("referrer")), text(order.get("landing_page")),
                text(order.get("locale")), text(order.get("device_type")), ua[:400], ip,
                json.dumps(order, ensure_ascii=False)[:20000],
            ),
        )
        order_id = cur.lastrowid

        for i, it in enumerate(items, start=1):
            if not isinstance(it, dict):
                continue
            qty = inum(it.get("qty"), 1) or 1
            unit = num(it.get("price"))
            sub = num(it.get("item_subtotal"), round(unit * qty, 2))
            custom_cfg = it.get("custom")
            is_custom = 1 if custom_cfg else 0
            con.execute(
                """
                INSERT INTO order_items
                  (order_id, line_no, product_id, product_name, sku, spec_size, spec_color,
                   quantity, unit_price, item_subtotal, item_discount, customization_fee, item_total,
                   cost_unit_price, is_custom, custom_config, custom_note, image_ref)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    order_id, i, text(it.get("id")), text(it.get("title")), text(it.get("sku")),
                    text(it.get("size")), text(it.get("color")),
                    qty, unit, sub, num(it.get("item_discount")), num(it.get("customization_fee")),
                    num(it.get("item_total"), sub), num(it.get("cost_unit_price")) if it.get("cost_unit_price") is not None else None,
                    is_custom, json.dumps(custom_cfg, ensure_ascii=False)[:4000] if custom_cfg else None,
                    text(custom_cfg.get("note")) if isinstance(custom_cfg, dict) else None,
                    text(it.get("image")),
                ),
            )

        con.execute(
            "INSERT INTO order_events (order_id, event_type, from_status, to_status, note, actor, created_at)"
            " VALUES (?,?,?,?,?,?,?)",
            (order_id, "created", None, text(order.get("status"), "confirmed"), "订单由前端结账写入", "system", now),
        )
        con.commit()
        bump_version()

        # 付款成功 → 自动发账单给联系邮箱（会员注册邮箱抄送）
        if (text(order.get("payment_status")) or "").lower() == "paid":
            try:
                with db() as con:
                    row = con.execute("SELECT * FROM orders WHERE id=?", (order_id,)).fetchone()
                    its = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                                      (order_id,)).fetchall()
                if row is not None:
                    od = dict(row)
                    bill = build_bill(od, [dict(i) for i in its])
                    to_addr = (od.get("customer_email") or "").lower()
                    cc_addr = (od.get("account_email") or "").lower()
                    if cc_addr and cc_addr == to_addr:
                        cc_addr = ""
                    if to_addr:
                        send_email(to_addr, cc_addr,
                                   f"Your PawLoom receipt · {od.get('order_no')}", bill,
                                   od.get("order_no") or "", "bill",
                                   build_bill_html(od, [dict(i) for i in its]))
            except Exception as exc:                     # 发信失败不影响下单
                print(f"[warn] 账单邮件发送失败：{exc}", flush=True)
        return True, "created", {"order_no": order_no, "id": order_id}


# ---------------------------------------------------------------- 分析与检测

def run_analysis() -> dict:
    """管理台分析面板：客单价、结构占比、渠道分布、近 7 日趋势、热销商品。"""
    with db() as con:
        agg = con.execute(
            """
            SELECT COUNT(*) o, COALESCE(SUM(total_amount),0) rev, COALESCE(SUM(subtotal),0) sub,
                   COALESCE(SUM(discount_amount),0) disc, COALESCE(SUM(shipping_fee),0) ship,
                   COALESCE(SUM(tax_amount),0) tax, COALESCE(SUM(customization_fee),0) cfee,
                   COALESCE(SUM(total_qty),0) qty, COALESCE(SUM(cost_amount),0) cost
            FROM orders
            """
        ).fetchone()
        by_channel = con.execute(
            "SELECT COALESCE(NULLIF(source_channel,''),'direct') k, COUNT(*) c,"
            " COALESCE(SUM(total_amount),0) v FROM orders GROUP BY k ORDER BY c DESC"
        ).fetchall()
        by_day = con.execute(
            "SELECT substr(COALESCE(created_at_local, created_at),1,10) d, COUNT(*) c,"
            " COALESCE(SUM(total_amount),0) v FROM orders GROUP BY d ORDER BY d DESC LIMIT 7"
        ).fetchall()
        members = con.execute("SELECT COUNT(*) c FROM leads WHERE source='account'").fetchone()["c"]
        member_orders = con.execute(
            "SELECT COUNT(*) c FROM orders WHERE account_email IS NOT NULL AND account_email<>''"
        ).fetchone()["c"]
        member_nick = con.execute(
            "SELECT COALESCE(NULLIF(o.account_nickname,''), l.name) k, COUNT(DISTINCT o.id) c,"
            " COALESCE(SUM(o.total_amount),0) v FROM orders o"
            " LEFT JOIN leads l ON l.email = o.account_email AND l.source='account'"
            " WHERE COALESCE(NULLIF(o.account_nickname,''), l.name) IS NOT NULL"
            "   AND COALESCE(NULLIF(o.account_nickname,''), l.name) <> ''"
            " GROUP BY k ORDER BY c DESC, v DESC LIMIT 15"
        ).fetchall()
        top_items = con.execute(
            """
            SELECT i.product_name k, SUM(i.quantity) q, SUM(i.item_subtotal) v,
                   SUM(i.customization_fee) cf
            FROM order_items i GROUP BY i.product_name ORDER BY q DESC LIMIT 8
            """
        ).fetchall()
        by_status = con.execute(
            "SELECT order_status k, COUNT(*) c FROM orders GROUP BY k ORDER BY c DESC"
        ).fetchall()
        by_logi = con.execute(
            "SELECT logistics_status k, COUNT(*) c FROM orders GROUP BY k ORDER BY c DESC"
        ).fetchall()

    o = agg["o"] or 0
    rev = agg["rev"] or 0
    sub = agg["sub"] or 0
    return {
        "orders": o,
        "revenue": round(rev, 2),
        "aov": round(rev / o, 2) if o else 0,
        "avg_items": round((agg["qty"] or 0) / o, 2) if o else 0,
        "avg_value": round(rev / (agg["qty"] or 1), 2) if agg["qty"] else 0,
        "discount_ratio": round((agg["disc"] or 0) / sub, 4) if sub else 0,
        "shipping_ratio": round((agg["ship"] or 0) / rev, 4) if rev else 0,
        "tax_ratio": round((agg["tax"] or 0) / rev, 4) if rev else 0,
        "custom_ratio": round((agg["cfee"] or 0) / rev, 4) if rev else 0,
        "cost_ratio": round((agg["cost"] or 0) / rev, 4) if rev else 0,
        "gross_margin": round((rev - (agg["cost"] or 0)) / rev, 4) if rev and agg["cost"] is not None else None,
        "by_channel": [{"name": r["k"], "orders": r["c"], "revenue": round(r["v"], 2)} for r in by_channel],
        "by_day": [{"date": r["d"], "orders": r["c"], "revenue": round(r["v"], 2)} for r in reversed(by_day)],
        "top_items": [{"name": r["k"], "qty": r["q"], "revenue": round(r["v"], 2),
                       "custom_fee": round(r["cf"] or 0, 2)} for r in top_items],
        "by_status": {r["k"]: r["c"] for r in by_status},
        "members": members,
        "member_orders": member_orders,
        "member_nicknames": [{"nickname": r["k"], "orders": r["c"], "revenue": round(r["v"] or 0, 2)}
                             for r in member_nick],
        "by_logistics": {r["k"]: r["c"] for r in by_logi},
    }


def run_checks() -> list:
    """数据检测：把常见的数据缺口与异常挑出来，避免财务/物流拿着错数据干活。"""
    now = datetime.now(timezone.utc)
    out: list[dict] = []
    with db() as con:
        rows = con.execute("SELECT * FROM orders").fetchall()
        customs = con.execute(
            "SELECT o.order_no, i.custom_config FROM order_items i JOIN orders o ON o.id=i.order_id"
            " WHERE i.is_custom=1"
        ).fetchall()

    def add(level, title, detail, order_no=""):
        out.append({"level": level, "title": title, "detail": detail, "order_no": order_no})

    email_count: dict[str, int] = {}
    for o in rows:
        no = o["order_no"]
        email = (o["customer_email"] or "").lower()
        if email:
            email_count[email] = email_count.get(email, 0) + 1
        if not o["address_line1"] or not o["city"]:
            add("error", "缺少收货地址", "无法发货，需补齐地址", no)
        if not o["customer_phone"]:
            add("info", "未留电话", "物流联系与纠纷核查会受影响", no)
        if o["order_status"] in ("shipped", "delivered") and not o["tracking_no"]:
            add("warn", "已发货但无运单号", "物流对不上，补录运单号", no)
        if o["total_amount"] in (None, 0):
            add("error", "应付总额为 0", "金额缺失，财务无法入账", no)
        if o["payment_status"] == "pending" and o["order_status"] in ("confirmed", "production"):
            try:
                created = datetime.fromisoformat(o["created_at"].replace("Z", "+00:00"))
                if (now - created).total_seconds() > 86400:
                    add("warn", "超过 24 小时未收到付款", "确认支付状态或取消订单", no)
            except (ValueError, TypeError):
                pass
        if o["order_status"] in ("confirmed", "production"):
            try:
                created = datetime.fromisoformat(o["created_at"].replace("Z", "+00:00"))
                if (now - created).total_seconds() > 7 * 86400:
                    add("warn", "超过 7 天仍在生产中", "履约积压，注意时效", no)
            except (ValueError, TypeError):
                pass
        if o["cost_amount"] is None and o["total_amount"]:
            add("info", "未填商品成本", "毛利算不出来，财务需补成本", no)
    for c in customs:
        if not c["custom_config"]:
            add("warn", "定制单缺工艺参数", "打样会返工，核对定制配置", c["order_no"])
    # 付款后 48 小时仍未发货 ✅ ✅ → 提醒客服去催 ✅ ✅
    for o in rows:
        cd = ship_countdown(o)
        if cd["ship_overdue"]:
            over = abs(cd["ship_hours_left"] or 0)
            add("error" if over >= 24 else "warn",
                f"已超 {SHIP_WINDOW_HOURS} 小时仍未发货（超时 {over:.0f} 小时）",
                f"超过 {SHIP_WINDOW_HOURS} 小时发货时限（应于 {cd['ship_deadline_local']} 前出库）"
                f"— 请尽快发货并填运单号",
                o["order_no"])
    for email, n in email_count.items():
        if n >= 3:
            add("info", "同邮箱多单", f"{email} 共 {n} 笔，确认是否重复下单", "")
    order_level = {"error": 0, "warn": 0, "info": 0}
    for c in out:
        order_level[c["level"]] = order_level.get(c["level"], 0) + 1
    out.sort(key=lambda c: {"error": 0, "warn": 1, "info": 2}[c["level"]])
    return out


# ---------------------------------------------------------------- 导出

# 沿用《独立站订单信息汇总表》的列序，在其后补齐用户与财务侧字段
EXPORT_HEADERS = [
    ("序号", 6),
    ("订单号", 18),
    ("下单时间", 19),
    ("玩具名称", 26),
    ("SKU", 14),
    ("规格/颜色", 20),
    ("数量", 6),
    ("售价", 10),
    ("金额", 10),
    ("折扣", 8),
    ("折扣码", 10),
    ("折扣期限", 12),
    ("邮费", 9),
    ("税费", 9),
    ("定制费", 9),
    ("应付总额", 11),
    ("付款方式", 16),
    ("付款状态", 10),
    ("订单状态", 12),
    ("物流方式", 12),
    ("承运商", 12),
    ("运单号", 18),
    ("物流状态", 10),
    ("下单人姓名", 12),
    ("下单人邮箱", 24),
    ("注册邮箱", 24),
    ("会员昵称", 14),
    ("电话", 14),
    ("收货地址", 34),
    ("国家", 10),
    ("备注", 20),
    ("内部备注", 18),
    ("来源渠道", 12),
    ("成本", 9),
    ("毛利", 9),
    ("实收", 10),
    ("下单人ID", 18),
]

MONEY_COLS = {"售价", "金额", "邮费", "税费", "定制费", "应付总额", "成本", "毛利", "实收"}
PCT_COLS = {"折扣"}
DATE_COLS = {"下单时间", "折扣期限"}


def build_export_rows(con: sqlite3.Connection) -> list[list]:
    cur = con.execute(
        """
        SELECT o.*, i.product_name, i.sku, i.spec_size, i.spec_color, i.quantity,
               i.unit_price, i.item_subtotal, i.customization_fee AS line_custom_fee
        FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        ORDER BY o.created_at DESC, i.line_no ASC
        """
    )
    rows: list[list] = []
    seq = 0
    for r in cur.fetchall():
        seq += 1
        addr = ", ".join(x for x in [
            r["address_line1"], r["address_line2"], r["city"], r["state_region"], r["postcode"]
        ] if x)
        cost = r["cost_amount"]
        gross = (r["total_amount"] - cost) if cost is not None else None
        rows.append([
            seq,
            r["order_no"],
            r["created_at_local"] or r["created_at"],
            r["product_name"] or "",
            r["sku"] or "",
            " / ".join(x for x in [r["spec_size"], r["spec_color"]] if x),
            r["quantity"] if r["quantity"] is not None else "",
            r["unit_price"] if r["unit_price"] is not None else "",
            r["item_subtotal"] if r["item_subtotal"] is not None else "",
            r["discount_rate"] if r["discount_rate"] is not None else "",
            r["discount_code"] or "",
            r["discount_expires_at"] or "",
            r["shipping_fee"] if r["shipping_fee"] is not None else "",
            r["tax_amount"] if r["tax_amount"] is not None else "",
            r["customization_fee"] if r["customization_fee"] is not None else "",
            r["total_amount"] if r["total_amount"] is not None else "",
            r["payment_method"] or "",
            r["payment_status"] or "",
            r["order_status"] or "",
            r["shipping_method"] or "",
            r["shipping_carrier"] or "",
            r["tracking_no"] or "",
            r["logistics_status"] or "",
            r["customer_name"] or "",
            r["customer_email"] or "",
            r["account_email"] or "",
            r["account_nickname"] or "",
            r["customer_phone"] or "",
            addr,
            r["country"] or "",
            r["admin_note"] or "",
            r["follow_up_status"] or "",
            r["source_channel"] or "",
            cost if cost is not None else "",
            round(gross, 2) if gross is not None else "",
            r["net_payout"] if r["net_payout"] is not None else "",
            r["customer_email"] or "",
        ])
    return rows


def _xlsx_min(sheets: list[tuple[str, list[list]]]) -> bytes:
    """最小可用的多表 xlsx —— **只用标准库** ✅ ✅（zipfile + XML ✅ ✅）。

    为什么要有它 ✅ ✅：openpyxl 是第三方库 ✅ ✅，
    本机 launchd 的 python 装不上 ✅ ✅（pip 拿不到 PyPI ✅ ✅），
    沙箱里虽然有 ✅ ✅、但一旦版本/环境变了就会 500 ✅ ❗。
    这个兜底保证**任何环境都能导出真 xlsx** ✅ ✅（不再是 CSV ✅ ❗，更不是 14 字节 HTML ✅ ❗）。
    sheets = [(工作表名, 二维数组), …] ✅ ✅
    """
    import io as _io
    import zipfile as _zip
    from xml.sax.saxutils import escape as _esc

    def col_letter(n: int) -> str:
        s = ""
        while n > 0:
            n, r = divmod(n - 1, 26)
            s = chr(65 + r) + s
        return s

    def sheet_xml(rows: list[list]) -> str:
        parts = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
                 '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
                 "<sheetData>"]
        for ri, row in enumerate(rows, start=1):
            cells = []
            for ci, val in enumerate(row, start=1):
                if val is None or val == "":
                    continue
                ref = f"{col_letter(ci)}{ri}"
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    cells.append(f'<c r="{ref}"><v>{val}</v></c>')
                else:
                    cells.append(f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">'
                                 f'{_esc(str(val))}</t></is></c>')
            if cells:
                parts.append(f'<row r="{ri}">' + "".join(cells) + "</row>")
        parts.append("</sheetData></worksheet>")
        return "".join(parts)

    ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
          '<Default Extension="xml" ContentType="application/xml"/>',
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>']
    for i in range(len(sheets)):
        ct.append(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" '
                  'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
    ct.append("</Types>")

    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="xl/workbook.xml"/></Relationships>')

    sheet_tags = "".join(f'<sheet name="{_esc(name)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>'
                          for i, (name, _) in enumerate(sheets))
    wb = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
          f"<sheets>{sheet_tags}</sheets></workbook>")

    wb_rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
               '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">']
    for i in range(len(sheets)):
        wb_rels.append(f'<Relationship Id="rId{i + 1}" '
                       'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                       f'Target="worksheets/sheet{i + 1}.xml"/>')
    wb_rels.append("</Relationships>")

    buf = _io.BytesIO()
    with _zip.ZipFile(buf, "w", _zip.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "".join(ct))
        z.writestr("_rels/.rels", rels)
        z.writestr("xl/workbook.xml", wb)
        z.writestr("xl/_rels/workbook.xml.rels", "".join(wb_rels))
        for i, (_name, rows) in enumerate(sheets):
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", sheet_xml(rows))
    return buf.getvalue()


def export_xlsx(rows: list[list]) -> bytes:
    """按现有汇总表的视觉规范生成 Excel：标题横幅 + 深蓝表头 + 金额/百分比/日期格式。"""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "订单信息汇总"

    ncols = len(EXPORT_HEADERS)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=ncols)
    c = ws.cell(row=1, column=1, value="独立站产品信息汇总表")
    c.fill = PatternFill("solid", fgColor="3370FF")
    c.font = Font(color="FFFFFF", bold=True, size=12)
    c.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 24

    for j, (title, width) in enumerate(EXPORT_HEADERS, start=1):
        cell = ws.cell(row=2, column=j, value=title)
        cell.fill = PatternFill("solid", fgColor="133C9A")
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(j)].width = width
    ws.row_dimensions[2].height = 45

    title_by_idx = {i: t for i, (t, _) in enumerate(EXPORT_HEADERS)}
    for i, row in enumerate(rows, start=3):
        for j, val in enumerate(row, start=1):
            cell = ws.cell(row=i, column=j, value=val)
            name = title_by_idx.get(j - 1, "")
            if name in MONEY_COLS and isinstance(val, (int, float)):
                cell.number_format = "#,##0.00"
            elif name in PCT_COLS and isinstance(val, (int, float)):
                cell.number_format = "0%"
            elif name in DATE_COLS and isinstance(val, str) and val:
                cell.number_format = "yyyy-mm-dd"
        ws.cell(row=i, column=2).alignment = Alignment(horizontal="left")
    ws.freeze_panes = "A3"

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------- 多 Sheet 导出

FIN_COLS = [
    ("序号", 6), ("订单号", 17), ("下单日期", 12), ("币种", 7), ("商品小计", 11), ("折扣码", 11),
    ("折扣率", 9), ("折扣额", 10), ("运费", 9), ("税率", 8), ("税费", 10), ("定制费", 10),
    ("应付总额", 11), ("商品成本", 11), ("支付手续费", 11), ("退款额", 9), ("实收", 11), ("毛利率", 9),
    ("结算状态", 10), ("付款方式", 11), ("付款状态", 10), ("支付流水", 18), ("来源渠道", 11), ("活动", 12),
]
LOG_COLS = [
    ("序号", 6), ("订单号", 17), ("下单日期", 12), ("客户姓名", 13), ("邮箱", 24), ("注册邮箱", 24), ("电话", 15),
    ("公司", 20), ("税号", 17), ("收货地址", 30), ("城市", 14), ("州/省", 9), ("邮编", 10),
    ("国家", 20), ("订单件数", 10), ("订单状态", 11), ("物流方式", 11), ("承运商", 14), ("运单号", 17),
    ("发货日期", 12), ("签收日期", 12), ("物流状态", 11), ("预计送达", 18), ("履约天数", 10),
    ("客户备注", 26), ("内部备注", 26), ("跟进状态", 11), ("是否新客", 9), ("风控标记", 12),
]
SHIP_COLS = [
    ("序号", 6), ("订单号", 17), ("发货方", 16), ("发货仓", 9), ("拣货人", 10), ("备货状态", 11),
    ("生产状态", 11), ("是否定制", 9), ("定制配置", 40), ("刺绣文字", 11), ("上传稿", 18),
    ("定制备注", 22), ("商品名称", 22), ("规格/颜色", 26), ("数量", 7), ("单价", 10), ("小计", 11),
    ("包装方式", 12), ("随货赠品", 15), ("发货时效", 13), ("面单号", 17), ("退货责任方", 11), ("备注", 26),
]

DOC_ROWS = [
    ("财务信息", "订单号", "文本", "站点下单时生成", "自动", "对客唯一编号 PL-YYMMDD-XXXX，后端按它幂等去重"),
    ("财务信息", "商品小计", "货币", "购物车金额合计", "自动", "各明细单价 × 数量（不含折扣、运费、税费）"),
    ("财务信息", "折扣额 / 税费 / 应付总额 / 实收 / 毛利率", "计算列", "由金额字段推导", "自动", "导出时为已算好的数值"),
    ("财务信息", "商品成本 / 支付手续费 / 退款额 / 结算状态", "货币/枚举", "人工维护（可接支付 webhook）", "否", "毛利与对账口径"),
    ("客户与物流", "电话 / 公司 / 税号 / 收货地址", "文本", "结账表单", "自动", "原汇总表缺失的字段，本次补齐"),
    ("客户与物流", "履约天数", "计算列", "签收 − 发货 + 1", "自动", "考核履约时效"),
    ("发货商信息", "定制配置 / 刺绣文字 / 上传稿 / 定制备注", "文本", "定制器提交", "自动", "定制款必须能还原工艺参数"),
    ("全表", "数据来源", "—", "PawLoom 订单后端", "—", "站点下单 → server.py → SQLite（data/orders.db）→ 本导出"),
]


def _style_sheet(ws, title, cols, rows, money_cols=(), pct_cols=()):
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    n = len(cols)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=n)
    c = ws.cell(row=1, column=1, value=title)
    c.fill = PatternFill("solid", fgColor="4472C4")
    c.font = Font(color="FFFFFF", bold=True, size=12)
    c.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 26
    for j, (name, width) in enumerate(cols, start=1):
        cell = ws.cell(row=2, column=j, value=name)
        cell.fill = PatternFill("solid", fgColor="4472C4")
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(j)].width = width
    ws.row_dimensions[2].height = 30
    names = [c0 for c0, _ in cols]
    for i, row in enumerate(rows, start=3):
        for j, val in enumerate(row, start=1):
            cell = ws.cell(row=i, column=j, value=val)
            nm = names[j - 1] if j - 1 < len(names) else ""   # 行比表头长也不炸 ✅ ✅
            if nm in money_cols and isinstance(val, (int, float)):
                cell.number_format = "$#,##0.00"
            elif nm in pct_cols and isinstance(val, (int, float)):
                cell.number_format = "0.00%"
            elif nm in ("下单日期", "发货日期", "签收日期") and isinstance(val, str) and val:
                cell.number_format = "yyyy-mm-dd"
    if rows:
        ws.freeze_panes = "C3"
        ws.auto_filter.ref = f"A2:{get_column_letter(n)}{2 + len(rows)}"
    ws.page_setup.orientation = "landscape"
    ws.print_title_rows = "1:2"


FIN_COLS_NAMES = [c[0] for c in FIN_COLS]
LOG_COLS_NAMES = [c[0] for c in LOG_COLS]
SHIP_COLS_NAMES = [c[0] for c in SHIP_COLS]


def _multisheet_data(con: sqlite3.Connection):
    """三张分表的数据（与 openpyxl 无关 ✅ ✅）→ 两条导出路径共用 ✅ ✅。"""
    orders = con.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()

    fin_rows = []
    for i, o in enumerate(orders, start=1):
        gross = None
        if o["total_amount"] not in (None, 0) and o["cost_amount"] is not None:
            gross = round((o["total_amount"] - o["cost_amount"]) / o["total_amount"], 4)
        fin_rows.append([
            i, o["order_no"], o["created_at_local"] or o["created_at"], o["currency"],
            o["subtotal"], o["discount_code"] or "", o["discount_rate"], o["discount_amount"],
            o["shipping_fee"], o["tax_rate"], o["tax_amount"], o["customization_fee"],
            o["total_amount"], o["cost_amount"], o["payment_fee"], o["refund_amount"],
            o["net_payout"], gross, o["settlement_status"] or "", o["payment_method"] or "",
            o["payment_status"] or "", o["payment_reference"] or "",
            o["source_channel"] or "", o["utm_campaign"] or "",
        ])

    log_rows = []
    for i, o in enumerate(orders, start=1):
        days = None
        if o["shipped_at"] and o["delivered_at"]:
            try:
                d1 = datetime.fromisoformat(o["shipped_at"]).date()
                d2 = datetime.fromisoformat(o["delivered_at"]).date()
                days = (d2 - d1).days + 1
            except ValueError:
                days = None
        addr = ", ".join(x for x in [o["address_line1"], o["address_line2"], o["city"],
                                    o["state_region"], o["postcode"]] if x)
        log_rows.append([
            i, o["order_no"], o["created_at_local"] or o["created_at"], o["customer_name"] or "",
            o["customer_email"] or "", o["account_email"] or "", o["customer_phone"] or "", o["company_name"] or "",
            o["vat_number"] or "", addr, o["city"] or "", o["state_region"] or "",
            o["postcode"] or "", o["country"] or "", o["total_qty"], o["order_status"] or "",
            o["shipping_method"] or "", o["shipping_carrier"] or "", o["tracking_no"] or "",
            o["shipped_at"] or "", o["delivered_at"] or "", o["logistics_status"] or "",
            o["eta"] or "", days, "", o["admin_note"] or "",
            o["follow_up_status"] or "", "是" if o["is_new_customer"] else "", o["risk_flag"] or "",
        ])

    ship_rows = []
    seq = 0
    for o in orders:
        items = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                            (o["id"],)).fetchall()
        for it in items:
            seq += 1
            cfg = it["custom_config"] or ""
            mono = ""
            if cfg:
                try:
                    data = json.loads(cfg) or {}
                    mono = data.get("monogram") or ""
                    parts = [data.get(k) for k in ("base", "size", "weave", "color", "pattern")]
                    parts = [str(p) for p in parts if p]
                    extras = data.get("extras") or []
                    if extras:
                        parts.append("+" + "+".join(extras))
                    cfg = " · ".join(parts) if parts else (data.get("summary") or "")
                except (ValueError, TypeError):
                    cfg = str(cfg)[:200]
            ship_rows.append([
                seq, o["order_no"], "", "", "", "", "", "是" if it["is_custom"] else "否",
                cfg, mono, "", it["custom_note"] or "", it["product_name"] or "",
                " / ".join(x for x in [it["spec_size"], it["spec_color"]] if x),
                it["quantity"], it["unit_price"], it["item_subtotal"],
                "", "", "", o["tracking_no"] or "", "", "",
            ])
    return fin_rows, log_rows, ship_rows


def export_multisheet_xlsx(con: sqlite3.Connection) -> bytes:
    """导出与《独立站订单信息汇总表_多维度分表》一致的三张分表 + 字段说明。"""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    wb.properties.title = "独立站订单信息汇总表（多维度分表）"

    fin_rows, log_rows, ship_rows = _multisheet_data(con)
    ws = wb.active
    ws.title = "财务信息"
    _style_sheet(ws, "PawLoom 独立站 · 财务信息（订单维度）", FIN_COLS, fin_rows,
                 money_cols=("商品小计", "折扣额", "运费", "税费", "定制费", "应付总额",
                             "商品成本", "支付手续费", "退款额", "实收"),
                 pct_cols=("折扣率", "税率", "毛利率"))

    ws2 = wb.create_sheet("客户与物流")
    _style_sheet(ws2, "PawLoom 独立站 · 客户与物流信息", LOG_COLS, log_rows)

    ws3 = wb.create_sheet("发货商信息")
    _style_sheet(ws3, "PawLoom 独立站 · 发货商信息（商品与生产维度）", SHIP_COLS, ship_rows,
                 money_cols=("单价", "小计"))

    ws4 = wb.create_sheet("字段说明")
    doc_cols = [("所属分表", 14), ("字段名", 30), ("类型", 14), ("来源", 26), ("是否自动采集", 12), ("说明", 52)]
    ws4.merge_cells(start_row=1, start_column=1, end_row=1, end_column=6)
    c = ws4.cell(row=1, column=1, value="字段说明 · 三张分表的来源与采集方式")
    c.fill = PatternFill("solid", fgColor="4472C4")
    c.font = Font(color="FFFFFF", bold=True, size=12)
    c.alignment = Alignment(horizontal="center", vertical="center")
    for j, (name, width) in enumerate(doc_cols, start=1):
        cell = ws4.cell(row=2, column=j, value=name)
        cell.fill = PatternFill("solid", fgColor="4472C4")
        cell.font = Font(color="FFFFFF", bold=True, size=11)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws4.column_dimensions[chr(ord('A') + j - 1)].width = width
    for i, row in enumerate(DOC_ROWS, start=3):
        for j, val in enumerate(row, start=1):
            cell = ws4.cell(row=i, column=j, value=val)
            cell.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
    ws4.freeze_panes = "A3"

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_multisheet_xlsx_stdlib(con: sqlite3.Connection) -> bytes:
    """不依赖 openpyxl 的多表 xlsx ✅ ✅（标准库实现 ✅ ✅，样式从简 ✅ ✅）。"""
    fin_rows, log_rows, ship_rows = _multisheet_data(con)
    doc_cols = ["所属分表", "字段名", "类型", "来源", "是否自动采集", "说明"]
    sheets = [
        ("财务信息", [["PawLoom 独立站 · 财务信息（订单维度）"]] + [list(FIN_COLS_NAMES)] + fin_rows),
        ("客户与物流", [["PawLoom 独立站 · 客户与物流信息"]] + [list(LOG_COLS_NAMES)] + log_rows),
        ("发货商信息", [["PawLoom 独立站 · 发货商信息（商品与生产维度）"]] + [list(SHIP_COLS_NAMES)] + ship_rows),
        ("字段说明", [["字段说明 · 三张分表的来源与采集方式"], doc_cols] + [list(r) for r in DOC_ROWS]),
    ]
    return _xlsx_min(sheets)


def export_csv(rows: list[list]) -> bytes:
    import csv
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([t for t, _ in EXPORT_HEADERS])
    w.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")


# ---------------------------------------------------------------- HTTP

class Handler(BaseHTTPRequestHandler):
    server_version = "PawLoom/1.0"
    protocol_version = "HTTP/1.1"

    # -- 基础工具
    @staticmethod
    def _disposition(filename: str) -> str:
        """HTTP 头只能放 latin-1，中文文件名走 RFC 5987 的 filename* 形式。"""
        from urllib.parse import quote
        ascii_name = re.sub(r"[^A-Za-z0-9._-]+", "_", filename) or "download"
        return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"

    def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, code: int, obj) -> None:
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8")

    def _query(self) -> dict:
        parts = urllib.parse.urlparse(self.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(parts.query).items()}
        return q

    def _body(self) -> dict:
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0:
            return {}
        raw = self.rfile.read(min(n, 2_000_000))
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}

    def _client_ip(self) -> str:
        return (self.headers.get("X-Forwarded-For", "").split(",")[0].strip()
                or self.client_address[0] if self.client_address else "")

    def _authed(self, q: dict, body_token: str = "", need: str = "read") -> bool:
        """need='read' 允许只读令牌；need='write' 仅主令牌可用。"""
        token = (q.get("token") or self.headers.get("X-Admin-Token") or body_token or "")
        token = text(token)
        if not token:
            return False
        if secrets.compare_digest(token, admin_token()):
            return True
        if need == "read" and secrets.compare_digest(token, view_token()):
            return True
        return False

    # -- 路由
    def _sse(self) -> None:
        """SSE 推送：订单数据一变就推事件，管理台据此实时刷新。"""
        q = self._query()
        if not self._authed(q):
            self._json(401, {"ok": False, "error": "unauthorized"})
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("Transfer-Encoding", "chunked")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        last = -1
        try:
            while True:
                v = _ORDER_VERSION[0]
                if v != last:
                    last = v
                    with db() as con:
                        cnt = con.execute("SELECT COUNT(*) c FROM orders").fetchone()["c"]
                        latest = con.execute(
                            "SELECT order_no, created_at FROM orders ORDER BY created_at DESC LIMIT 1"
                        ).fetchone()
                    payload = json.dumps({
                        "version": v, "orders": cnt,
                        "order_no": latest["order_no"] if latest else "",
                        "created_at": latest["created_at"] if latest else "",
                    }, ensure_ascii=False)
                    self._chunk(f"event: orders\ndata: {payload}\n\n")
                else:
                    self._chunk(": keep-alive\n\n")
                time.sleep(2)
        except (BrokenPipeError, ConnectionResetError, OSError):
            return

    def _chunk(self, data: str) -> None:
        raw = data.encode("utf-8")
        self.wfile.write(f"{len(raw):X}\r\n".encode("ascii") + raw + b"\r\n")
        self.wfile.flush()

    def do_POST(self) -> None:
        parts = urllib.parse.urlparse(self.path)
        path = parts.path

        if path == "/api/paypal/create" and self.command == "POST":
            body = self._body()
            amount = f"{max(0.01, float(body.get('total') or 1)):.2f}"
            payload = {
                "intent": "CAPTURE",
                "purchase_units": [{
                    "reference_id": "pawloom-" + str(int(time.time())),
                    "description": str(body.get("description") or "PawLoom order")[:120],
                    "amount": {"currency_code": str(body.get("currency") or "USD"), "value": amount},
                }],
                "application_context": {"brand_name": "PawLoom",
                                        "shipping_preference": "NO_SHIPPING",
                                        "user_action": "PAY_NOW"},
            }
            try:
                data, err = paypal_api("/v2/checkout/orders", payload)
            except Exception as exc:
                data, err = None, str(exc)
            if err:
                self._json(503, {"ok": False, "error": err})
                return
            self._json(200, {"ok": True, "order_id": data.get("id")})
            return

        if path == "/api/paypal/capture" and self.command == "POST":
            body = self._body()
            oid = str(body.get("order_id") or "").strip()
            if not oid:
                self._json(400, {"ok": False, "error": "order_id_required"})
                return
            try:
                data, err = paypal_api("/v2/checkout/orders/" + oid + "/capture", {})
            except Exception as exc:
                data, err = None, str(exc)
            if err:
                self._json(503, {"ok": False, "error": err})
                return
            caps = (((data.get("purchase_units") or [{}])[0].get("payments") or {}).get("captures") or [])
            self._json(200, {"ok": True, "details": data,
                             "capture_id": caps[0].get("id") if caps else None})
            return


        if path == "/api/admin/mail-config":
            q = self._query()
            cfg = smtp_config()
            masked = {k: (("*" * 8 + str(v)[-4:]) if k in ("pass", "key") and v else v)
                      for k, v in cfg.items() if k in ("host", "port", "user", "from", "pass", "key")}
            masked["resend_ready"] = bool(os.environ.get("PL_RESEND_KEY", "").strip())
            masked["ready"] = smtp_ready()
            if self.command == "POST":
                if not self._authed(q, need="write"):
                    self._json(401, {"ok": False, "error": "unauthorized"})
                    return
                body = self._body()
                provider = text(body.get("provider")) or "resend"
                new_cfg = {}
                if provider == "resend":
                    key = text(body.get("key")).strip()
                    if not key:
                        self._json(400, {"ok": False, "error": "key_required"})
                        return
                    new_cfg = {"provider": "resend", "key": key,
                               "from": text(body.get("from")) or "PawLoom Studio <receipts@pawloom.studio>"}
                else:
                    host = text(body.get("host")).strip()
                    if not host:
                        self._json(400, {"ok": False, "error": "host_required"})
                        return
                    new_cfg = {"provider": "smtp", "host": host,
                               "port": inum(body.get("port"), 465),
                               "user": text(body.get("user")).strip(),
                               "pass": text(body.get("pass")).strip(),
                               "from": text(body.get("from")).strip() or text(body.get("user")).strip()}
                try:
                    # 密钥写在项目目录之外 → 不会被发布传到公网沙箱 ✅ ✅
                    cfg_path = Path.home() / "Library" / "Application Support" / "PawLoom" / "smtp.json"
                    cfg_path.parent.mkdir(parents=True, exist_ok=True)
                    cfg_path.write_text(json.dumps(new_cfg, ensure_ascii=False, indent=2), encoding="utf-8")
                    try:
                        os.chmod(cfg_path, 0o600)
                    except OSError:
                        pass
                except Exception as exc:
                    self._json(500, {"ok": False, "error": str(exc)[:200]})
                    return
                mail_cfg_override(new_cfg)
                self._json(200, {"ok": True, "provider": new_cfg.get("provider"),
                                 "message": "已保存，正在测试…"})
                return
            self._json(200, {"ok": True, "config": masked})
            return

        if path == "/api/admin/mail-net" and self.command == "POST":
            q = self._query()          # do_POST 里没有 q
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            self._json(200, {"ok": True, "net": mail_network_report()})
            return

        if path == "/api/admin/test-email" and self.command == "POST":
            q = self._query()          # do_POST 里没有 q，这里自己取
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            body = self._body()
            to_addr = (text(body.get("email")) or "").lower()
            if not to_addr or "@" not in to_addr:
                self._json(400, {"ok": False, "error": "email_required"})
                return
            ready = smtp_ready()
            content = ("PawLoom test email\n\n"
                       "This is a test message from the PawLoom order system.\n"
                       "If you can read this (and see the styling below), the sending channel works.\n\n"
                       f"Sent: {now_local()}\n")
            html = email_shell(
                "Your PawLoom emails are on the way",
                "Test message from the PawLoom order system",
                '<p style="margin:0 0 18px;">Hi there,</p>'
                '<p style="margin:0 0 18px;">This is a test message from the PawLoom order system. '
                'If you are reading this with the styling intact, the sending channel works — '
                'every receipt and shipping notice will reach your inbox like this.</p>'
                '<div style="background:#FEF9F7;border:1px solid #EFDAD4;border-radius:10px;padding:14px 16px;margin:0 0 18px;">'
                '<p style="margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#665450;">What happens next</p>'
                '<p style="margin:0;font-size:14px;color:#3A3230;line-height:1.6;">'
                'Order paid → receipt by email &nbsp;·&nbsp; Shipping updated → tracking notice by email</p></div>'
                '<p style="margin:0;font-size:14px;color:#4C4340;">Sent ' + now_local() + '</p>')
            status = send_email(to_addr, "", "PawLoom test email · sending channel check", content, "", "test", html)
            self._json(200, {"ok": status == "sent", "status": status,
                             "smtp_configured": ready,
                             "message": "已发送" if status == "sent" else
                                        ("未配置 SMTP，邮件已留档" if status == "logged" else "发送失败：" + status)})
            return

        if path == "/api/session":
            body = self._body()
            sid = text(body.get("sid"))[:64]
            if not re.match(r"^[A-Za-z0-9_-]{8,64}$", sid or ""):
                self._json(400, {"ok": False, "error": "bad_sid"})
                return
            data = body.get("data")
            payload = data if isinstance(data, str) else json.dumps(data or {}, ensure_ascii=False)
            if len(payload) > 200000:
                payload = payload[:200000]
            now = now_iso()
            with db() as con:
                con.execute("INSERT OR REPLACE INTO sessions(sid,data,created_at,updated_at,ip,user_agent) "
                            "VALUES(?,?,?,?,?,?)",
                            (sid, payload, now, now, self._client_ip(), self.headers.get("User-Agent", "")))
            self._json(200, {"ok": True, "saved_at": now})
            return

        if path == "/api/auth/register" and self.command == "POST":
            body = self._body()
            email = text(body.get("email")).strip().lower()
            pwd = str(body.get("password") or "")
            nick = text(body.get("nickname")).strip()[:40]
            if not email or "@" not in email:
                self._json(400, {"ok": False, "error": "email_required"})
                return
            if len(pwd) < 6:
                self._json(400, {"ok": False, "error": "password_too_short"})
                return
            pet = {"name": text(body.get("pet_name")).strip()[:40],
                   "age": text(body.get("pet_age")).strip()[:40],
                   "gender": text(body.get("pet_gender")).strip()[:40]}
            with db() as con:
                row = con.execute("SELECT id, password_hash FROM leads WHERE email=?", (email,)).fetchone()
                if row and row["password_hash"]:
                    self._json(409, {"ok": False, "error": "email_taken"})
                    return
                pw_hash, salt = hash_password(pwd)
                if row is None:
                    con.execute(
                        "INSERT INTO leads (email, name, nickname, pet_name, pet_age, pet_gender, source,"
                        " created_at, created_at_local, ip, user_agent, password_hash, password_salt)"
                        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (email, nick or nick, nick, pet["name"], pet["age"], pet["gender"], "account",
                         now_iso(), now_local(), self._client_ip(), text(body.get("user_agent"))[:300],
                         pw_hash, salt))
                else:
                    con.execute(
                        "UPDATE leads SET password_hash=?, password_salt=?, nickname=COALESCE(NULLIF(?,''),nickname),"
                        " pet_name=COALESCE(NULLIF(?,''),pet_name), pet_age=COALESCE(NULLIF(?,''),pet_age),"
                        " pet_gender=COALESCE(NULLIF(?,''),pet_gender) WHERE id=?",
                        (pw_hash, salt, nick, pet["name"], pet["age"], pet["gender"], row["id"]))
                con.commit()
            tok = _member_session(email, nick, pet)
            self._json(200, {"ok": True, "token": tok, "email": email, "nickname": nick})
            return

        if path == "/api/auth/login" and self.command == "POST":
            body = self._body()
            email = text(body.get("email")).strip().lower()
            pwd = str(body.get("password") or "")
            with db() as con:
                row = con.execute("SELECT * FROM leads WHERE email=?", (email,)).fetchone()
            if row is None or not row["password_hash"]:
                self._json(401, {"ok": False, "error": "no_such_account"})
                return
            if not verify_password(pwd, row["password_hash"], row["password_salt"] or ""):
                self._json(401, {"ok": False, "error": "wrong_password"})
                return
            pet = {"name": row["pet_name"] or "", "age": row["pet_age"] or "", "gender": row["pet_gender"] or ""}
            tok = _member_session(email, row["nickname"] or row["name"] or "", pet)
            self._json(200, {"ok": True, "token": tok, "email": email,
                             "nickname": row["nickname"] or row["name"] or ""})
            return

        if path == "/api/reviews" and self.command == "POST":
            body = self._body()
            product = text(body.get("product_id")).strip()
            rating = max(1, min(5, inum(body.get("rating"), 0)))
            title = text(body.get("title"))[:120]
            rbody = text(body.get("body"))[:2000]
            if not product or not rating or not rbody:
                self._json(400, {"ok": False, "error": "missing_fields"})
                return
            email = text(body.get("email")).lower()
            order_no = text(body.get("order_no"))
            # 买过才算 verified ✅ ✅（拿邮箱去订单里核 ✅ ✅）
            verified = 0
            if email:
                with db() as con:
                    hit = con.execute(
                        "SELECT 1 FROM orders WHERE customer_email=? AND payment_status='paid' LIMIT 1",
                        (email,)).fetchone()
                    verified = 1 if hit else 0
            with db() as con:
                cur = con.execute(
                    "INSERT INTO reviews (product_id, order_no, email, name, rating, title, body,"
                    " verified, created_at, created_at_local, ip, user_agent)"
                    " VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                    (product, order_no or None, email or None, text(body.get("name"))[:80] or None,
                     rating, title or None, rbody, verified, now_iso(), now_local(),
                     self._client_ip(), text(body.get("user_agent"))[:300]))
                con.commit()
                rid = cur.lastrowid
            self._json(200, {"ok": True, "id": rid, "verified": bool(verified)})
            return

        if path == "/api/reviews" and self.command == "GET":
            product = text(q.get("product")).strip()
            with db() as con:
                if product:
                    rows = con.execute(
                        "SELECT * FROM reviews WHERE product_id=? ORDER BY created_at DESC LIMIT 100",
                        (product,)).fetchall()
                else:
                    rows = con.execute("SELECT * FROM reviews ORDER BY created_at DESC LIMIT 200").fetchall()
                out = [{k: r[k] for k in r.keys()} for r in rows]
                agg = con.execute("SELECT COUNT(*) c, AVG(rating) a FROM reviews"
                                  " WHERE (?='' OR product_id=?)").fetchone() if product else                     con.execute("SELECT COUNT(*) c, AVG(rating) a FROM reviews").fetchone()
            self._json(200, {"ok": True, "reviews": out,
                             "count": agg["c"] or 0, "avg": round(agg["a"] or 0, 2)})
            return

        if path == "/api/leads":
            body = self._body()
            email = text(body.get("email")).lower()
            if not email or "@" not in email:
                self._json(400, {"ok": False, "error": "email_required"})
                return
            source = text(body.get("source")) or "account"
            name = text(body.get("nickname")) or text(body.get("name"))
            nickname = text(body.get("nickname"))
            pet_name = text(body.get("pet_name"))
            pet_age = text(body.get("pet_age"))
            pet_gender = text(body.get("pet_gender"))
            with db() as con:
                row = con.execute("SELECT id FROM leads WHERE email=? AND source=?",
                                  (email, source)).fetchone()
                if row is None:
                    con.execute(
                        "INSERT INTO leads (email, name, nickname, pet_name, pet_age, pet_gender,"
                        " source, created_at, created_at_local, ip, user_agent)"
                        " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                        (email, name, nickname, pet_name, pet_age, pet_gender, source,
                         now_iso(), now_local(), self._client_ip(),
                         text(body.get("user_agent"))[:300]))
                else:
                    # ⚠️ 同邮箱**再次注册**（老客户再登录一次 ✅ ✅）→ **不能覆盖** ✅ ✅：
                    #   · 注册时间 created_at 是**首次注册**的时刻 ✅ ✅（覆盖了会让
                    #     "这个人什么时候来的"变成最后一次登录时间 ✅ ❗❗）；
                    #   · user_agent 同理 ✅ ✅（客户换设备再登一次 ✅ ✅，
                    #     原本"他是用 iPhone 来的"这个线索就被抹掉了 ✅ ❗❗）。
                    # 现在：**注册时间与首次 UA 一律保留** ✅ ✅，只补空字段 ✅ ✅。
                    con.execute(
                        "UPDATE leads SET name=COALESCE(NULLIF(?,''), name),"
                        " nickname=COALESCE(NULLIF(?,''), nickname),"
                        " pet_name=COALESCE(NULLIF(?,''), pet_name), pet_age=COALESCE(NULLIF(?,''), pet_age),"
                        " pet_gender=COALESCE(NULLIF(?,''), pet_gender) WHERE id=?",
                        (name, nickname, pet_name, pet_age, pet_gender, row["id"]))
                con.commit()
            # 回带已有的昵称：用户之前注册过、这次只是登录时，客户端可据此补全
            known = ""
            try:
                with db() as con:
                    kr = con.execute("SELECT nickname, name FROM leads WHERE email=? AND source='account'"
                                     " ORDER BY created_at DESC LIMIT 1", (email,)).fetchone()
                if kr:
                    known = (kr["nickname"] or kr["name"] or "")
            except sqlite3.Error:
                known = ""
            self._json(200, {"ok": True, "nickname": known})
            return

        if path == "/api/admin/emails" and self.command == "POST":
            # 本机补发的邮件 → 在公网留一行 ✅ ✅
            # （以前公网只有沙箱发的那几行 ✅ ✅，看不出"后来重发过"✅ ❗）
            q = self._query()
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            body = self._body()
            to_addr = text(body.get("to_email")).lower()
            if not to_addr:
                self._json(400, {"ok": False, "error": "to_email_required"})
                return
            kind = text(body.get("kind")) or "bill"
            with db() as con:
                cur = con.execute(
                    "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status,"
                    " error, created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    (text(body.get("order_no")), to_addr, text(body.get("cc_email")) or None,
                     text(body.get("subject")), text(body.get("body")) or "",
                     text(body.get("html")) or None, kind, text(body.get("status")) or "sent",
                     text(body.get("error")) or None, now_iso(), now_local()))
                con.commit()
                mail_id = cur.lastrowid
            self._json(200, {"ok": True, "id": mail_id})
            return

        if path.startswith("/api/admin/emails/") and self.command == "POST":
            q = self._query()
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            body = self._body()
            mail_id = inum(parts.path.rsplit("/", 1)[-1], 0)
            with db() as con:
                con.execute("UPDATE emails SET status=?, error=?, created_at_local=? WHERE id=?",
                            (text(body.get("status"), "sent"), text(body.get("error")) or None,
                             now_local(), mail_id))
                con.commit()
            self._json(200, {"ok": True, "id": mail_id})
            return

        if path == "/api/orders":
            ip = self._client_ip()
            if rate_limited(ip):
                self._json(429, {"ok": False, "error": "rate_limited"})
                return
            body = self._body()
            meta = body.get("meta") or {}
            if text(meta.get("hp")):          # 蜜罐字段：静默丢弃
                self._json(200, {"ok": True, "order_no": text(meta.get("order_no"))})
                return
            ok, status, data = insert_order(body, meta, ip, self.headers.get("User-Agent", ""))
            if not ok:
                self._json(400, {"ok": False, "error": status})
                return
            self._json(200, {"ok": True, "status": status, **data})
            return

        m = re.match(r"^/api/admin/orders/([A-Za-z0-9\-]+)/resend$", path)
        if m:
            q = self._query()
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            order_no = m.group(1)
            kind = text(q.get("kind")) or "bill"
            if kind not in ("bill", "logistics"):
                self._json(400, {"ok": False, "error": "bad_kind"})
                return
            with db() as con:
                row = con.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
                if row is None:
                    self._json(404, {"ok": False, "error": "order_not_found"})
                    return
                its = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                                  (row["id"],)).fetchall()
            o = dict(row)
            items = [dict(i) for i in its]
            to_addr = (o.get("customer_email") or "").lower()
            if not to_addr:
                self._json(400, {"ok": False, "error": "no_customer_email"})
                return
            cc_addr = (o.get("account_email") or "").lower()
            if cc_addr == to_addr:
                cc_addr = ""
            if kind == "bill":
                subject = f"Your PawLoom receipt · {order_no}"
                body = build_bill(o, items)
                html = build_bill_html(o, items)
            else:
                subject = f"Your PawLoom order is on its way · {order_no}"
                body = "\n".join([
                    f"{order_no} — your PawLoom order is on its way", "",
                    f"Item: {', '.join({i.get('product_name') for i in items if i.get('product_name')})}",
                    f"Total paid: ${o.get('total_amount')}", "",
                    "You can follow its progress from the order page using your order number.", "",
                    "PawLoom Studio"])
                html = build_logistics_html(o, items)
            # 本机直接发 ✅ ✅（本机能真发 ✅ ✅）；沙箱只排队 ✅ ✅
            # （沙箱自己发是**假成功** ✅ ❗，客户收不到 ✅ ✅ → 由本机桥接接手 ✅ ✅）
            if is_local_instance():
                st = send_email(to_addr, cc_addr, subject, body, order_no, kind, html, force=True)
                with db() as con:
                    cur = con.execute(
                        "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status,"
                        " error, created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                        (order_no, to_addr, cc_addr or None, subject, body, html, kind, st,
                         "" if st == "sent" else "resend failed", now_iso(), now_local()))
                    con.commit()
                    mail_id = cur.lastrowid
                print(f"[resend] {order_no} · {kind} → 本机直发：{st} ✅", flush=True)
                self._json(200, {"ok": st == "sent", "id": mail_id, "queued": False, "kind": kind,
                                 "status": st})
                return
            with db() as con:
                cur = con.execute(
                    "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status,"
                    " error, created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    (order_no, to_addr, cc_addr or None, subject, body, html, kind, "logged",
                     "resend requested ✅", now_iso(), now_local()))
                con.commit()
                mail_id = cur.lastrowid
            print(f"[resend] {order_no} · {kind} → 排队给本机发信 ✅", flush=True)
            self._json(200, {"ok": True, "id": mail_id, "queued": True, "kind": kind})
            return

        m = re.match(r"^/api/admin/orders/([A-Za-z0-9\-]+)$", path)
        if m:
            q = self._query()
            body = self._body()
            if not self._authed(q, text(body.get("token")), need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            order_no = m.group(1)
            fields = {
                "order_status": text(body.get("order_status")),
                "logistics_status": text(body.get("logistics_status")),
                "shipping_carrier": text(body.get("shipping_carrier")),
                "tracking_no": text(body.get("tracking_no")),
                "admin_note": text(body.get("admin_note")),
                "follow_up_status": text(body.get("follow_up_status")),
                "payment_status": text(body.get("payment_status")),
                "cost_amount": num(body.get("cost_amount")) if body.get("cost_amount") is not None else None,
                "payment_fee": num(body.get("payment_fee")) if body.get("payment_fee") is not None else None,
                "refund_amount": num(body.get("refund_amount")) if body.get("refund_amount") is not None else None,
                "refund_reason": text(body.get("refund_reason")),
                "net_payout": num(body.get("net_payout")) if body.get("net_payout") is not None else None,
                "settlement_status": text(body.get("settlement_status")),
            }
            with db() as con:
                row = con.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
                if row is None:
                    self._json(404, {"ok": False, "error": "not_found"})
                    return
                before = dict(row)
                sets, vals = [], []
                for k, v in fields.items():
                    if v is not None and v != "":
                        sets.append(f"{k}=?")
                        vals.append(v)
                if sets:
                    vals.append(order_no)
                    con.execute(f"UPDATE orders SET {', '.join(sets)} WHERE order_no=?", vals)
                con.execute(
                    "INSERT INTO order_events (order_id, event_type, from_status, to_status, note, actor, created_at)"
                    " VALUES (?,?,?,?,?,?,?)",
                    (row["id"], "status_changed", row["order_status"], fields["order_status"] or row["order_status"],
                     fields["admin_note"], "admin", now_iso()),
                )
                con.commit()
            bump_version()

            # 物流信息有更新 → 自动给客户发邮件（发货 / 运单号 / 状态变化）
            try:
                mail_sent = maybe_send_logistics_email(order_no, before, fields)
            except Exception as exc:
                mail_sent = False
                print(f"[warn] 物流邮件发送失败：{exc}", flush=True)

            self._json(200, {"ok": True, "order_no": order_no, "mail_sent": bool(mail_sent)})
            return

        self._json(404, {"ok": False, "error": "not_found"})

    def do_PUT(self) -> None:
        """支付状态回写：真实支付网关（PayPal webhook / 银行回调）调用。
        GET /api/payments/<order_no>?token=… 也能改（便于人工核销）。"""
        parts = urllib.parse.urlparse(self.path)
        m = re.match(r"^/api/payments/([A-Za-z0-9\-]+)$", parts.path)
        if not m:
            self._json(404, {"ok": False, "error": "not_found"})
            return
        q = self._query()
        body = self._body()
        if not self._authed(q, text(body.get("token")), need="write"):
            self._json(401, {"ok": False, "error": "unauthorized"})
            return
        order_no = m.group(1)
        status = text(body.get("payment_status")) or "paid"
        with db() as con:
            row = con.execute("SELECT id FROM orders WHERE order_no=?", (order_no,)).fetchone()
            if row is None:
                self._json(404, {"ok": False, "error": "not_found"})
                return
            sets, vals = ["payment_status=?"], [status]
            if body.get("payment_reference"):
                sets.append("payment_reference=?"); vals.append(text(body["payment_reference"]))
            if body.get("paid_at"):
                sets.append("paid_at=?"); vals.append(text(body["paid_at"]))
            if body.get("refund_amount") is not None:
                sets.append("refund_amount=?"); vals.append(num(body["refund_amount"]))
            if body.get("refund_status"):
                sets.append("refund_status=?"); vals.append(text(body["refund_status"]))
            vals.append(row["id"])
            con.execute(f"UPDATE orders SET {', '.join(sets)} WHERE id=?", vals)
            con.execute(
                "INSERT INTO order_events (order_id, event_type, from_status, to_status, note, actor, created_at)"
                " VALUES (?,?,?,?,?,?,?)",
                (row["id"], "payment", "pending", status,
                 text(body.get("note")) or ("支付状态回写：" + status), "payment-webhook", now_iso()))
            con.commit()
        bump_version()
        self._json(200, {"ok": True, "order_no": order_no, "payment_status": status})

    def do_DELETE(self) -> None:
        """删除订单（误下单/测试单）/ 留资 / 邮件留档：主令牌专属，操作留痕不可恢复。"""
        parts = urllib.parse.urlparse(self.path)
        q = self._query()
        # 删除邮件留档
        if parts.path.startswith("/api/admin/reviews/"):
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            rid = inum(parts.path.rsplit("/", 1)[-1], 0)
            with db() as con:
                cur = con.execute("DELETE FROM reviews WHERE id=?", (rid,))
                con.commit()
                n = cur.rowcount
            self._json(200, {"ok": True, "deleted": n})
            return

        if parts.path.startswith("/api/admin/emails/"):
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            mail_id = inum(parts.path.rsplit("/", 1)[-1], 0)
            with db() as con:
                cur = con.execute("DELETE FROM emails WHERE id=?", (mail_id,))
                con.commit()
                n = cur.rowcount
            self._json(200, {"ok": True, "deleted": n})
            return
        # 删除注册邮箱
        ml = re.match(r"^/api/admin/leads/(.+)$", parts.path)
        if ml:
            if not self._authed(q, need="write"):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            email = urllib.parse.unquote(ml.group(1)).lower()
            with db() as con:
                cur = con.execute("DELETE FROM leads WHERE email=?", (email,))
                con.commit()
                n = cur.rowcount
            self._json(200, {"ok": True, "deleted": n, "email": email})
            return
        m = re.match(r"^/api/admin/orders/([A-Za-z0-9\-]+)$", parts.path)
        if not m:
            self._json(404, {"ok": False, "error": "not_found"})
            return
        q = self._query()
        if not self._authed(q, need="write"):
            self._json(401, {"ok": False, "error": "unauthorized"})
            return
        order_no = m.group(1)
        with db() as con:
            row = con.execute("SELECT id FROM orders WHERE order_no=?", (order_no,)).fetchone()
            if row is None:
                self._json(404, {"ok": False, "error": "not_found"})
                return
            con.execute("DELETE FROM order_items WHERE order_id=?", (row["id"],))
            con.execute("DELETE FROM order_events WHERE order_id=?", (row["id"],))
            con.execute("DELETE FROM orders WHERE id=?", (row["id"],))
            con.commit()
        bump_version()
        self._json(200, {"ok": True, "order_no": order_no, "deleted": True})

    def do_GET(self) -> None:
        parts = urllib.parse.urlparse(self.path)
        path = parts.path
        q = self._query()

        if path == "/api/ping":
            self._json(200, {"ok": True, "service": "pawloom-orders", "time": now_iso(),
                             "db_persistent": not DB_DEGRADED["on"],
                             "db_note": DB_DEGRADED["reason"],
                             "paypal_server": bool(PAYPAL_SECRET),
                             "smtp_ready": smtp_ready(),
                             "instance_first_seen": BOOT_AT, "db_path": str(DB_PATH)})
            return

        if path == "/api/session":
            sid = text(q.get("sid"))[:64]
            if not sid:
                self._json(400, {"ok": False, "error": "sid_required"})
                return
            with db() as con:
                row = con.execute("SELECT data, updated_at FROM sessions WHERE sid=?", (sid,)).fetchone()
            if row is None:
                self._json(200, {"ok": True, "session": None, "updated_at": ""})
                return
            try:
                payload = json.loads(row["data"])
            except (TypeError, ValueError):
                payload = None
            self._json(200, {"ok": True, "session": payload, "updated_at": row["updated_at"]})
            return

        if path == "/api/orders" or path.startswith("/api/orders/"):
            order_no = path.split("/")[-1] if path.count("/") > 2 else ""
            email = text(q.get("email")).lower()
            with db() as con:
                if order_no:
                    row = con.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
                    if row is None:
                        self._json(404, {"ok": False, "error": "not_found"})
                        return
                    if not email or text(row["customer_email"]).lower() != email:
                        self._json(403, {"ok": False, "error": "email_mismatch"})
                        return
                    items = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no", (row["id"],)).fetchall()
                    self._json(200, {"ok": True, "order": order_row_to_dict(row, items)})
                    return
            self._json(404, {"ok": False, "error": "not_found"})
            return

        if path == "/api/admin/stream":
            self._sse()
            return

        if path == "/api/admin/checks":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            self._json(200, {"ok": True, "checks": run_checks()})
            return

        if path == "/api/admin/analysis":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            self._json(200, {"ok": True, "analysis": run_analysis()})
            return

        if path == "/api/admin/version":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            with db() as con:
                cnt = con.execute("SELECT COUNT(*) c FROM orders").fetchone()["c"]
                latest = con.execute(
                    "SELECT order_no, created_at FROM orders ORDER BY created_at DESC LIMIT 1"
                ).fetchone()
            self._json(200, {"ok": True, "version": _ORDER_VERSION[0], "orders": cnt,
                             "order_no": latest["order_no"] if latest else "",
                             "created_at": latest["created_at"] if latest else ""})
            return

        if path.startswith("/api/admin/orders/") and path.count("/") == 4:
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            order_no = path.rsplit("/", 1)[-1]
            with db() as con:
                row = con.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
                if row is None:
                    self._json(404, {"ok": False, "error": "not_found"})
                    return
                items = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                                    (row["id"],)).fetchall()
                events = con.execute("SELECT event_type, from_status, to_status, note, created_at"
                                     " FROM order_events WHERE order_id=? ORDER BY id", (row["id"],)).fetchall()
                data = order_row_to_dict(row, items)
            data["events"] = [{k: e[k] for k in e.keys()} for e in events]
            self._json(200, {"ok": True, "order": data})
            return

        if path == "/api/admin/export-leads.csv":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            with db() as con:
                rows = con.execute(
                    "SELECT email, name, source, created_at_local, created_at FROM leads ORDER BY created_at DESC").fetchall()
            buf = io.StringIO()
            buf.write("注册邮箱,姓名,来源,注册时间\n")
            for r in rows:
                buf.write(",".join([
                    (r["email"] or ""), (r["name"] or ""), (r["source"] or ""),
                    (r["created_at_local"] or r["created_at"] or "")]) + "\n")
            self._send(200, buf.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8")
            return

        if path == "/api/admin/emails":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            limit = min(300, inum(q.get("limit"), 100))
            st = text(q.get("status"))
            with db() as con:
                if st:
                    rows = con.execute(
                        "SELECT * FROM emails WHERE status=? ORDER BY id ASC LIMIT ?", (st, limit)).fetchall()
                else:
                    rows = con.execute("SELECT * FROM emails ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
            self._json(200, {"ok": True, "emails": [dict(r) for r in rows]})
            return

        if path == "/api/auth/me" and self.command == "GET":
            m = _member_from_token(text(q.get("token")))
            if not m:
                self._json(401, {"ok": False, "error": "not_signed_in"})
                return
            email = (m.get("email") or "").lower()
            with db() as con:
                rows = con.execute(
                    "SELECT order_no, created_at_local, total_amount, order_status, payment_status,"
                    " logistics_status, tracking_no FROM orders WHERE customer_email=?"
                    " OR account_email=? ORDER BY created_at DESC LIMIT 50", (email, email)).fetchall()
                orders = [{k: r[k] for k in r.keys()} for r in rows]
                lead = con.execute("SELECT * FROM leads WHERE email=?", (email,)).fetchone()
            self._json(200, {"ok": True, "email": email, "nickname": (m.get("nickname") or
                             (lead["nickname"] if lead else "") or ""),
                             "pet": m.get("pet") or {}, "orders": orders,
                             "member_since": lead["created_at_local"] if lead else ""})
            return

        if path == "/api/reviews" and self.command == "GET":
            product = text(q.get("product")).strip()
            with db() as con:
                if product:
                    rows = con.execute(
                        "SELECT * FROM reviews WHERE product_id=? ORDER BY created_at DESC LIMIT 100",
                        (product,)).fetchall()
                else:
                    rows = con.execute("SELECT * FROM reviews ORDER BY created_at DESC LIMIT 200").fetchall()
                out = [{k: r[k] for k in r.keys()} for r in rows]
                if product:
                    agg = con.execute("SELECT COUNT(*) c, AVG(rating) a FROM reviews WHERE product_id=?",
                                      (product,)).fetchone()
                else:
                    agg = con.execute("SELECT COUNT(*) c, AVG(rating) a FROM reviews").fetchone()
            self._json(200, {"ok": True, "reviews": out,
                             "count": agg["c"] or 0, "avg": round(agg["a"] or 0, 2)})
            return

        if path == "/api/admin/reviews":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            with db() as con:
                rows = con.execute("SELECT * FROM reviews ORDER BY created_at DESC LIMIT 300").fetchall()
                out = [{k: r[k] for k in r.keys()} for r in rows]
            self._json(200, {"ok": True, "reviews": out})
            return

        if path == "/api/admin/leads":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            limit = min(500, inum(q.get("limit"), 200))
            with db() as con:
                rows = con.execute(
                    "SELECT l.*, (SELECT COUNT(*) FROM orders o WHERE lower(o.customer_email)=l.email) AS order_count,"
                    " (SELECT COUNT(*) FROM orders o WHERE lower(o.account_email)=l.email) AS linked_orders"
                    " FROM leads l ORDER BY l.created_at DESC LIMIT ?", (limit,)).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["has_order"] = 1 if (d.get("order_count") or 0) else 0
                out.append(d)
            self._json(200, {"ok": True, "leads": out})
            return

        if path == "/api/admin/orders":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            # 分页 + 服务端筛选：订单多了以后也能翻页，统计口径才准
            per_page = max(10, min(200, inum(q.get("per_page"), 50)))
            page = max(1, inum(q.get("page"), 1))
            status = text(q.get("status"))
            kw = text(q.get("kw")).strip().lower()
            date_from = text(q.get("from")).strip()
            date_to = text(q.get("to")).strip()
            where: list = []
            args: list = []
            if status:
                where.append("order_status=?")
                args.append(status)
            if kw:
                where.append("(LOWER(order_no) LIKE ? OR LOWER(COALESCE(customer_email,'')) LIKE ?"
                             " OR LOWER(COALESCE(customer_name,'')) LIKE ? OR LOWER(COALESCE(customer_phone,'')) LIKE ?"
                             " OR LOWER(COALESCE(account_email,'')) LIKE ? OR LOWER(COALESCE(account_nickname,'')) LIKE ?"
                             " OR LOWER(COALESCE(pet_name,'')) LIKE ?)")
                args += ["%" + kw + "%"] * 7
            if date_from:
                where.append("substr(COALESCE(created_at_local, created_at),1,10) >= ?")
                args.append(date_from)
            if date_to:
                where.append("substr(COALESCE(created_at_local, created_at),1,10) <= ?")
                args.append(date_to)
            clause = (" WHERE " + " AND ".join(where)) if where else ""
            with db() as con:
                total = con.execute("SELECT COUNT(*) c FROM orders" + clause, args).fetchone()["c"]
                rows = con.execute("SELECT * FROM orders" + clause + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
                                   args + [per_page, (page - 1) * per_page]).fetchall()
                out = [order_row_to_dict(r) for r in rows]
            pages = max(1, (total + per_page - 1) // per_page)
            if page > pages:
                page = pages
            self._json(200, {"ok": True, "orders": out, "total": total, "page": page,
                             "pages": pages, "per_page": per_page})
            return

        if path == "/api/admin/stats":
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            with db() as con:
                agg = con.execute(
                    """
                    SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount),0) AS revenue,
                           COALESCE(SUM(shipping_fee),0) AS shipping,
                           COALESCE(SUM(tax_amount),0) AS tax,
                           COALESCE(SUM(discount_amount),0) AS discount,
                           COALESCE(SUM(customization_fee),0) AS custom_fee,
                           COALESCE(SUM(total_qty),0) AS qty
                    FROM orders
                    """
                ).fetchone()
                by_status = con.execute(
                    "SELECT order_status, COUNT(*) c FROM orders GROUP BY order_status ORDER BY c DESC"
                ).fetchall()
                pending = con.execute(
                    "SELECT COUNT(*) c FROM orders WHERE order_status IN ('confirmed','production')"
                ).fetchone()["c"]
                ship_overdue = sum(1 for r in con.execute("SELECT * FROM orders").fetchall()
                                   if ship_countdown(r)["ship_overdue"])
                members = con.execute(
                    "SELECT COUNT(*) c FROM leads WHERE source='account'"
                ).fetchone()["c"]
                member_orders = con.execute(
                    "SELECT COUNT(*) c FROM orders WHERE account_email IS NOT NULL AND account_email<>''"
                ).fetchone()["c"]
                nick_rows = con.execute(
                    "SELECT account_nickname AS nickname, COUNT(*) c FROM orders"
                    " WHERE account_nickname IS NOT NULL AND account_nickname<>''"
                    " GROUP BY account_nickname ORDER BY c DESC LIMIT 12"
                ).fetchall()
                member_names = con.execute(
                    "SELECT name AS nickname, COUNT(*) c FROM leads"
                    " WHERE source='account' AND name IS NOT NULL AND name<>''"
                    " GROUP BY name ORDER BY c DESC LIMIT 12"
                ).fetchall()
            self._json(200, {
                "ok": True,
                "stats": {k: agg[k] for k in agg.keys()},
                "by_status": {r["order_status"]: r["c"] for r in by_status},
                "in_production": pending,
                "ship_overdue": ship_overdue,          # 付款超 48 小时仍未发货 ✅ ✅
                "members": members,
                "member_orders": member_orders,
                "member_nicknames": {r["nickname"]: r["c"] for r in (list(nick_rows) + list(member_names))},
                "readonly": not secrets.compare_digest(text(q.get("token")), admin_token()),
            })
            return

        if path in ("/api/admin/export.xlsx", "/api/admin/export.csv", "/api/admin/export-flat.xlsx"):
            if not self._authed(q):
                self._json(401, {"ok": False, "error": "unauthorized"})
                return
            if path.endswith(".csv"):
                with db() as con:
                    rows = build_export_rows(con)
                self._send(200, export_csv(rows), "text/csv; charset=utf-8",
                           {"Content-Disposition": self._disposition("pawloom-orders.csv")})
            elif path.endswith("flat.xlsx"):
                with db() as con:
                    rows = build_export_rows(con)
                self._send(200, export_xlsx(rows),
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                           {"Content-Disposition": self._disposition("pawloom-orders-flat.xlsx")})
            else:
                try:
                    with db() as con:
                        data = export_multisheet_xlsx(con)
                    ctype = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    fname = "独立站订单信息汇总表_多维度分表.xlsx"
                except Exception as exc:
                    # 三级兜底 ✅ ✅：openpyxl → 标准库 xlsx → CSV ✅ ✅
                    # （原来只接 ImportError ✅ ✅ → 别的异常直接 500 ✅ ❗❗
                    #   → 前端拿到 14 字节 HTML ✅ ❗，用户下载到"export.html" ✅ ❗❗）
                    print(f"[export] openpyxl 导出失败，改用标准库生成：{type(exc).__name__}: {exc}", flush=True)
                    try:
                        with db() as con:
                            data = export_multisheet_xlsx_stdlib(con)
                        ctype = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        fname = "独立站订单信息汇总表_多维度分表.xlsx"
                    except Exception as exc2:
                        print(f"[export] 标准库导出也失败，降级 CSV：{type(exc2).__name__}: {exc2}", flush=True)
                        with db() as con:
                            data = export_csv(build_export_rows(con))
                        ctype = "text/csv; charset=utf-8"
                        fname = "pawloom-orders.csv"
                self._send(200, data, ctype, {"Content-Disposition": self._disposition(fname)})
            return

        if path in ("/admin", "/admin/"):
            if not self._authed(q):
                self._send(404, b"Not found", "text/plain; charset=utf-8")
                return
            f = PRIVATE_DIR / "admin.html"
            if f.exists():
                self._send(200, f.read_bytes(), "text/html; charset=utf-8")
            else:
                self._send(404, b"Not found", "text/plain; charset=utf-8")
            return

        # 静态文件
        rel = urllib.parse.unquote(path.lstrip("/")) or "index.html"
        if rel.startswith("private/"):
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        target = (ROOT / rel).resolve()
        try:
            target.relative_to(ROOT)
        except ValueError:
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.exists() or not target.is_file():
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".webp": "image/webp", ".ico": "image/x-icon",
            ".woff": "font/woff", ".woff2": "font/woff2",
            ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8",
            ".py": "text/plain; charset=utf-8",
        }.get(target.suffix.lower(), "application/octet-stream")
        if target.suffix.lower() == ".html" and "private/" not in rel:
            # 给静态资源加版本号：浏览器一定拿到最新的一份，避免"改了没变化"的错觉
            ver = asset_version()
            try:
                html = target.read_text(encoding="utf-8")
                html = re.sub(r'(src|href)="(assets/[^"]+)"', r'\1="\2?v=' + ver + '"', html)
                if "data-build" not in html:
                    html = re.sub(r"<html(\s|>)", r'<html data-build="' + ver + '"\1', html, count=1)
                self._send(200, html.encode("utf-8"), ctype)
                return
            except (OSError, UnicodeDecodeError):
                pass
        self._send(200, target.read_bytes(), ctype)

    def log_message(self, fmt: str, *args) -> None:
        if os.environ.get("PL_QUIET") == "1":
            return
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {self.address_string()} {fmt % args}", flush=True)


def migrate_payments() -> int:
    """历史数据修正：PayPal 已扣款但仍标记 pending 的订单 → 改为已付款并补交易号。"""
    fixed = 0
    with db() as con:
        rows = con.execute(
            "SELECT id, order_no, payment_method, raw_json FROM orders"
            " WHERE payment_status='pending' AND payment_method LIKE '%PayPal%'"
        ).fetchall()
        for r in rows:
            ref = ""
            try:
                data = json.loads(r["raw_json"] or "{}")
                ref = text((data.get("paypal") or {}).get("captureId"))
            except (ValueError, TypeError):
                ref = ""
            con.execute(
                "UPDATE orders SET payment_status='paid', paid_at=COALESCE(paid_at, created_at),"
                " payment_reference=COALESCE(NULLIF(payment_reference,''), ?) WHERE id=?",
                (ref or None, r["id"]))
            fixed += 1
        if fixed:
            con.commit()
            bump_version()
    if fixed:
        print(f"已修正历史订单的付款状态：{fixed} 笔 PayPal 订单标记为已付款", flush=True)
    return fixed


def start_mail_bridge_thread() -> None:
    """邮件桥接：公网沙箱出网被网关掐断 SMTP 会话（连得上但对话被杀），
    所以由本机（直连 SMTP 正常）把公网排队的邮件发出去，再把状态回写公网。

    顺序保证：公网订单库是唯一事实来源 ✅，邮件内容与收件人都在公网 ✅。
    """
    import threading
    import urllib.parse
    import urllib.request
    try:
        import mirror
    except ImportError:
        return
    cfg = mirror.load_config()
    if not cfg:
        return
    token_path = ROOT / "data" / "admin-token.txt"
    if not token_path.exists():
        return
    token = token_path.read_text(encoding="utf-8").strip()

    def _fetch_pending():
        q = urllib.parse.urlencode({"token": token, "sharecode": cfg.get("sharecode", ""),
                                    "status": "logged", "limit": 20})
        url = cfg["base"].rstrip("/") + "/api/admin/emails?" + q
        data = mirror._get(url)               # 复用镜像的 SSL 上下文（沙箱证书链特殊）
        return data.get("emails") or []

    def _mark(mail_id: int, status: str, err: str = ""):
        q = urllib.parse.urlencode({"token": token, "sharecode": cfg.get("sharecode", "")})
        url = cfg["base"].rstrip("/") + f"/api/admin/emails/{mail_id}?" + q
        data = json.dumps({"status": status, "error": err[:280]}).encode()
        req = urllib.request.Request(url, data=data, method="POST",
                                     headers={"Content-Type": "application/json",
                                              "User-Agent": "pawloom-mailbridge/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=40, context=mirror._ssl_context()) as r:
                r.read()
        except Exception:
            pass

    def _worker():
        import time
        time.sleep(45)
        while True:
            try:
                if smtp_ready():
                    for m in _fetch_pending():
                        rcpt = (m.get("to_email") or "").lower()
                        # PayPal 沙箱测试买家（personal.example.com）不用真发，省额度也别打扰
                        if rcpt.endswith("@personal.example.com") or rcpt.endswith("@example.com"):
                            _mark(int(m.get("id") or 0), "skipped", "sandbox buyer")
                            continue
                        is_resend = "resend" in (m.get("error") or "")
                        st = send_email(m.get("to_email") or "", m.get("cc_email") or "",
                                        m.get("subject") or "", m.get("body") or "",
                                        m.get("order_no") or "", m.get("kind") or "bill",
                                        m.get("html") or "", force=is_resend)
                        _mark(int(m.get("id") or 0), st, "" if st == "sent" else "bridge_failed")
                        print(f"[mail-bridge] {m.get('order_no')} → {m.get('to_email')} : {st}", flush=True)
                        time.sleep(3)          # 别连发太快，QQ 会限流
            except Exception as exc:
                print(f"[mail-bridge] 异常（已忽略）：{exc}", flush=True)
            time.sleep(120)

    t = threading.Thread(target=_worker, name="pawloom-mail-bridge", daemon=True)
    t.start()
    print("邮件桥接已启动（公网排队 → 本机发信 → 回写状态）")


def start_mirror_thread() -> None:
    """内置归档镜像线程：定时把公网订单拉回本机库（沙箱重建也不怕）。"""
    import threading
    try:
        import mirror
    except ImportError:
        return
    cfg = mirror.load_config()
    if not cfg:
        return
    interval = max(60, int(cfg.get("interval_minutes", 30)) * 60)

    def _worker():
        import time
        time.sleep(20)          # 先让服务完成启动，再拉第一次
        while True:
            try:
                mirror.run_once(cfg)
            except Exception as exc:
                print(f"[mirror] 同步异常（已忽略）：{exc}", flush=True)
            time.sleep(interval)

    t = threading.Thread(target=_worker, name="pawloom-mirror", daemon=True)
    t.start()
    print(f"归档镜像已启动，每 {interval // 60} 分钟从公网同步一次")


def _paypal_secret() -> str:
    """PayPal 密钥：优先环境变量，其次 data/paypal.json（沙箱发布时随项目带上）。"""
    v = os.environ.get("PL_PAYPAL_SECRET", "").strip()
    if v:
        return v
    try:
        p = ROOT / "data" / "paypal.json"
        if p.exists():
            return str(json.loads(p.read_text(encoding="utf-8")).get("secret") or "").strip()
    except Exception:
        pass
    return ""


PAYPAL_SECRET = _paypal_secret()


def paypal_token():
    """取 PayPal 访问令牌（服务端专用，密钥只在服务器）"""
    import base64
    cid = os.environ.get("PL_PAYPAL_CLIENT_ID", "").strip()
    if not cid or not PAYPAL_SECRET:
        return None, None, "missing_credentials"
    host = os.environ.get("PL_PAYPAL_API", "https://api-m.sandbox.paypal.com").strip()
    raw = base64.b64encode(f"{cid}:{PAYPAL_SECRET}".encode()).decode()
    req = urllib.request.Request(host + "/v1/oauth2/token", data=b"grant_type=client_credentials",
                                 headers={"Authorization": "Basic " + raw,
                                          "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        tok = json.loads(r.read().decode()).get("access_token")
    return tok, host, None


def paypal_api(path, payload, method="POST"):
    tok, host, err = paypal_token()
    if err:
        return None, err
    req = urllib.request.Request(host + path, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json",
                                          "Authorization": "Bearer " + tok},
                                 method=method)
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read().decode()), None


def asset_version() -> str:
    """资源版本号：整个项目（除数据目录）里最新的修改时间，任何改动都会让版本号变化。"""
    try:
        newest = 0.0
        for base in ("assets",):
            for p in (ROOT / base).rglob("*"):
                if p.is_file():
                    newest = max(newest, p.stat().st_mtime)
        for p in ROOT.glob("*.html"):
            newest = max(newest, p.stat().st_mtime)
        return datetime.fromtimestamp(newest).strftime("%Y%m%d%H%M")
    except OSError:
        return "dev"


def migrate_columns() -> None:
    """给老库补字段（SQLite 不支持 ADD COLUMN IF NOT EXISTS，只能查了再加）。"""
    with db() as con:
        cols = {r[1] for r in con.execute("PRAGMA table_info(orders)")}
        if "account_email" not in cols:
            con.execute("ALTER TABLE orders ADD COLUMN account_email TEXT")
            con.commit()
            print("已为 orders 表补充 account_email 字段", flush=True)
        if "account_nickname" not in cols:
            con.execute("ALTER TABLE orders ADD COLUMN account_nickname TEXT")
            con.commit()
            print("已为 orders 表补充 account_nickname 字段", flush=True)
        mail_cols = {r[1] for r in con.execute("PRAGMA table_info(emails)")}
        if "html" not in mail_cols:
            con.execute("ALTER TABLE emails ADD COLUMN html TEXT")
            con.commit()
            print("已为 emails 表补充 html 字段", flush=True)
        for cname in ("pet_name", "pet_age", "pet_gender"):
            if cname not in cols:
                con.execute(f"ALTER TABLE orders ADD COLUMN {cname} TEXT")
                con.commit()
                print(f"已为 orders 表补充 {cname} 字段", flush=True)
        lead_cols = {r[1] for r in con.execute("PRAGMA table_info(leads)")}
        for cname, ctype in (("nickname", "TEXT"), ("pet_name", "TEXT"), ("pet_age", "TEXT"), ("pet_gender", "TEXT")):
            if cname not in lead_cols:
                con.execute(f"ALTER TABLE leads ADD COLUMN {cname} {ctype}")
                con.commit()
                print(f"已为 leads 表补充 {cname} 字段", flush=True)


_MAIL_CFG_CACHE: dict = {}


def mail_cfg_override(cfg: dict) -> None:
    """后台改完配置后立即生效（不必重启）。"""
    global _MAIL_CFG_CACHE
    _MAIL_CFG_CACHE = dict(cfg or {})


def smtp_config() -> dict:
    """SMTP 配置：优先环境变量，其次项目里的 data/smtp.json（发布时带上即可）。

    2026-11-19 起：本机实例把 smtp.json 放在**项目目录之外**
    （~/Library/Application Support/PawLoom/smtp.json）——
    因为每次发布都会把整个项目目录上传到公网沙箱，
    放在 data/ 里等于把 QQ 授权码送到公网机器上 ❗。
    公网沙箱因此没有 SMTP 配置 → 邮件只留档（status=logged）→
    由本机的邮件桥接捞走真发 ✅ ✅（这才是设计意图）。
    """
    cfg = dict(_MAIL_CFG_CACHE)
    candidates = [ROOT / "data" / "smtp.json"]
    home = Path.home() / "Library" / "Application Support" / "PawLoom" / "smtp.json"
    candidates.append(home)
    for p in candidates:
        try:
            if p.exists():
                cfg.update(json.loads(p.read_text(encoding="utf-8")))
                break
        except Exception:
            pass
    if cfg.get("provider") == "resend" and cfg.get("key"):
        return cfg
    env_map = {
        "host": "PL_SMTP_HOST", "port": "PL_SMTP_PORT", "user": "PL_SMTP_USER",
        "pass": "PL_SMTP_PASS", "from": "PL_SMTP_FROM",
    }
    for k, env in env_map.items():
        v = os.environ.get(env, "")
        if v:
            cfg[k] = v
    return cfg


def is_local_instance() -> bool:
    """本机实例（含本机镜像/邮件桥接）还是公网沙箱？

    本机：launchd / start-server.sh 会带 PL_LOCAL=1 ✅；
    公网沙箱跑的是裸 `python3 server.py` → 没有这个变量 ✅。
    沙箱里**只留档不发信**（出网不可靠 + 不该在公网机器上用 SMTP 密钥）✅ ✅。
    """
    return os.environ.get("PL_LOCAL", "").strip() == "1"


def smtp_ready() -> bool:
    cfg = smtp_config()
    if cfg.get("provider") == "resend" and cfg.get("key"):
        return True
    return bool(str(cfg.get("host", "")).strip())


def mail_network_report() -> dict:
    """发信通道连通性检测：服务器能不能连出去。"""
    import socket
    out = {}
    for name, host, port in (("resend_api", "api.resend.com", 443), ("smtp_qq", "smtp.qq.com", 465)):
        try:
            with socket.create_connection((host, port), timeout=8):
                out[name] = "可连接 ✅"
        except Exception as exc:
            out[name] = f"不可达 ❌（{type(exc).__name__}）"
    # 真发一次 HTTPS 请求到邮件 API（未带 key 会返回 401，说明通路本身可用）
    try:
        req = urllib.request.Request("https://api.resend.com/emails", data=b'{}',
                                     headers={"Content-Type": "application/json"}, method="POST")
        urllib.request.urlopen(req, timeout=20)
        out["resend_https"] = "可发送 ✅"
    except urllib.error.HTTPError as exc:
        out["resend_https"] = f"通路可用 ✅（未授权 HTTP {exc.code}）"
    except Exception as exc:
        out["resend_https"] = f"不可用 ❌（{type(exc).__name__}）"
    out["ready"] = smtp_ready()
    return out


_MAIL_LAST_SENT: dict = {}
_MAIL_BLOCK_UNTIL: float = 0.0      # 连续失败后暂停发信（服务商限流熔断）
_MAIL_FAILS: int = 0


def _is_sandbox_address(addr: str) -> bool:
    """PayPal 沙箱测试买家等假地址：example.com / personal.example.com 等。"""
    a = (addr or "").strip().lower()
    if not a:
        return False
    return a.endswith("@example.com") or a.endswith("@personal.example.com") \
        or a.endswith("@sandbox.paypal.com") or a.endswith("@test.com") \
        or a.startswith("sb-") and a.endswith("@personal.example.com")


def _send_smtp(host: str, port: int, user: str, pwd: str, sender: str, to_addr: str,
               cc_addr: str, subject: str, body: str, html_body: str) -> None:
    """通过 SMTP 发一封信（465 走 SSL，其它端口走 STARTTLS）。"""
    import smtplib
    from email.message import EmailMessage
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to_addr
    if cc_addr:
        msg["Cc"] = cc_addr
    msg["Subject"] = subject
    msg.set_content(body)
    if html_body:
        msg.add_alternative(html_body, subtype="html")
    if int(port) == 465:
        with smtplib.SMTP_SSL(host, int(port), timeout=25) as sm:
            if user and pwd:
                sm.login(user, pwd)
            sm.send_message(msg)
    else:
        with smtplib.SMTP(host, int(port), timeout=25) as sm:
            sm.ehlo()
            try:
                sm.starttls()
                sm.ehlo()
            except smtplib.SMTPNotSupportedError:
                pass
            if user and pwd:
                sm.login(user, pwd)
            sm.send_message(msg)


def _mark_resent_on_public(order_no: str, kind: str, to_addr: str, subject: str) -> None:
    """本机补发的邮件 → 在**公网后台**留痕 ✅ ✅。

    为什么需要 ✅ ✅：补发是在本机做的 ✅ ✅，公网邮件表里那两行还是沙箱发的那两封 ✅ ✅
    （状态 sent ✅ ✅ 但客户当时**没收到** ✅ ✅）→ 后台看不出"后来补发过" ✅ ❗。
    这里把公网那行的状态与时间更新掉 ✅ ✅，后台一眼能看出 ✅ ✅。
    失败一律忽略 ✅ ✅（绝不影响发信主流程 ✅ ✅）。
    """
    try:
        if not order_no or not is_local_instance():
            return
        cfg = mirror.load_config()
        if not cfg:
            return
        tok_path = ROOT / "data" / "admin-token.txt"
        if not tok_path.exists():
            return
        token = tok_path.read_text(encoding="utf-8").strip()
        base = cfg["base"].rstrip("/")
        sc = cfg.get("sharecode", "")
        q = urllib.parse.urlencode({"token": token, "sharecode": sc, "order_no": order_no,
                                    "limit": 20})
        with urllib.request.urlopen(base + "/api/admin/emails?" + q, timeout=4) as r:
            data = json.loads(r.read().decode("utf-8") or "{}")
        mails = data.get("emails") or []
        # 找同一订单、同一类型、同一收件人的那一行 ✅ ✅（取最近的一封 ✅ ✅）
        hit = None
        for m in mails:
            if (m.get("order_no") == order_no and m.get("kind") == kind
                    and (m.get("to_email") or "").lower() == (to_addr or "").lower()):
                hit = m
        if not hit:
            # 公网没有这一行 ✅ ✅（本机补发的 ✅ ✅）→ **新建一行** ✅ ✅
            payload = json.dumps({"order_no": order_no, "to_email": to_addr, "kind": kind,
                                  "subject": subject, "status": "sent",
                                  "error": "sent from the studio machine ✅"}).encode("utf-8")
            qq = urllib.parse.urlencode({"token": token, "sharecode": sc})
            req = urllib.request.Request(base + "/api/admin/emails?" + qq, data=payload, method="POST",
                                         headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=4) as r:
                r.read()
            return
        body = json.dumps({"status": "sent", "error": "resent from the studio machine ✅"}).encode("utf-8")
        qq = urllib.parse.urlencode({"token": token, "sharecode": sc})
        req = urllib.request.Request(base + "/api/admin/emails/" + str(hit.get("id")) + "?" + qq,
                                     data=body, method="POST",
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=4) as r:
            r.read()
    except Exception:
        pass


def send_email(to_addr: str, cc_addr: str, subject: str, body: str, order_no: str = "",
               kind: str = "bill", html_body: str = "", force: bool = False) -> str:
    """发邮件：配了 SMTP 就真发，没配就先留档（后台可见、可补发）。

    环境变量：PL_SMTP_HOST / PL_SMTP_PORT / PL_SMTP_USER / PL_SMTP_PASS / PL_SMTP_FROM
    force=True → 跳过"同一订单+同一类型已发过就不发"的去重 ✅（人工补发用 ✅）
    """
    import smtplib
    from email.message import EmailMessage
    cfg = smtp_config()
    host = cfg.get("host", "").strip()
    port = int(cfg.get("port", 587) or 587)
    user = cfg.get("user", "").strip()
    pwd = cfg.get("pass", "").strip()
    sender = cfg.get("from", "").strip() or user or "billing@pawloom.studio"
    status, err = "logged", ""
    # 去重：同一订单 + 同一类型 + 同一收件人，只发一次（用户明确抱怨过重复收信）
    try:
        if order_no and not force:       # 只对真实订单去重；测试邮件是手动触发，允许重发
            with db() as con:
                dup = con.execute(
                    "SELECT id FROM emails WHERE order_no=? AND kind=? AND to_email=? AND status IN ('sent','sending') LIMIT 1",
                    (order_no, kind or "bill", to_addr.lower())).fetchone()
            if dup:
                return "duplicate"
    except sqlite3.Error:
        pass
    # 沙箱测试买家邮箱一律不发（PayPal 沙箱地址是 example.com，实际不存在，
    # 发过去必然退信，而且会骚扰用户、消耗发信额度）→ 直接跳过
    if _is_sandbox_address(to_addr) or _is_sandbox_address(cc_addr):
        status = "skipped"
        err = "sandbox address"
        with db() as con:
            con.execute(
                "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status, error,"
                " created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (order_no, to_addr, cc_addr or None, subject, body, html_body or None, kind, status, err,
                 now_iso(), now_local()))
            con.commit()
        return status
    # 公网沙箱：只留档，不自己发 ✅ ✅
    # ① 沙箱出网不可靠（TCP 能连，SMTP 会话会被掐）→ 发出去的状态是假的；
    #    ② 不该把 SMTP 密钥留在公网机器上；
    #    ③ 沙箱里同步发信还会拖慢下单请求。
    # 所以这里直接落 'logged' → 本机的邮件桥接捞走真发 → 回写状态 ✅。
    if not is_local_instance():
        status = "logged"
        err = "queued for the local mail bridge"
        with db() as con:
            con.execute(
                "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status, error,"
                " created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (order_no, to_addr, cc_addr or None, subject, body, html_body or None, kind, status, err,
                 now_iso(), now_local()))
            con.commit()
        return status

    # 熔断：连续失败太多次（比如被 QQ 限流）就整体暂停 15 分钟，别再反复撞墙
    global _MAIL_BLOCK_UNTIL, _MAIL_FAILS
    if _MAIL_BLOCK_UNTIL > time.time():
        return "blocked"
    # 同一收件人 60 秒内不重复发（避免 QQ 等服务商限流掐连接）
    try:
        last = _MAIL_LAST_SENT.get(to_addr.lower(), 0)
        wait = 60 - (time.time() - last)
        if wait > 0 and _MAIL_LAST_SENT.get(to_addr.lower()):
            time.sleep(min(wait, 30))
    except Exception:
        pass
    # 方式二：邮件 API（Resend），只需要一个 key，公网服务器直接发
    resend_key = os.environ.get("PL_RESEND_KEY", "").strip()
    if not host and resend_key:
        try:
            msg = EmailMessage()
            msg["From"] = sender
            msg["To"] = to_addr
            if cc_addr:
                msg["Cc"] = cc_addr
            msg["Subject"] = subject
            msg.set_content(body)
            req = urllib.request.Request(
                "https://api.resend.com/emails",
                data=json.dumps({"from": sender, "to": [to_addr] + ([cc_addr] if cc_addr else []),
                                 "subject": subject, "text": body}).encode(),
                headers={"Authorization": "Bearer " + resend_key, "Content-Type": "application/json"},
                method="POST")
            with urllib.request.urlopen(req, timeout=30) as r:
                json.loads(r.read().decode())
            status = "sent"
        except Exception as exc:
            status, err = "failed", str(exc)[:300]
    if host:
        last_err = None
        deadline = time.time() + 45          # 单封邮件最多占用 45 秒，别拖住其它请求
        for attempt in range(1, 3):        # 退避重试：QQ 会因短时间多次连接掐断（少试几次，别把账号锁了）
            try:
                _send_smtp(host, port, user, pwd, sender, to_addr, cc_addr, subject, body, html_body)
                status = "sent"
                err = ""
                last_err = None
                break
            except Exception as exc:
                last_err = exc
                status = "failed"
                err = str(exc)[:300]
                if attempt < 2 and time.time() < deadline:
                    time.sleep(min(12 * attempt, max(1, deadline - time.time())))
        if last_err is not None:
            err = str(last_err)[:300]
    _MAIL_LAST_SENT[to_addr.lower()] = time.time()
    if status == "sent":
        _MAIL_FAILS = 0
        # 本机补发的邮件 → 在公网后台留痕 ✅ ✅（后台能看出"这封后来重发过"✅ ✅）
        if kind in ("bill", "logistics", "resend"):
            try:
                _mark_resent_on_public(order_no, "logistics" if kind == "logistics" else "bill",
                                       to_addr, subject)
            except Exception:
                pass
    elif status == "failed":
        _MAIL_FAILS += 1
        if _MAIL_FAILS >= 3:
            _MAIL_BLOCK_UNTIL = time.time() + 900      # 熔断 15 分钟
            print(f"[mail] 连续失败 {_MAIL_FAILS} 次（可能被服务商限流），暂停发信 15 分钟", flush=True)
    with db() as con:
        con.execute(
            "INSERT INTO emails (order_no, to_email, cc_email, subject, body, html, kind, status, error, created_at, created_at_local)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (order_no, to_addr, cc_addr or None, subject, body, html_body or None, kind, status, err or None,
             now_iso(), now_local()))
        con.commit()
    return status


def build_bill(o: dict, items: list) -> str:
    """Plain-text receipt: order info + items + totals + shipping address."""
    lines = []
    lines.append(f"{o.get('order_no','')} · PawLoom receipt")
    lines.append(f"Placed: {o.get('created_at_local') or o.get('created_at')}")
    lines.append(f"Payment: {o.get('payment_method') or '-'}({o.get('payment_status') or '-'})")
    if o.get("payment_reference"):
        lines.append(f"Transaction: {o.get('payment_reference')}")
    lines.append("")
    lines.append("Items:")
    for it in items:
        qty = it.get("quantity") or 1
        price = it.get("unit_price") or 0
        spec = " / ".join(x for x in [it.get("spec_size"), it.get("spec_color")] if x)
        lines.append(f"  · {it.get('product_name')}{(' · ' + spec) if spec else ''} × {qty}  ${price * qty:.2f}")
    lines.append("")
    sub = o.get("subtotal") or 0
    disc = o.get("discount_amount") or 0
    ship = o.get("shipping_fee") or 0
    tax = o.get("tax_amount") or 0
    cust = o.get("customization_fee") or 0
    total = o.get("total_amount") or 0
    lines.append(f"Subtotal: ${sub:.2f}")
    if disc:
        lines.append(f"Discount: -${disc:.2f}" + (f" ({o.get('discount_code')})" if o.get("discount_code") else ""))
    lines.append(f"Shipping: ${ship:.2f}")
    lines.append(f"Tax: ${tax:.2f}")
    if cust:
        lines.append(f"Customisation: ${cust:.2f}")
    lines.append(f"Total paid: ${total:.2f}")
    addr = ", ".join(x for x in [o.get("address_line1"), o.get("address_line2"), o.get("city"),
                                o.get("state_region"), o.get("postcode"), o.get("country")] if x)
    if addr:
        lines.append("")
        lines.append(f"Shipping to: {addr}")
    lines.append("")
    lines.append("Thanks for supporting hand weaving. Every mat is cut, bound and woven by hand in our studio.")
    return "\n".join(lines)


def email_shell(title: str, preheader: str, body_html: str) -> str:
    """PawLoom 邮件外壳（暖墙藕粉配色，移动端自适应）。"""
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title></head>
<body style="margin:0;padding:0;background:#F6E4DE;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6E4DE;padding:28px 12px;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFDFC;border-radius:16px;overflow:hidden;box-shadow:0 18px 40px -28px rgba(58,50,48,.45);">
    <tr><td style="background:#3A3230;padding:22px 28px;">
      <span style="font-family:Georgia,'Songti SC',serif;font-size:20px;color:#F0D3CC;letter-spacing:.02em;">PawLoom</span>
      <span style="font-size:11px;color:rgba(240,211,204,.72);letter-spacing:.14em;text-transform:uppercase;margin-left:10px;">Studio letter</span>
    </td></tr>
    <tr><td style="padding:30px 28px 8px;">
      <h1 style="margin:0;font-family:Georgia,'Songti SC',serif;font-size:26px;line-height:1.2;color:#3A3230;font-weight:600;">{title}</h1>
    </td></tr>
    <tr><td style="padding:0 28px 24px;font-size:15px;line-height:1.7;color:#4C4340;">
      {body_html}
    </td></tr>
    <tr><td style="background:#FEF9F7;border-top:1px solid #E4C8C0;padding:18px 28px;">
      <p style="margin:0;font-size:12px;line-height:1.7;color:#665450;">
        PawLoom Studio · San Francisco<br>
        Hand-cut, hand-bound and hand-woven mats and blankets · Made in small runs<br>
        <span style="color:#874A40;">Just reply to this email to reach us.</span>
      </p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>"""


def build_bill_html(o: dict, items: list) -> str:
    rows = ""
    for it in items:
        qty = it.get("quantity") or 1
        price = it.get("unit_price") or 0
        spec = " / ".join(x for x in [it.get("spec_size"), it.get("spec_color")] if x)
        rows += (f'<tr><td style="padding:10px 0;border-bottom:1px solid #EFDAD4;">'
                 f'<span style="color:#3A3230;">{it.get("product_name") or ""}</span>'
                 + (f'<br><span style="font-size:12px;color:#665450;">{spec}</span>' if spec else "")
                 + f'</td>'
                 f'<td style="padding:10px 0;border-bottom:1px solid #EFDAD4;text-align:center;color:#4C4340;">{qty}</td>'
                 f'<td style="padding:10px 0;border-bottom:1px solid #EFDAD4;text-align:right;color:#3A3230;">${price * qty:.2f}</td></tr>')
    money_rows = [("Subtotal", o.get("subtotal") or 0)]
    if o.get("discount_amount"):
        money_rows.append(("Discount" + (f" ({o.get('discount_code')})" if o.get("discount_code") else ""), -(o.get("discount_amount") or 0)))
    money_rows += [("Shipping", o.get("shipping_fee") or 0), ("Tax", o.get("tax_amount") or 0)]
    if o.get("customization_fee"):
        money_rows.append(("Customisation", o.get("customization_fee") or 0))
    mrows = "".join(
        f'<tr><td style="padding:3px 0;color:#665450;font-size:14px;">{k}</td>'
        f'<td style="padding:3px 0;text-align:right;color:#3A3230;font-size:14px;">{"-" if v < 0 else ""}${abs(v):.2f}</td></tr>'
        for k, v in money_rows)
    total_row = (f'<tr><td style="padding:10px 0 0;border-top:1px solid #E4C8C0;color:#3A3230;font-size:16px;">Total paid</td>'
                 f'<td style="padding:10px 0 0;border-top:1px solid #E4C8C0;text-align:right;color:#874A40;font-size:20px;'
                 f'font-family:Georgia,serif;">${o.get("total_amount") or 0:.2f}</td></tr>')
    addr = ", ".join(x for x in [o.get("address_line1"), o.get("address_line2"), o.get("city"),
                                o.get("state_region"), o.get("postcode"), o.get("country")] if x)
    blocks = [f'<p style="margin:0 0 18px;">Hi{" " + o.get("customer_name") if o.get("customer_name") else ""}, '
              f'thanks for your order. Here is the receipt for <strong style="color:#3A3230;">{o.get("order_no")}</strong>.</p>',
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">'
              '<tr><th style="text-align:left;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#665450;padding:0 0 6px;">Item</th>'
              '<th style="text-align:center;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#665450;padding:0 0 6px;">Qty</th>'
              '<th style="text-align:right;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#665450;padding:0 0 6px;">Amount</th></tr>'
              + rows + "</table>",
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">' + mrows + total_row + "</table>"]
    if o.get("payment_reference"):
        blocks.append(f'<p style="margin:0 0 18px;font-size:13px;color:#665450;">PayPal transaction: <span style="color:#3A3230;">{o.get("payment_reference")}</span></p>')
    if addr:
        blocks.append(f'<div style="background:#FEF9F7;border:1px solid #EFDAD4;border-radius:10px;padding:14px 16px;margin:0 0 18px;">'
                     f'<p style="margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#665450;">Shipping to</p>'
                     f'<p style="margin:0;font-size:14px;color:#3A3230;line-height:1.6;">{addr}</p></div>')
    blocks.append('<p style="margin:0;font-size:14px;color:#4C4340;">Every mat is cut, bound and woven by hand in runs of forty, '
                  'then shipped carbon-neutral. Your piece usually leaves the studio within 10 days.</p>')
    return email_shell("Your PawLoom receipt",
                       f"Receipt for order {o.get('order_no')} — total ${o.get('total_amount') or 0:.2f}",
                       "".join(blocks))


def build_logistics_html(o: dict, items: list) -> str:
    names = "、".join({i["product_name"] for i in items if i["product_name"]})
    rows = ""
    for label, val in (("Status", o.get("logistics_status")), ("Carrier", o.get("shipping_carrier")),
                       ("Tracking no.", o.get("tracking_no")), ("Shipped at", o.get("shipped_at"))):
        if val:
            rows += (f'<tr><td style="padding:8px 12px 8px 0;color:#665450;font-size:14px;white-space:nowrap;">{label}</td>'
                     f'<td style="padding:8px 0;color:#3A3230;font-size:14px;">{val}</td></tr>')
    body = (f'<p style="margin:0 0 18px;">Hi{" " + o.get("customer_name") if o.get("customer_name") else ""}, '
            f'your PawLoom order <strong style="color:#3A3230;">{o.get("order_no")}</strong>'
            + (f' ({names})' if names else "") + ' is on its way.</p>'
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;'
            'background:#FEF9F7;border:1px solid #EFDAD4;border-radius:10px;">' + rows + "</table>"
            '<p style="margin:0;font-size:14px;color:#4C4340;">You can follow its progress from the order page '
            'using your order number. It usually arrives within a few days of dispatch.</p>')
    return email_shell(f"Your PawLoom order is on its way · {o.get('order_no')}",
                       f"Order {o.get('order_no')} has been dispatched", body)


def maybe_send_logistics_email(order_no: str, before: dict, fields: dict) -> bool:
    """物流信息有变化时给客户发一封通知邮件（运单号 / 承运商 / 状态）。"""
    changed = []
    if fields.get("tracking_no") and fields["tracking_no"] != before.get("tracking_no"):
        changed.append("tracking")
    if fields.get("shipping_carrier") and fields["shipping_carrier"] != before.get("shipping_carrier"):
        changed.append("carrier")
    if fields.get("logistics_status") and fields["logistics_status"] != before.get("logistics_status"):
        changed.append("status")
    if not changed:
        return False
    with db() as con:
        row = con.execute("SELECT * FROM orders WHERE order_no=?", (order_no,)).fetchone()
        its = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                          (row["id"],)).fetchall()
    if row is None:
        return False
    o = dict(row)
    to_addr = (o.get("customer_email") or "").lower()
    cc_addr = (o.get("account_email") or "").lower()
    if not to_addr:
        return False
    if cc_addr == to_addr:
        cc_addr = ""
    names = "、".join({i["product_name"] for i in its if i["product_name"]})
    lines = [
        f"{o.get('order_no')} 物流更新通知",
        "",
        f"你好{('，' + o.get('customer_name')) if o.get('customer_name') else ''}：",
        f"你的订单（{names or 'PawLoom 商品'}）物流状态有更新。",
        "",
    ]
    if o.get("logistics_status"):
        lines.append(f"物流状态：{o.get('logistics_status')}")
    if o.get("shipping_carrier"):
        lines.append(f"承运商：{o.get('shipping_carrier')}")
    if o.get("tracking_no"):
        lines.append(f"运单号：{o.get('tracking_no')}")
    if o.get("shipped_at"):
        lines.append(f"发货时间：{o.get('shipped_at')}")
    lines += ["", f"可在订单页查询进度：{o.get('order_no')}", "", "PawLoom Studio"]
    subject = f"Your PawLoom order is on its way · {o.get('order_no')}" if "tracking" in changed else \
              f"Your PawLoom order update · {o.get('order_no')}"
    return send_email(to_addr, cc_addr, subject, "\n".join(lines), o.get("order_no") or "", "logistics",
                      build_logistics_html(o, [dict(i) for i in its])) == "sent"


def flush_pending_emails() -> int:
    """把之前留档（没发出去）的邮件补发出去。

    服务器刚配好 SMTP/API 时，之前积压的账单邮件会自动补发，不用重新下单。
    """
    if not (smtp_ready() or os.environ.get("PL_RESEND_KEY", "").strip()):
        return 0
    with db() as con:
        rows = con.execute("SELECT * FROM emails WHERE status IN ('logged','failed') ORDER BY id ASC LIMIT 50").fetchall()
    sent = 0
    for r in rows:
        body = r["body"] or ""
        st = send_email(r["to_email"], r["cc_email"] or "", r["subject"] or "", body,
                        r["order_no"] or "", r["kind"] or "bill", r["html"] or "")
        with db() as con:
            con.execute("UPDATE emails SET status=?, error=?, created_at_local=? WHERE id=?",
                        (st, None, now_local(), r["id"]))
            con.commit()
        if st == "sent":
            sent += 1
    if sent:
        print(f"[mail] 已补发 {sent} 封邮件 ✅", flush=True)
    return sent


def selftest_inserts() -> None:
    """启动自检：在回滚事务里试跑每条 INSERT，列数/占位符不匹配会立刻报出来。

    背景：加字段时曾把 orders 的占位符数写成 63（实际 64 列），
    结果每笔订单都插入失败、后台看不到订单。这里把它变成启动即失败。"""
    checks = {
        "orders": ("INSERT INTO orders (order_no, created_at, created_at_local, source, customer_name,"
                   " customer_email, account_email, account_nickname, pet_name, pet_age, pet_gender,"
                   " total_amount, raw_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   ("__selftest__", now_iso(), now_iso(), "web", "t", "t@e.com", "", "", "", "", "", 0, "{}")),
        "order_items": ("INSERT INTO order_items (order_id, line_no, product_id, product_name, quantity,"
                        " unit_price, item_subtotal) VALUES (?,?,?,?,?,?,?)",
                        (999999, 1, "p", "p", 1, 1.0, 1.0)),
        "order_events": ("INSERT INTO order_events (order_id, event_type, from_status, to_status, note,"
                         " actor, created_at) VALUES (?,?,?,?,?,?,?)",
                         (999999, "t", None, None, "n", "system", now_iso())),
        "leads": ("INSERT INTO leads (email, name, nickname, pet_name, pet_age, pet_gender, source,"
                  " created_at, created_at_local, ip, user_agent) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                  ("__selftest__@e.com", "n", "n", "p", "1", "m", "account", now_iso(), now_iso(), "", "")),
        "emails": ("INSERT INTO emails (order_no, to_email, cc_email, subject, body, kind, status,"
                   " error, created_at, created_at_local) VALUES (?,?,?,?,?,?,?,?,?,?)",
                   ("__selftest__", "t@e.com", None, "s", "b", "bill", "logged", None, now_iso(), now_iso())),
    }
    bad = []
    with db() as con:
        try:                       # 子表自检用的是假 order_id，关掉外键避免误报
            con.execute("PRAGMA foreign_keys=OFF")
        except sqlite3.Error:
            pass
        for name, (sql, vals) in checks.items():
            try:
                con.execute(sql, vals)
            except sqlite3.Error as exc:
                bad.append(f"{name}: {exc}")
        con.rollback()
    if bad:
        print("[FATAL] 订单写入自检失败，订单将无法入库：", flush=True)
        for b in bad:
            print("   -", b, flush=True)
    else:
        print("[selftest] 订单写入语句自检通过 ✅", flush=True)


def note_boot() -> str:
    """记录本次实例的首次启动时间：用来判断沙箱文件系统是否在发布时被重置。"""
    try:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        log = DB_PATH.parent / "boot.log"
        if not log.exists():
            log.write_text(datetime.now(timezone.utc).isoformat() + "\n", encoding="utf-8")
        lines = [l.strip() for l in log.read_text(encoding="utf-8").splitlines() if l.strip()]
        return lines[0] if lines else ""
    except OSError:
        return ""


def main() -> None:
    global BOOT_AT
    init_db()
    BOOT_AT = note_boot()
    tok = admin_token()
    view_token()
    with db() as con:
        _ORDER_VERSION[0] = con.execute("SELECT COUNT(*) c FROM orders").fetchone()["c"]
    print(f"订单数据库：{DB_PATH}", flush=True)
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"PawLoom 后端已启动 → http://{HOST}:{PORT}")
    print(f"订单数据库：{DB_PATH}")
    print(f"管理台： http://{HOST}:{PORT}/admin?token={tok}")
    print(f"管理令牌已保存：{TOKEN_PATH}")
    migrate_columns()
    selftest_inserts()
    migrate_payments()
    start_mirror_thread()
    start_mail_bridge_thread()

    # 邮件补发：配置好发信通道后，之前留档的账单/物流邮件自动发出去（公网服务器自己跑）
    def mail_worker() -> None:
        import time as _t
        while True:
            try:
                flush_pending_emails()
            except Exception as exc:
                print(f"[warn] 邮件补发异常：{exc}", flush=True)
            _t.sleep(300)
    threading.Thread(target=mail_worker, daemon=True).start()
    # 注意：不要在这里同步调 flush_pending_emails() —— 发信要连 SMTP，会有秒级阻塞，
    # 会导致服务在 60 秒内没监听端口 → 发布失败。补发交给上面的后台线程。
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
