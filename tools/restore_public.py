#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把本机归档库的订单补回公网实例（发布后必跑）

原因：每次发布都会重启沙箱，公网订单库可能变空；本机归档是唯一持久副本。
本脚本把"本机有、公网没有"的订单重新提交到公网，保证公网看到的是全量数据。
"""
import json
import os
import pathlib
import sqlite3
import sys
import urllib.request

# 配置来源：环境变量优先，其次 data/mirror.json，最后默认值
BASE = os.environ.get("PL_BASE_URL", "https://pawloom.example.com")
SHARECODE = os.environ.get("PL_SHARECODE", "")
TOKEN_FILE = pathlib.Path(
    os.environ.get("PL_DB_PATH", "").strip()
    or pathlib.Path.home() / "Library/Application Support/PawLoom/orders.db"
)
DATA_DIR = pathlib.Path(__file__).resolve().parent.parent / "data"


def token():
    return (DATA_DIR / "admin-token.txt").read_text(encoding="utf-8").strip()


def api_get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "pawloom-restore/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def api_post(path, payload):
    req = urllib.request.Request(BASE + path, data=json.dumps(payload).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def local_orders():
    con = sqlite3.connect(str(TOKEN_FILE))
    con.row_factory = sqlite3.Row
    rows = con.execute("SELECT * FROM orders ORDER BY created_at").fetchall()
    out = []
    for o in rows:
        items = con.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY line_no",
                            (o["id"],)).fetchall()
        out.append((dict(o), [dict(i) for i in items]))
    con.close()
    return out


def to_payload(o, items):
    addr = {
        "line1": o["address_line1"] or "", "line2": o["address_line2"] or "",
        "city": o["city"] or "", "state": o["state_region"] or "",
        "zip": o["postcode"] or "", "country": o["country"] or "",
    }
    totals = {
        "subtotal": o["subtotal"] or 0, "discount": o["discount_amount"] or 0,
        "shipping": o["shipping_fee"] or 0, "tax": o["tax_amount"] or 0,
        "total": o["total_amount"] or 0,
    }
    payload = {
        "number": o["order_no"], "createdAt": o["created_at"], "currency": o["currency"] or "USD",
        "status": o["order_status"] or "confirmed", "shippingMethod": o["shipping_method"] or "standard",
        "eta": o["eta"] or "", "email": o["customer_email"] or "", "name": o["customer_name"] or "",
        "phone": o["customer_phone"] or "", "address": addr,
        "payment": o["payment_method"] or "", "payment_status": o["payment_status"] or "pending",
        "payment_reference": o["payment_reference"] or "", "paid_at": o["paid_at"] or "",
        "discount_code": o["discount_code"] or "", "discount_rate": o["discount_rate"],
        "tax_rate": o["tax_rate"], "note": o["customer_note"] or "",
        "source_channel": o["source_channel"] or "", "utm_campaign": o["utm_campaign"] or "",
        "admin_note": o["admin_note"] or "", "cost_amount": o["cost_amount"],
        "totals": totals,
        "items": [{
            "id": i["product_id"] or "", "title": i["product_name"] or "", "sku": i["sku"] or "",
            "size": i["spec_size"] or "", "color": i["spec_color"] or "",
            "qty": i["quantity"] or 1, "price": i["unit_price"] or 0,
            "customization_fee": i["customization_fee"] or 0,
        } for i in items],
    }
    return payload


def main():
    tk = token()
    remote = api_get(f"/api/admin/orders?token={tk}&sharecode={SHARECODE}")
    have = {o["order_no"] for o in remote.get("orders", [])}
    local = local_orders()
    missing = [(o, its) for o, its in local if o["order_no"] not in have]
    print(f"公网现有 {len(have)} 笔 / 本机归档 {len(local)} 笔")
    if not missing:
        print("✅ 公网已是全量，无需补传")
        return 0
    ok = 0
    for o, its in missing:
        try:
            r = api_post(f"/api/orders?sharecode={SHARECODE}", {"order": to_payload(o, its), "meta": {}})
            if r.get("ok"):
                ok += 1
                print(f"  ↺ 已补传 {o['order_no']}（{o['customer_email']} · ${o['total_amount']}）")
        except Exception as exc:
            print(f"  ✗ {o['order_no']} 失败：{exc}")
    print(f"补传完成：{ok}/{len(missing)} 笔")
    return 0


if __name__ == "__main__":
    sys.exit(main())
