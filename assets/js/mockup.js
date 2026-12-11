/* ==========================================================================
   PawLoom — design mockup engine
   - strips a flat background from an uploaded design (edge flood fill + feather)
   - composites it onto the mat / blanket surface, with weave, stitch and light
   - exports gallery-sized JPEGs (and a small one for the basket)
   ========================================================================== */
(function () {
  const OUT_W = 900, OUT_H = 1125;          // 4:5 gallery
  const THUMB_W = 420, THUMB_H = 525;

  /* ------------------------------------------------------------------ utils */
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not read that image"));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error("Could not read that image"));
      reader.readAsDataURL(file);      // data: URL — survives strict CSP (no blob:)
    });
  }

  function hexToRgb(hex) {
    let h = String(hex || "").trim().replace("#", "");
    const valid = /^[0-9a-f]{3}$/i.test(h) || /^[0-9a-f]{6}$/i.test(h);
    if (!valid) h = "d8c6a9";                       // neutral fallback, never NaN
    const n = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
  }

  function shade(rgb, amt) {
    return rgb.map(v => Math.max(0, Math.min(255, Math.round(v + amt))));
  }

  const css = rgb => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ------------------------------------------------- 背景/主体/文字 分色抠图 */
  /* 旧做法：取边界中位色做单一容差泛洪 + 全图羽化 → 边缘糊、主体被误删、颜色串色。
     新做法：先做颜色分簇，再按簇的角色（背景 / 主体 / 文字）分别处理，
             主体与文字一律保留原色，只有背景簇被抠掉。 */

  function colorDistance(r1, g1, b1, r2, g2, b2) {
    const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function segmentDesign(img, tolerance) {
    /* 处理分辨率上限 2400px ✅：细线条/文字更清楚，手机上也不会卡（再大只是白费带宽 ✅）*/
    const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    let data;
    try { data = ctx.getImageData(0, 0, w, h); } catch (e) { return { canvas: c, analysis: null }; }
    const px = data.data;

    /* 本身已透明 → 保持原样 */
    let transparentCorners = 0;
    [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].forEach(([x, y]) => {
      if (px[(y * w + x) * 4 + 3] < 24) transparentCorners++;
    });
    if (transparentCorners >= 3) return { canvas: c, analysis: { clusters: [], passthrough: true } };

    /* ---- 1) 颜色量化与分簇（每通道 4 bit 直方图 → 取主簇）---- */
    const bins = new Map();
    let opaque = 0;
    for (let i = 0; i < w * h; i++) {
      const a = px[i * 4 + 3];
      if (a < 8) continue;
      opaque++;
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const bin = bins.get(key);
      if (bin) { bin.n++; bin.r += r; bin.g += g; bin.b += b; }
      else bins.set(key, { n: 1, r: r, g: g, b: b });
    }
    if (!opaque) return { canvas: c, analysis: { clusters: [], passthrough: true } };

    const tol = Math.max(6, tolerance);           /* 用户滑块 12–90 → 实际距离阈值 */
    const list = Array.from(bins.values())
      .sort((a, b) => b.n - a.n)
      .slice(0, 14)
      .map(b => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, n: b.n }));

    /* 合并过近的簇 */
    const clusters = [];
    for (const cand of list) {
      const hit = clusters.find(k => colorDistance(k.r, k.g, k.b, cand.r, cand.g, cand.b) < tol * 0.9);
      if (!hit) { clusters.push({ r: cand.r, g: cand.g, b: cand.b, n: cand.n }); }
      else {
        const total = hit.n + cand.n;
        hit.r = (hit.r * hit.n + cand.r * cand.n) / total;
        hit.g = (hit.g * hit.n + cand.g * cand.n) / total;
        hit.b = (hit.b * hit.n + cand.b * cand.n) / total;
        hit.n = total;
      }
    }
    clusters.sort((a, b) => b.n - a.n);

    /* ---- 2) 每个像素归簇 ---- */
    const assign = new Int16Array(w * h).fill(-1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (px[i * 4 + 3] < 8) continue;
        const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
        let best = -1, bestD = Infinity;
        for (let k = 0; k < clusters.length; k++) {
          const d = colorDistance(r, g, b, clusters[k].r, clusters[k].g, clusters[k].b);
          if (d < bestD) { bestD = d; best = k; }
        }
        assign[i] = best;
      }
    }

    /* ---- 3) 边界占比 → 判断哪些簇是背景 ---- */
    const borderCount = new Array(clusters.length).fill(0);
    let borderTotal = 0;
    const step = Math.max(1, Math.round(Math.min(w, h) / 200));
    const mark = (x, y) => {
      const i = y * w + x;
      const k = assign[i];
      borderTotal++;
      if (k >= 0) borderCount[k]++;
    };
    for (let x = 0; x < w; x += step) { mark(x, 0); mark(x, h - 1); }
    for (let y = 0; y < h; y += step) { mark(0, y); mark(w - 1, y); }

    clusters.forEach((k, i) => {
      k.share = k.n / opaque;
      k.borderShare = borderTotal ? borderCount[i] / borderTotal : 0;
      k.role = "subject";
    });

    /* 背景：贴着画面边缘、且占比可观（渐变背景可能不止一个簇）*/
    clusters.forEach(k => {
      if (k.borderShare >= 0.28) k.role = "background";
      else if (k.borderShare >= 0.14 && k.share > 0.12) k.role = "background";
    });
    /* 兜底：最大簇若贴边，也当背景 */
    if (clusters.length && clusters[0].borderShare > 0.12) clusters[0].role = "background";

    /* 主体：面积最大且不是背景 */
    const fgCandidates = clusters.filter(k => k.role !== "background");
    fgCandidates.sort((a, b) => b.n - a.n);
    if (fgCandidates.length) fgCandidates[0].role = "subject";

    /* 文字：面积小、不贴边、且被更小范围包裹（细节色）*/
    clusters.forEach(k => {
      if (k.role === "background") return;
      if (k.share <= 0.16 && k.borderShare < 0.04) k.role = "text";
    });

    const bgClusters = clusters.filter(k => k.role === "background");
    const fgClusters = clusters.filter(k => k.role !== "background");
    const bgShare = bgClusters.reduce((s, k) => s + k.share, 0);

    /* 背景几乎占满 → 抠了也没意义，保留原图并告知 */
    if (bgShare > 0.93 || !fgClusters.length) {
      return {
        canvas: c,
        analysis: { clusters: clusters.map(k => ({ rgb: [Math.round(k.r), Math.round(k.g), Math.round(k.b)], share: k.share, role: k.role })), bgShare, fallback: "kept-original" }
      };
    }

    /* ---- 3.5) 背景必须是「与画面边缘主导色接近、且与之连通」的区域 ----
       之前的规则只看"这个颜色簇贴不贴边"，结果人物身上延伸到画面下缘的白衣服
       被整片当成背景抠掉 → 衣服变成下面垫子的颜色 ❗
       这里改成：先找出边缘上占主导的颜色，再从边缘出发做连通搜索，
       只有"颜色接近主导色"且"连得到边缘"的像素才算背景。 */
    const TOL_BG = Math.max(18, Math.min(90, tol));
    let domK = -1, domN = 0;
    const borderHist = {};
    const noteBorder = i => {
      const k = assign[i];
      if (k >= 0) borderHist[k] = (borderHist[k] || 0) + 1;
    };
    for (let x = 0; x < w; x++) { noteBorder(x); noteBorder((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { noteBorder(y * w); noteBorder(y * w + w - 1); }
    for (const k in borderHist) if (borderHist[k] > domN) { domN = borderHist[k]; domK = Number(k); }
    const domC = domK >= 0 ? clusters[domK] : null;
    const reachable = new Uint8Array(w * h);
    if (domC) {
      const stack = [];
      const push = i => {
        if (i < 0 || i >= w * h || reachable[i]) return;
        const o = i * 4;
        if (px[o + 3] < 8) return;
        if (colorDistance(px[o], px[o + 1], px[o + 2], domC.r, domC.g, domC.b) > TOL_BG) return;
        reachable[i] = 1; stack.push(i);
      };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (stack.length) {
        const i = stack.pop();
        const x = i % w, y = (i / w) | 0;
        if (x > 0) push(i - 1);
        if (x < w - 1) push(i + 1);
        if (y > 0) push(i - w);
        if (y < h - 1) push(i + w);
      }
    }

    /* ---- 4) 计算 alpha：背景 → 0；主体/文字 → 255；其余按距离软过渡 ---- */
    const fgMean = fgClusters.map(k => ({ r: k.r, g: k.g, b: k.b }));
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      if (px[o + 3] < 8) continue;
      const r = px[o], g = px[o + 1], b = px[o + 2];
      const k = assign[i];
      if (k >= 0 && clusters[k].role === "background") {
        if (reachable[i]) { px[o + 3] = 0; continue; }
        /* 不可达、但颜色仍贴着背景主导色 → 给一段软过渡，别留硬边 ✅（精细化 ✅）*/
        if (domC) {
          const d = colorDistance(r, g, b, domC.r, domC.g, domC.b);
          const soft = Math.max(0, Math.min(1, (d - TOL_BG * 0.30) / (TOL_BG * 0.70)));
          px[o + 3] = Math.round(255 * soft);
          continue;
        }
        px[o + 3] = 255;
        continue;
      }
      if (k >= 0 && clusters[k].role !== "background") { px[o + 3] = 255; continue; }

      /* 未归簇的像素：按到最近前景 / 最近背景的距离分配软 alpha */
      let dFg = Infinity, dBg = Infinity;
      for (const f of fgMean) {
        const d = colorDistance(r, g, b, f.r, f.g, f.b);
        if (d < dFg) dFg = d;
      }
      for (const bg of bgClusters) {
        const d = colorDistance(r, g, b, bg.r, bg.g, bg.b);
        if (d < dBg) dBg = d;
      }
      const alpha = dBg + dFg > 0 ? (dBg / (dBg + dFg)) * 255 : 255;
      px[o + 3] = Math.round(alpha);
    }

    /* ---- 5) 去色边（despill）：半透明像素颜色拉回前景色，去掉背景残留 ---- */
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const a = px[o + 3];
      if (a === 0 || a >= 250) continue;
      const r = px[o], g = px[o + 1], b = px[o + 2];
      let best = null, bestD = Infinity;
      for (const f of fgMean) {
        const d = colorDistance(r, g, b, f.r, f.g, f.b);
        if (d < bestD) { bestD = d; best = f; }
      }
      if (!best) continue;
      const mix = (1 - a / 255) * 0.92;
      px[o] = Math.round(r + (best.r - r) * mix);
      px[o + 1] = Math.round(g + (best.g - g) * mix);
      px[o + 2] = Math.round(b + (best.b - b) * mix);
    }

    ctx.putImageData(data, 0, 0);
    return {
      canvas: c,
      analysis: {
        clusters: clusters.map(k => ({
          rgb: [Math.round(k.r), Math.round(k.g), Math.round(k.b)],
          share: k.share, role: k.role, borderShare: k.borderShare
        })),
        bgShare, fgShare: 1 - bgShare,
        subjectShare: clusters.filter(k => k.role === "subject").reduce((s, k) => s + k.share, 0),
        textShare: clusters.filter(k => k.role === "text").reduce((s, k) => s + k.share, 0)
      }
    };
  }

  /* ------------------------------------------------------------ fabric plate */
  function drawWeave(ctx, x, y, w, h, rgb, kind) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 22);
    ctx.clip();
    const light = css(shade(rgb, 18)), dark = css(shade(rgb, -14));
    ctx.lineWidth = 1;
    if (kind === "boucle") {
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 900; i++) {
        const px = x + Math.random() * w, py = y + Math.random() * h;
        ctx.fillStyle = i % 2 ? light : dark;
        ctx.beginPath();
        ctx.arc(px, py, 1.1 + Math.random() * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === "waffle") {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = dark;
      for (let gx = x; gx < x + w; gx += 14) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
      for (let gy = y; gy < y + h; gy += 14) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = light;
      for (let gx = x + 7; gx < x + w; gx += 14) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
    } else if (kind === "herringbone") {
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2;
      for (let gy = y - w; gy < y + h; gy += 22) {
        for (let gx = x; gx < x + w; gx += 22) {
          ctx.beginPath();
          ctx.moveTo(gx, gy + 22); ctx.lineTo(gx + 11, gy + 11); ctx.lineTo(gx + 22, gy + 22);
          ctx.stroke();
        }
      }
    } else {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = dark;
      for (let gy = y; gy < y + h; gy += 7) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = light;
      for (let gx = x; gx < x + w; gx += 7) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
    }
    ctx.restore();
  }

  /* 缝标：白底黑字的 PAWLOOM 布标，压在产品底部虚线上（与实拍图一致） */
  function drawLabel(ctx, cx, cy, color) {
    ctx.save();
    ctx.fillStyle = "rgba(255,253,250,.94)";
    roundRect(ctx, cx - 62, cy - 12, 124, 24, 3);
    ctx.fill();
    ctx.fillStyle = "#2B2320";                             /* 近黑字 */
    ctx.font = "600 9px ui-sans-serif, Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "2px";
    ctx.fillText("PAWLOOM", cx, cy + 1);
    ctx.letterSpacing = "0px";
    ctx.restore();
  }

  /* --------------------------------------------------------------- compose */
  function compose(state, design, opts) {
    opts = opts || {};
    const zoom = opts.zoom || 1;
    const c = document.createElement("canvas");
    c.width = OUT_W; c.height = OUT_H;
    const ctx = c.getContext("2d");

    const rgb = hexToRgb(state.color);
    const isBlanket = state.base === "blanket";

    /* studio backdrop — deliberately NEUTRAL.
       The chosen colour belongs to the product only; if the backdrop were tinted with it,
       the whole preview stage (the canvas covers it edge to edge) would change colour. */
    const g = ctx.createRadialGradient(OUT_W * 0.5, OUT_H * 0.34, 60, OUT_W * 0.5, OUT_H * 0.5, OUT_W * 0.85);
    g.addColorStop(0, "#f8f2ec");
    g.addColorStop(1, "#eadfd3");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, OUT_W, OUT_H);

    ctx.save();
    ctx.translate(OUT_W / 2, OUT_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-OUT_W / 2, -OUT_H / 2);

    const pw = isBlanket ? 640 : 740;
    const ph = isBlanket ? 760 : 520;
    const px = (OUT_W - pw) / 2, py = (OUT_H - ph) / 2 - 20;
    const rot = isBlanket ? -0.02 : -0.035;

    ctx.save();
    ctx.translate(OUT_W / 2, py + ph / 2);
    ctx.rotate(rot);
    ctx.translate(-OUT_W / 2, -(py + ph / 2));

    /* shadow */
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.filter = "blur(26px)";
    ctx.fillStyle = "#2b2320";
    roundRect(ctx, px + 6, py + ph - 10, pw, 60, 30);
    ctx.fill();
    ctx.restore();

    /* base fabric */
    roundRect(ctx, px, py, pw, ph, 24);
    ctx.fillStyle = css(rgb);
    ctx.fill();
    drawWeave(ctx, px, py, pw, ph, rgb, state.weave);

    /* 图案织进面料 —— 无论有没有上传稿都生效，且只作用在产品本体上 */
    if (state.pattern && state.pattern !== "plain") {
      drawPattern(ctx, px, py, pw, ph, rgb, state.pattern);
    }

    /* 图层顺序：面料 → wave(织纹) → pattern → 品牌爪印 → 用户上传稿
       上层元素移开后，底下的 pattern 依然连续可见。 */
    drawCenterBrand(ctx, px, py, pw, ph, rgb, state.weave);

    /* uploaded design — 保留原图颜色（不再 multiply 进产品色），支持大小与位置微调 */
    if (design) {
      const inner = { x: px + 34, y: py + 34, w: pw - 68, h: ph - 68 };
      const fit = Math.min(inner.w / design.width, inner.h / design.height);
      const place = state.place || {};
      const userScale = place.scale == null ? 1 : Number(place.scale) || 1;
      const s = fit * userScale;
      const dw = design.width * s, dh = design.height * s;
      /* x / y 为 -100 ~ 100 的相对偏移（相对产品内区半宽/半高），rotate 为角度 */
      const cx = inner.x + inner.w / 2 + (Number(place.x) || 0) * inner.w / 200;
      const cy = inner.y + inner.h / 2 + (Number(place.y) || 0) * inner.h / 200;
      const rot = (Number(place.rotate) || 0) * Math.PI / 180;

      ctx.save();
      roundRect(ctx, px + 18, py + 18, pw - 36, ph - 36, 18);
      ctx.clip();
      ctx.translate(cx, cy);
      if (rot) ctx.rotate(rot);
      /* 1) 原色直出：主体色与文字色按上传稿原样呈现 */
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(design, -dw / 2, -dh / 2, dw, dh);
      /* 2) 极轻的织纹叠加（6%），只加质感、不改变观感颜色 */
      ctx.globalAlpha = 0.06;
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(design, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    /* stitch + edge */
    ctx.save();
    ctx.strokeStyle = css(shade(rgb, -80));
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 9]);
    roundRect(ctx, px + 22, py + 22, pw - 44, ph - 44, 16);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = css(shade(rgb, -55));
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2.4;
    roundRect(ctx, px, py, pw, ph, 24);
    ctx.stroke();
    ctx.restore();

    /* sheen */
    const sheen = ctx.createLinearGradient(px, py, px + pw * 0.7, py + ph);
    sheen.addColorStop(0, "rgba(255,255,255,.18)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0)");
    sheen.addColorStop(1, "rgba(0,0,0,.06)");
    ctx.fillStyle = sheen;
    roundRect(ctx, px, py, pw, ph, 24);
    ctx.fill();

    /* 缝标：白底黑字，压在产品底部虚线上 */
    drawLabel(ctx, px + pw / 2, py + ph - 26, state.color);

    if (state.monogram) {
      ctx.save();
      ctx.fillStyle = state.monoColor || css(shade(rgb, -90));
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      /* 字数越多字号越小，保证 25 个字符也完整落在产品上 */
      const label = state.monogram.toUpperCase();
      let size = 22;
      ctx.font = `600 ${size}px Fraunces, Georgia, serif`;
      const maxW = pw - 150;
      const w = ctx.measureText(label).width;
      if (w > maxW) {
        size = Math.max(10, Math.floor(size * maxW / w));
        ctx.font = `600 ${size}px Fraunces, Georgia, serif`;
      }
      ctx.fillText(label, px + pw / 2, py + ph - 58);
      ctx.restore();
    }

    ctx.restore();  // rotation
    ctx.restore();  // zoom

    return c;
  }

  /* ----------------------------------------------------------- pattern 图案 */
  /* 爪子几何直接取自原产品图 assets/img/everyday-mat.svg：
     4 个旋转脚趾椭圆 + 1 条主掌垫路径，原图为 scale(1.2) 大logo，这里按需缩小。 */
  function drawPaw(ctx, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(4, 6);                       /* 抵消原图 translate(-4,-6) */
    const toe = (x, y, rx, ry, rot) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot * Math.PI / 180, 0, Math.PI * 2);
      ctx.fill();
    };
    toe(-31, -22, 15, 18, -18);
    toe(-9, -36, 14, 17, -6);
    toe(17, -36, 14, 17, 6);
    toe(37, -18, 14, 17, 20);
    ctx.beginPath();
    ctx.moveTo(-41, 10);
    ctx.bezierCurveTo(-41, -4, -29, -12, -15, -14);
    ctx.bezierCurveTo(0, -16, 14, -12, 24, -4);
    ctx.bezierCurveTo(36, 6, 41, 22, 31, 34);
    ctx.bezierCurveTo(21, 46, -3, 50, -19, 42);
    ctx.bezierCurveTo(-33, 35, -41, 24, -41, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* 中间预留区 + 品牌爪印：图案绕开中间，不与爪子重叠 */
  /* 中间品牌爪印：属于"上层图案"，画在 pattern / weave 之上。
     用半透明的面料深色填充 → 底下的 pattern 会隐约透上来，视觉上是织进布里，
     而不是把图案盖住，所以移开任何上层元素都不会留下"没有 pattern 的空洞"。 */
  function drawCenterBrand(ctx, px, py, pw, ph, rgb, kind) {
    const cx = px + pw / 2, cy = py + ph / 2;
    const s = (pw / 580) * 0.9;
    ctx.save();
    ctx.globalAlpha = 0.42;                 /* 半透：pattern 透上来 */
    ctx.fillStyle = css(shade(rgb, -46));
    drawPaw(ctx, cx + 4, cy + 10, s);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.5;                  /* 叠一层薄的面料色，统一色调 */
    ctx.fillStyle = css(rgb);
    drawPaw(ctx, cx + 4, cy + 10, s * 0.98);
    ctx.restore();
  }

  /* 参考实拍图的密度：行距小、列距大，相邻行错开半格 */
  const PAW_PITCH_X = 100, PAW_PITCH_Y = 62, PAW_SCALE = 0.36;
  function drawPattern(ctx, px, py, pw, ph, rgb, pattern) {
    if (!pattern || pattern === "plain") return;
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 24);
    ctx.clip();
    const dark = css(shade(rgb, -34));
    const pale = css(shade(rgb, 30));
    if (pattern === "stripe") {
      ctx.fillStyle = dark;
      ctx.globalAlpha = 0.5;
      for (let x = px + 30; x < px + pw - 10; x += 66) ctx.fillRect(x, py, 28, ph);
      ctx.fillStyle = pale;
      ctx.globalAlpha = 0.5;
      for (let x = px + 30; x < px + pw - 10; x += 66) ctx.fillRect(x + 28, py, 8, ph);
    } else if (pattern === "windowpane") {
      ctx.strokeStyle = dark;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 7;
      for (let x = px + 38; x < px + pw; x += 78) { ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + ph); ctx.stroke(); }
      for (let y = py + 34; y < py + ph; y += 78) { ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + pw, y); ctx.stroke(); }
      ctx.strokeStyle = pale;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3;
      for (let x = px + 38; x < px + pw; x += 78) { ctx.beginPath(); ctx.moveTo(x + 6, py); ctx.lineTo(x + 6, py + ph); ctx.stroke(); }
    } else if (pattern === "paw") {
      /* 图案层连续铺满（不再挖中心禁入区）：图案是底层，任何上层图案移开都露出它 */
      ctx.fillStyle = dark;
      ctx.globalAlpha = 0.6;
      let row = 0;
      for (let gy = py + 46; gy < py + ph - 20; gy += PAW_PITCH_Y, row++) {
        const ox = row % 2 ? PAW_PITCH_X / 2 : 0;
        for (let gx = px + 44; gx < px + pw - 20; gx += PAW_PITCH_X) {
          drawPaw(ctx, gx + ox, gy, PAW_SCALE);
        }
      }
    }
    ctx.restore();
  }

  /* 文本自动换行：按可用宽度切行，并限制行数，保证不超出卡片 */
  function wrapText(ctx, text, maxWidth, maxLines) {
    const src = String(text || "").trim();
    if (!src) return [];
    const lines = [];
    let line = "";
    const push = (t) => {
      lines.push(t);
      if (lines.length >= maxLines) return true;
      return false;
    };
    const words = src.split(/\s+/);
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        if (push(line)) break;
        line = word;
      } else {
        line = test;
      }
      /* 单词本身就超宽 → 硬切 */
      while (line && ctx.measureText(line).width > maxWidth) {
        let cut = line.length;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
        if (push(line.slice(0, cut))) { line = ""; break; }
        line = line.slice(cut);
      }
      if (lines.length >= maxLines) break;
    }
    if (lines.length < maxLines && line) lines.push(line);
    /* 行数超了 → 最后一行加省略号 */
    if (lines.length >= maxLines) {
      let last = lines[maxLines - 1] || "";
      while (last && ctx.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + "…";
    }
    return lines;
  }

  /* ------------------------------------------------- 包装 / 卡片 / 合集 效果图 */
  const KRAFT = "#c3a37c";

  /* 把任意尺寸的效果图放进统一的 4:5 舞台，主图不会被裁切 */
  function toStage(src, tint) {
    const c = document.createElement("canvas");
    c.width = OUT_W; c.height = OUT_H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = tint || "#efe6da";
    ctx.fillRect(0, 0, OUT_W, OUT_H);
    const s = Math.min(OUT_W / src.width, (OUT_H - 90) / src.height);
    const w = src.width * s, h = src.height * s;
    ctx.drawImage(src, (OUT_W - w) / 2, (OUT_H - h) / 2 - 24, w, h);
    return c;
  }

  function boxSource(state) {
    const S = 900;
    const c = document.createElement("canvas");
    c.width = S; c.height = S;
    const ctx = c.getContext("2d");
    const rgb = hexToRgb(state.color || "#e8d8c9");

    ctx.fillStyle = "#f3ece2";
    ctx.fillRect(0, 0, S, S);

    /* 桌面阴影 */
    ctx.save();
    ctx.globalAlpha = 0.18; ctx.filter = "blur(22px)"; ctx.fillStyle = "#2b2320";
    ctx.beginPath(); ctx.ellipse(S / 2, S * 0.74, S * 0.31, S * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    /* 牛皮纸盒 */
    const bw = S * 0.52, bh = S * 0.34, bx = S / 2 - bw / 2, by = S * 0.42;
    ctx.save();
    ctx.fillStyle = KRAFT;
    roundRect(ctx, bx, by, bw, bh, 10); ctx.fill();
    /* 盒盖 */
    ctx.fillStyle = css(shade(hexToRgb(KRAFT), 12));
    roundRect(ctx, bx, by, bw, bh * 0.34, 10); ctx.fill();
    ctx.restore();

    /* 棉绳十字 */
    ctx.save();
    ctx.strokeStyle = css(rgb); ctx.lineWidth = 13; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.moveTo(S / 2, by); ctx.lineTo(S / 2, by + bh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx, by + bh * 0.5); ctx.lineTo(bx + bw, by + bh * 0.5); ctx.stroke();
    ctx.restore();

    /* 蝴蝶结 */
    ctx.save();
    ctx.fillStyle = css(rgb);
    ctx.beginPath(); ctx.ellipse(S / 2 - 26, by - 8, 24, 15, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(S / 2 + 26, by - 8, 24, 15, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(S / 2, by - 6, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    /* 吊牌 + 名字 */
    ctx.save();
    ctx.fillStyle = "#fdfaf4";
    roundRect(ctx, S / 2 + 34, by + bh * 0.56, 118, 74, 8); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.16)"; ctx.lineWidth = 2; ctx.stroke();
    if (state.monogram) {
      ctx.fillStyle = state.monoColor || "#3a3230";
      ctx.textAlign = "center";
      const label = state.monogram.toUpperCase();
      let tsize = 30;
      ctx.font = `600 ${tsize}px Fraunces, Georgia, serif`;
      const maxW = 104;
      const w = ctx.measureText(label).width;
      if (w > maxW) {
        tsize = Math.max(10, Math.floor(tsize * maxW / w));
        ctx.font = `600 ${tsize}px Fraunces, Georgia, serif`;
      }
      ctx.fillText(label, S / 2 + 93, by + bh * 0.56 + 46);
    }
    ctx.restore();

    ctx.fillStyle = "#6b5b4f";
    ctx.font = "500 20px 'Instrument Sans', Helvetica, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Recycled kraft · cotton ribbon", S / 2, S * 0.84);
    return toStage(c);
  }

  function cardSource(state) {
    const W = 900, H = 700;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const rgb = hexToRgb(state.color || "#e8d8c9");

    ctx.fillStyle = "#f3ece2";
    ctx.fillRect(0, 0, W, H);

    const cw = W * 0.56, ch = H * 0.62, cx = W / 2 - cw / 2, cy = H / 2 - ch / 2;
    /* 阴影 */
    ctx.save();
    ctx.globalAlpha = 0.16; ctx.filter = "blur(18px)"; ctx.fillStyle = "#2b2320";
    roundRect(ctx, cx + 6, cy + 12, cw, ch, 8); ctx.fill();
    ctx.restore();

    /* 卡片 */
    ctx.save();
    ctx.fillStyle = "#fdfaf4";
    roundRect(ctx, cx, cy, cw, ch, 8); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.12)"; ctx.lineWidth = 2; ctx.stroke();
    /* 左侧折页阴影 */
    ctx.fillStyle = "rgba(0,0,0,.05)";
    ctx.fillRect(cx, cy, 26, ch);
    ctx.restore();

    /* 内容 */
    ctx.save();
    const cardCx = cx + cw / 2;
    const inner = cw - 96;                     /* 可用宽度 */

    /* logo + 品牌名 */
    ctx.fillStyle = "#5E5358";
    ctx.globalAlpha = 0.9;
    drawPaw(ctx, cardCx - 62, cy + 52, 0.2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#5E5358";
    ctx.font = "600 13px ui-sans-serif, Helvetica, Arial";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    try { ctx.letterSpacing = "4px"; } catch (e) { /* 老浏览器忽略 */ }
    ctx.fillText("PAWLOOM", cardCx - 26, cy + 57);
    try { ctx.letterSpacing = "0px"; } catch (e) { /* noop */ }

    ctx.fillStyle = "#3a3230";
    ctx.font = "400 34px Fraunces, Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("For you", cardCx, cy + 112);
    ctx.strokeStyle = css(rgb); ctx.lineWidth = 3; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.moveTo(cardCx - 40, cy + 134); ctx.lineTo(cardCx + 40, cy + 134); ctx.stroke();
    ctx.globalAlpha = 1;

    /* 留言：自动换行，最多 4 行，宽度不超出卡片内区 */
    ctx.fillStyle = "#6b5b4f";
    let msize = 20;
    ctx.font = `400 ${msize}px 'Instrument Sans', Helvetica, sans-serif`;
    let lines = wrapText(ctx, state.note || "Made slowly, for you.", inner, 4);
    /* 行数太多就自动缩字号，保证不出卡片 */
    while (lines.length > 4 && msize > 13) {
      msize -= 1;
      ctx.font = `400 ${msize}px 'Instrument Sans', Helvetica, sans-serif`;
      lines = wrapText(ctx, state.note || "Made slowly, for you.", inner, 4);
    }
    const lh = msize + 7;
    lines.forEach((ln, i) => ctx.fillText(ln, cardCx, cy + 176 + i * lh));
    if (state.monogram) {
      ctx.fillStyle = state.monoColor || css(shade(rgb, -70));
      let csize = 44;
      ctx.font = `600 ${csize}px Fraunces, Georgia, serif`;
      const label = state.monogram.toUpperCase();
      const maxW = cw - 90;
      const w = ctx.measureText(label).width;
      if (w > maxW) {
        csize = Math.max(14, Math.floor(csize * maxW / w));
        ctx.font = `600 ${csize}px Fraunces, Georgia, serif`;
      }
      ctx.fillText(label, cardCx, cy + ch - 64);
    }
    ctx.restore();

    ctx.fillStyle = "#6b5b4f";
    ctx.font = "500 19px 'Instrument Sans', Helvetica, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Handwritten card · recycled stock", W / 2, H - 42);
    return toStage(c);
  }

  function composeSet(state, productCanvas) {
    const S = 1100;
    const c = document.createElement("canvas");
    c.width = S; c.height = S;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#efe6da";
    ctx.fillRect(0, 0, S, S);

    /* 背景柔光 */
    const g = ctx.createRadialGradient(S * 0.5, S * 0.38, 60, S * 0.5, S * 0.5, S * 0.8);
    g.addColorStop(0, "#f7f0e6");
    g.addColorStop(1, "#e3d6c6");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    /* 产品（左） */
    if (productCanvas) {
      const pw = S * 0.56, ph = pw * (productCanvas.height / productCanvas.width);
      ctx.save();
      ctx.globalAlpha = 0.2; ctx.filter = "blur(16px)"; ctx.fillStyle = "#2b2320";
      ctx.beginPath(); ctx.ellipse(S * 0.36, S * 0.78, pw * 0.42, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.drawImage(productCanvas, S * 0.08, S * 0.12, pw, ph);
    }

    /* 包装盒（右） */
    const box = boxSource(state);
    const bw = S * 0.36;
    ctx.drawImage(box, S * 0.58, S * 0.30, bw, bw);

    /* 卡片（右下） */
    const card = cardSource(state);
    const cw = S * 0.36;
    ctx.drawImage(card, S * 0.58, S * 0.52, cw, cw * (card.height / card.width));

    /* 说明 */
    ctx.fillStyle = "#6b5b4f";
    ctx.font = "500 22px 'Instrument Sans', Helvetica, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Product · gift wrap · card", S / 2, S - 28);
    return toStage(c);
  }

  function composeBox(state) { return toStage(boxSource(state)); }
  function composeCard(state) { return toStage(cardSource(state)); }

  /* 无缝爪印贴图：CSS 预览与画布预览用同一套几何 */
  function patternTile(pattern, hex) {
    if (!pattern || pattern === "plain") return "";
    const tw = PAW_PITCH_X * 2, th = PAW_PITCH_Y * 2;
    const c = document.createElement("canvas");
    c.width = tw; c.height = th;
    const ctx = c.getContext("2d");
    const rgb = hexToRgb(hex || "#e8d8c9");
    ctx.fillStyle = css(shade(rgb, -34));
    ctx.globalAlpha = 0.6;
    for (let j = -1; j <= 2; j++) {
      const off = ((j % 2) + 2) % 2 ? PAW_PITCH_X / 2 : 0;
      for (let i = -1; i <= 2; i++) {
        drawPaw(ctx, i * PAW_PITCH_X + off, j * PAW_PITCH_Y, PAW_SCALE);
      }
    }
    return c.toDataURL("image/png");
  }

  async function process(file, tolerance) {
    const img = await loadImage(file);
    const out = segmentDesign(img, tolerance == null ? 42 : tolerance);
    const src = [img.naturalWidth || img.width, img.naturalHeight || img.height];
    const out2 = out.canvas ? [out.canvas.width, out.canvas.height] : src;
    out.analysis = out.analysis || {};
    out.analysis.source_px = src;
    out.analysis.processed_px = out2;
    /* 低于 800px 放到垫子上会发糊 → 提示客户换高清图 ✅ */
    out.analysis.too_small = Math.max(src[0], src[1]) < 800;
    out.analysis.down_scaled = Math.max(src[0], src[1]) > 2400;
    return { canvas: out.canvas, analysis: out.analysis, name: file.name };
  }

  function exportJpeg(canvas, w, h, quality) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fffdfa";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(canvas, 0, 0, w, h);
    return c.toDataURL("image/jpeg", quality || 0.85);
  }

  window.PL = window.PL || {};
  PL.mockup = {
    process,
    compose,
    composeBox,
    composeCard,
    composeSet,
    drawPattern,
    patternTile,
    exportJpeg,
    sizes: { w: OUT_W, h: OUT_H, thumbW: THUMB_W, thumbH: THUMB_H }
  };
})();
