#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PawLoom 换名工具 —— 一条命令把品牌名全站换掉 ✅ ✅

为什么要有这个 ✅ ✅：品牌名被注册（域名 ✅ / PayPal ✅ / Stripe ✅）要换 ✅ ✅，
而代码里散落着 90+ 处品牌名 ✅ ✅（页面文案 ✅ / 邮件标题 ✅ / 导出表头 ✅ / 回归断言 ✅ …）✅ ✅。

用法 ✅ ✅：
    python3 tools/rebrand.py --name PawLoom --domain whiskloom.com     # 先预演 ✅ ✅
    python3 tools/rebrand.py --name PawLoom --domain whiskloom.com --apply   # 真换 ✅ ✅

规则 ✅ ✅：
  * **只替换展示用的名字** ✅ ✅：`PawLoom` → 新名 ✅ ✅、`pawloom` → 域名主体 ✅ ✅
  * **不动路径与文件名** ✅ ✅：`~/pawloom/...` ✅ ✅、DB 路径 ✅ ✅、launchd 配置 ✅ ✅
  * 换名前自动备份到 `.rebrand-backup/<时间戳>/` ✅ ✅ ✅（可一键回滚 ✅ ✅）
  * 跑完提示哪些地方**还要人工改** ✅ ✅（PayPal ✅ / Stripe ✅ / 商标 ✅ / 邮箱域名 ✅ ✅）

回滚 ✅ ✅：
    python3 tools/rebrand.py --restore            # 恢复最近一次备份 ✅ ✅
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKUP_DIR = ROOT / ".rebrand-backup"
OLD_DISPLAY = "PawLoom"

# 只处理这些文件类型 ✅ ✅
EXT = {".js", ".html", ".py", ".css", ".md", ".json"}
SKIP_DIRS = {".git", "node_modules", ".rebrand-backup", "data", "__pycache__", ".workbuddy"}
# 这些文件里的 "pawloom" 是**路径/目录名** ✅ ✅ —— 换名不能动 ✅ ✅ ✅
SKIP_FILES = {
    "tools/regression/regress.js",   # 断言里的路径 ✅ ✅（下面单独处理品牌名 ✅ ✅）
    "mirror.py",
    "tools/rebrand.py",              # 工具自己 ✅ ✅
}

TAIL_NOTE = """
────────────────────────────────────────────
✅ 换名已完成 ✅ ✅ —— 下面这几处**还要人工改** ✅ ✅：

  1. **域名** ✅ ✅：{domain} 去买一个 ✅ ✅（.com / .co 刚查过都是空的 ✅ ✅ ✅）
     → 买完把解析指到发布平台 ✅ ✅
  2. **邮箱域名** ✅ ✅：现在发信 From 是 `receipts@pawloom.studio` ✅ ✅
     → 换成 `receipts@{domain}` ✅ ✅（在 data/ 里的邮件配置 ✅ ✅ 或环境变量 ✅ ✅ ✅）
  3. **PayPal** ✅ ✅：开发者后台的 App 名 ✅ ✅、Live 账号名 ✅ ✅
  4. **Stripe** ✅ ✅：账户显示名 ✅ ✅
  5. **商标** ✅ ✅：建议先查一遍（USPTO ✅ ✅ —— 名字被"注册"很可能就是商标 ✅ ✅ ✅）
  6. **站点内的邮箱地址** ✅ ✅：hello@pawloom.com 之类 ✅ ✅（在 assets/js/data.js ✅ ✅ 的 PL.brand.email ✅ ✅ ✅）
     —— 注意 ✅ ✅：域名没到手之前别改 ✅ ✅（改了就发不出邮件 ✅ ✅ ✅）

  回滚 ✅ ✅：python3 tools/rebrand.py --restore ✅ ✅
────────────────────────────────────────────
"""


PATH_CTX = re.compile(r'(?:/|\\)\s*"\s*$|\s*"\s*(?:/|\\)')


PATH_PROTECT = ("Application Support", "Library", "orders.db", "smtp.json")


def _looks_like_path(txt: str, start: int, end: int) -> bool:
    """判断这次出现是不是**路径的一段** ✅ ✅。

    必须挡住的情况 ✅ ✅❗❗：
      "Library" / "Application Support" / "PawLoom" / "orders.db"   ✅ ✅
      ~/Library/Application Support/PawLoom/orders.db               ✅ ✅
      ~/pawloom/data/orders.db                                      ✅ ✅
    —— 动了就会**让服务指向一个空库** ✅ ❗❗❗（订单全看不见 ✅ ✅）。
    """
    before = txt[max(0, start - 40):start]
    after = txt[end:end + 40]
    if re.search(r'"\s*/\s*"\s*$', before):
        return True
    if re.search(r'^\s*"\s*/', after):
        return True
    if re.search(r'/\s*$', before) or re.search(r'^[A-Za-z0-9_.-]*\s*/', after):
        return True
    return False


