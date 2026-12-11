#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""实物照片 → 白底产品图（900×1125）

要点：
  * 不把垫子从背景里抠下来 —— 只用轮廓做"遮罩"，把垫子以外的部分（桌面、手机、人的腿）
    统一换成纯白；垫子本体（含它自带的白色剑麻包边）保留原像素与完整形状。
  * 异形（龟背叶）与长方形（贝壳）都按真实轮廓保留，不做二次裁切。
  * 加一层柔和投影，避免"贴纸感"。
"""
import cv2
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "img"
A = ""   # 填入你的图片路径
B = ""   # 填入你的图片路径


def ellipse_kernel(px):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (px, px))


def crop_to(img, box):
    x0, y0, x1, y1 = box
    return img[y0:y1, x0:x1]


def silhouette(im, fg_rect, work_max=880):
    """GrabCut 求垫子轮廓（仅用作遮罩，不改垫子像素）"""
    H, W = im.shape[:2]
    s = min(1.0, work_max / max(H, W))
    sm = cv2.resize(im, (int(W * s), int(H * s)), interpolation=cv2.INTER_AREA)
    sh, sw = sm.shape[:2]
    mask = np.zeros((sh, sw), np.uint8)
    bgd = np.zeros((1, 65), np.float64)

    m = max(6, int(min(sh, sw) * 0.012))
    mask[:m, :] = cv2.GC_PR_BGD
    mask[-m:, :] = cv2.GC_PR_BGD
    mask[:, :m] = cv2.GC_PR_BGD
    mask[:, -m:] = cv2.GC_PR_BGD
    q = max(16, int(min(sh, sw) * 0.04))
    mask[:q, :q] = cv2.GC_BGD
    mask[:q, -q:] = cv2.GC_BGD
    mask[-q:, :q] = cv2.GC_BGD
    mask[-q:, -q:] = cv2.GC_BGD

    fx0, fy0, fx1, fy1 = [int(v * s) for v in fg_rect]
    fx0 = max(fx0, m + 2); fy0 = max(fy0, m + 2)
    fx1 = min(fx1, sw - m - 2); fy1 = min(fy1, sh - m - 2)
    mask[fy0:fy1, fx0:fx1] = cv2.GC_PR_FGD
    cx, cy = (fx0 + fx1) // 2, (fy0 + fy1) // 2
    rw, rh = int((fx1 - fx0) * 0.30), int((fy1 - fy0) * 0.30)
    mask[cy - rh:cy + rh, cx - rw:cx + rw] = cv2.GC_FGD

    cv2.grabCut(sm, mask, None, bgd, bgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

    # 只保留垫子本体：取"中心核心区"覆盖最多的连通域
    # （白纸可能比垫子还大，不能简单取最大面积；桌面木条、吊绳等会被剔除）
    n, labels, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    if n > 1:
        kx0, ky0, kx1, ky1 = cx - rw, cy - rh, cx + rw, cy + rh
        best, best_cover = 1, -1
        for i in range(1, n):
            comp = (labels[kx0:kx1, ky0:ky1] == i)
            cover = int(comp.sum())
            if cover > best_cover:
                best, best_cover = i, cover
        fg = np.where(labels == best, 255, 0).astype(np.uint8)
    # 闭运算 + 填洞（垫子内部的白色斑点属于本体，要保留）
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, ellipse_kernel(7), iterations=2)
    cont, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    filled = np.zeros_like(fg)
    cv2.drawContours(filled, cont, -1, 255, thickness=cv2.FILLED)
    return cv2.resize(filled, (W, H), interpolation=cv2.INTER_LINEAR)


def white_outside(im, sil):
    """保留垫子原像素（含白色包边），其余换成纯白 + 柔和投影"""
    H, W = im.shape[:2]
    keep = cv2.dilate(sil, ellipse_kernel(21))            # 保留一圈包边
    shadow_src = cv2.dilate(sil, ellipse_kernel(41))
    shadow = cv2.GaussianBlur(shadow_src, (0, 0), 20) / 255.0 * 0.20

    canvas = np.full((H, W, 3), 255, np.float32)
    canvas = canvas * (1 - shadow[..., None])
    a = cv2.GaussianBlur(keep, (0, 0), 1.1) / 255.0
    out = canvas * (1 - a[..., None]) + im.astype(np.float32) * a[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def brand_mark(canvas, cx, cy, scale=1.0, alpha=0.34):
    """右下角品牌标记：爪印 + PAWLOOM（与站点各处同一套图形）"""
    h, w = canvas.shape[:2]
    ink = np.array([58, 50, 48], np.float32)      # #3A3230 (BGR 顺序调整后)
    ink = np.array([48, 50, 58], np.float32)

    def blend(x, y, mask):
        if 0 <= x < w and 0 <= y < h and mask > 0:
            a = alpha * mask
            canvas[y, x] = canvas[y, x] * (1 - a) + ink * a

    # 爪印：4 个脚趾 + 主掌垫（与站点图标同一比例）
    toes = [(-7.0, -8.4, 2.2, 2.6), (-1.5, -10.0, 2.2, 2.6), (4.0, -8.4, 2.2, 2.6), (7.0, -4.0, 2.0, 2.3)]
    for tx, ty, rx, ry in toes:
        cv2.ellipse(canvas, (int(cx + tx * scale), int(cy + ty * scale)),
                    (max(1, int(rx * scale)), max(1, int(ry * scale))),
                    0, 0, 360, (int(ink[0]), int(ink[1]), int(ink[2])), -1, lineType=cv2.LINE_AA)
    pad = np.array([[cx - 7 * scale, cy - 1 * scale], [cx - 4 * scale, cy - 3.6 * scale],
                     [cx + 3 * scale, cy - 3.6 * scale], [cx + 7 * scale, cy - 1 * scale],
                     [cx + 7 * scale, cy + 4 * scale], [cx, cy + 6 * scale],
                     [cx - 7 * scale, cy + 4 * scale]], np.int32)
    cv2.fillPoly(canvas, [pad], (int(ink[0]), int(ink[1]), int(ink[2])), lineType=cv2.LINE_AA)
    # 品牌名
    cv2.putText(canvas, "PAWLOOM", (int(cx - 44 * scale), int(cy + 16 * scale)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.32 * scale, (int(ink[0]), int(ink[1]), int(ink[2])),
                1, cv2.LINE_AA)


def place(canvas_img, out_name, size=(900, 1125), fill=0.88):
    """按垫子外接框裁剪（含 12% 留白），等比放进 4:5 白底画布"""
    H, W = canvas_img.shape[:2]
    ys, xs = np.where(canvas_img[:, :, 0] < 248)
    if len(xs) == 0:
        raise RuntimeError("未找到垫子")
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    bw, bh = x1 - x0, y1 - y0
    mx, my = int(bw * 0.12), int(bh * 0.12)
    x0 = max(0, x0 - mx); y0 = max(0, y0 - my)
    x1 = min(W - 1, x1 + mx); y1 = min(H - 1, y1 + my)
    crop = canvas_img[y0:y1 + 1, x0:x1 + 1]

    CW, CH = size
    s = min(CW * fill / crop.shape[1], CH * fill / crop.shape[0])
    nw, nh = int(crop.shape[1] * s), int(crop.shape[0] * s)
    crop = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LANCZOS4)
    canvas = np.full((CH, CW, 3), 255, np.uint8)
    ox, oy = (CW - nw) // 2, (CH - nh) // 2
    canvas[oy:oy + nh, ox:ox + nw] = crop
    brand_mark(canvas, CW - 58, CH - 34, scale=0.95)     # 右下角品牌标记
    path = OUT / out_name
    cv2.imwrite(str(path), canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 94])
    print(f"  → {path.name}  {CW}×{CH}  垫子 {bw}×{bh}px → {nw}×{nh}px")
    return path


def detail(src_path, out_name, zoom=1.55):
    """第二张：同款的细节特写（放大中心区域），白底"""
    im = cv2.imread(str(src_path))
    H, W = im.shape[:2]
    nw, nh = int(W / zoom), int(H / zoom)
    x = (W - nw) // 2
    y = int(nh * 0.18)
    crop = im[y:y + nh, x:x + nw]
    s = max(900 / crop.shape[1], 1125 / crop.shape[0])
    crop = cv2.resize(crop, (int(crop.shape[1] * s), int(crop.shape[0] * s)), interpolation=cv2.INTER_LANCZOS4)
    ch, cw = crop.shape[:2]
    canvas = np.full((1125, 900, 3), 255, np.uint8)
    oy = max(0, (1125 - ch) // 2)
    ox = max(0, (900 - cw) // 2)
    ch2, cw2 = min(1125, ch), min(900, cw)
    canvas[oy:oy + ch2, ox:ox + cw2] = crop[:ch2, :cw2]
    p = OUT / out_name
    cv2.imwrite(str(p), canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 93])
    print(f"  → {p.name}  细节特写")


print("① 龟背叶（异型）")
im = crop_to(cv2.imread(A), (0, 150, 1280, 1975))     # 去掉上方桌面木条与下方杂物
sil = silhouette(im, (60, 65, 1230, 1795))
white = white_outside(im, sil)
p1 = place(white, "monstera-mat.jpg")
detail(str(p1), "monstera-mat-2.jpg", zoom=1.6)

print("② 贝壳（长方形）")
im = crop_to(cv2.imread(B), (0, 140, 1025, 1590))     # 去掉桌面与人的腿
sil = silhouette(im, (45, 65, 995, 1405))
white = white_outside(im, sil)
p2 = place(white, "shell-mat.jpg")
detail(str(p2), "shell-mat-2.jpg", zoom=1.6)
print("完成")