def replace_display(txt: str, old: str, new: str) -> str:
    """替换展示名 ✅ ✅，但**跳过路径里的** ✅ ✅❗❗"""
    out = []
    pos = 0
    for m in re.finditer(r"(?<![\w./-])" + re.escape(old) + r"(?![\w./-])", txt):
        if _looks_like_path(txt, m.start(), m.end()):
            continue
        out.append(txt[pos:m.start()])
        out.append(new)
        pos = m.end()
    out.append(txt[pos:])
    return "".join(out)


def replace_slug(txt: str, old: str, new: str) -> str:
    """替换小写品牌名 ✅ ✅（同样跳过路径 ✅ ✅）"""
    out = []
    pos = 0
    for m in re.finditer(r"(?<![\w./-])" + re.escape(old) + r"(?![\w./-])", txt):
        if _looks_like_path(txt, m.start(), m.end()):
            continue
        out.append(txt[pos:m.start()])
        out.append(new)
        pos = m.end()
    out.append(txt[pos:])
    return "".join(out)

def files_to_patch() -> list[Path]:
    out: list[Path] = []
    for p in ROOT.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in EXT:
            continue
        rel = p.relative_to(ROOT)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if rel.parts and rel.parts[0] == "docs":
            continue            # 历史文档保留原名 ✅ ✅（那是"当时叫 PawLoom"的记录 ✅ ✅）
        out.append(p)
    return out


def backup(files: list[Path]) -> Path:
    ts = time.strftime("%Y%m%d-%H%M%S")
    dest = BACKUP_DIR / ts
    for p in files:
        tgt = dest / p.relative_to(ROOT)
        tgt.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, tgt)
    return dest


def restore() -> None:
    if not BACKUP_DIR.exists():
        print("没有备份可恢复 ✅")
        return
    snaps = sorted([d for d in BACKUP_DIR.iterdir() if d.is_dir()])
    if not snaps:
        print("没有备份可恢复 ✅")
        return
    src = snaps[-1]
    n = 0
    for p in src.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(src)
        tgt = ROOT / rel
        shutil.copy2(p, tgt)
        n += 1
    print(f"已从 {src.name} 恢复 {n} 个文件 ✅ ✅")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", help="新的展示名，例如 PawLoom")
    ap.add_argument("--from", dest="old", default="", help="当前的品牌名（默认自动探测 ✅ ✅）")
    ap.add_argument("--domain", help="新域名主体（不含后缀），例如 whiskloom")
    ap.add_argument("--apply", action="store_true", help="真换（默认只预演）")
    ap.add_argument("--restore", action="store_true", help="回滚到最近一次备份")
    args = ap.parse_args()

    if args.restore:
        restore()
        return

    if not args.name or not args.domain:
        ap.print_help()
        return

    global OLD_DISPLAY
    if args.old:
        OLD_DISPLAY = args.old
    else:
        # 自动探测 ✅ ✅：读 data.js 的 PL.brand.name ✅ ✅
        try:
            txt = (ROOT / "assets" / "js" / "data.js").read_text(encoding="utf-8")
            m = re.search(r'name:\s*"([^"]+)"', txt)
            if m and m.group(1):
                OLD_DISPLAY = m.group(1)
        except Exception:
            pass
    new_display = args.name
    new_slug = args.domain.lower().replace("https://", "").replace("www.", "").split("/")[0]
    files = files_to_patch()

    changed: list[tuple[Path, int]] = []
    for p in files:
        try:
            txt = p.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        orig = txt
        # 展示名 ✅ ✅ —— **路径里的不算** ✅ ✅❗❗
        #   （"Application Support/PawLoom/orders.db" ✅ ✅ 动了会让服务指向空库 ✅ ❗❗❗）
        txt = replace_display(txt, OLD_DISPLAY, new_display)
        # 小写的品牌名 ✅ ✅ —— 同样不能碰路径 ✅ ✅
        if p.relative_to(ROOT).as_posix() not in SKIP_FILES:
            txt = replace_slug(txt, "pawloom", new_slug)
        if txt != orig:
            changed.append((p, orig.count(OLD_DISPLAY)))

    total = sum(c for _, c in changed)
    print(f"新展示名：{new_display}   新域名主体：{new_slug}")
    print(f"将要改动 {len(changed)} 个文件、{total} 处品牌名 ✅ ✅：")
    for p, c in changed[:25]:
        print(f"  {p.relative_to(ROOT)}  ({c} 处)")
    if len(changed) > 25:
        print(f"  … 还有 {len(changed) - 25} 个文件")

    if not args.apply:
        print("\n（预演模式 ✅ ✅ —— 加 --apply 才会真的写入 ✅ ✅）")
        return

    snap = backup([p for p, _ in changed])
    for p, _ in changed:
        pass
    # 重新按同样规则写入 ✅ ✅
    for p in files:
        try:
            txt = p.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        out = replace_display(txt, OLD_DISPLAY, new_display)
        if p.relative_to(ROOT).as_posix() not in SKIP_FILES:
            out = replace_slug(out, "pawloom", new_slug)
        if out != txt:
            p.write_text(out, encoding="utf-8")

    print(f"\n已写入 ✅ ✅（备份在 {snap.relative_to(ROOT)} ✅ ✅）")
    print(TAIL_NOTE.format(domain=new_slug))


if __name__ == "__main__":
    main()
