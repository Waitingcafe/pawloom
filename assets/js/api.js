/* PawLoom — 订单数据集合客户端（对接 server.py）
 *
 * 站点本身是纯前端 demo，这里补上"下单后把订单送到后台"的通道：
 *   · PL.api.submitOrder(order)  结账完成后上报（不阻塞跳转，失败不影响下单）
 *   · PL.api.lookupOrder(no,email) 订单追踪：先查后台，查不到再回落本地
 *   · PL.api.admin.*             管理台用（令牌保护）
 *
 * 上报字段在 prepare() 里补齐：折扣码/折扣率/税率、渠道来源、落地页、设备、
 * 定制费、以及行级小计 —— 财务对账与用户侧追踪需要的东西。
 */
(function () {
  const P = (window.PL = window.PL || {});
  let backend = null;          // null=未探测 true=后端可用 false=纯静态站点

  const q = new URLSearchParams(location.search);

  /* ---------------------------------------------------------------- 工具 */
  function deviceType() {
    const ua = navigator.userAgent || "";
    if (/iPad|Tablet/i.test(ua)) return "tablet";
    if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
    return "desktop";
  }

  function extraCost(item) {
    // 定制件的加价项（刺绣等）单独拆出来，作为"定制费"
    const custom = item && item.custom;
    if (!custom || !custom.extras || !custom.extras.length) return 0;
    const extras = (P.custom && P.custom.extras) || [];
    let sum = 0;
    custom.extras.forEach(id => {
      const def = extras.find(e => e.id === id);
      if (def && def.delta) sum += def.delta;
    });
    return Math.round(sum * 100) / 100;
  }

  /* ---------------------------------------------------- 采集字段补全 */
  function prepare(order) {
    const items = (order.items || []).map(it => {
      const qty = Number(it.qty) || 1;
      const unit = Number(it.price) || 0;
      const fee = extraCost(it);
      return {
        id: it.id || "",
        title: it.title || "",
        sku: it.sku || "",
        size: it.size || "",
        color: it.color || "",
        qty: qty,
        price: unit,
        item_subtotal: Math.round(unit * qty * 100) / 100,
        customization_fee: fee,
        item_total: Math.round((unit * qty) * 100) / 100,
        image: it.image || "",
        custom: it.custom || null
      };
    });

    const discountCode = order.discount_code || "";
    const def = discountCode && P.discounts ? P.discounts[discountCode] : null;

    return Object.assign({}, order, {
      items: items,
      discount_code: discountCode,
      discount_rate: order.discount_rate != null
        ? order.discount_rate
        : (def && def.type === "percent" ? def.value / 100 : (def ? 0 : null)),
      tax_rate: order.tax_rate != null ? order.tax_rate : (P.brand ? P.brand.taxRate : null),
      created_at_local: new Date(order.createdAt || Date.now()).toLocaleString("sv-SE"),
      source_channel: order.source_channel || q.get("utm_source") || (document.referrer ? "referral" : "direct"),
      utm_source: order.utm_source || q.get("utm_source") || "",
      utm_medium: order.utm_medium || q.get("utm_medium") || "",
      utm_campaign: order.utm_campaign || q.get("utm_campaign") || "",
      referrer: order.referrer || document.referrer || "",
      landing_page: order.landing_page || location.pathname + location.search,
      locale: navigator.language || "",
      device_type: deviceType(),
      terms_version: order.terms_version || (P.brand && P.brand.termsVersion) || "2026-01"
    });
  }

  /* ------------------------------------------------------------- 后端探测 */
  async function probe() {
    if (backend === true) return true;          /* 只缓存成功结果，失败不缓存，避免一次抖动就永久判死 */
    try {
      const r = await fetch(apiUrl("/api/ping"), { method: "GET", cache: "no-store" });
      const ct = r.headers.get("content-type") || "";
      backend = r.ok && ct.indexOf("json") >= 0;
    } catch (e) {
      backend = false;
    }
    return backend;
  }

  /* --------------------------------------------------------------- 写入 */
  const QUEUE_KEY = "pl_pending_orders";
  const LEAD_QUEUE_KEY = "pl_pending_leads";

  function queueOrder(order) {
    try {
      const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      if (!q.some(x => x.number === order.number)) {
        q.push(order);
        localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-50)));
      }
    } catch (e) { /* 存储不可用则放弃，不影响下单 */ }
  }

  function dequeue(order) {
    try {
      const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]").filter(x => x.number !== order.number);
      localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    } catch (e) { /* ignore */ }
  }

  /* 分享码：从当前地址取（也兼容 ?p=… 之外的旧写法）。
     所有 API 请求都带上它 —— 这样即使浏览器 Cookie 掉了（隐私模式/新标签/过期），
     订单照样能送到服务器，不会卡在本地队列里。 */
  function shareCode() {
    try {
      const sp = new URLSearchParams(location.search).get("sharecode");
      if (sp) { try { localStorage.setItem("pl_sharecode", sp); } catch (e) {} return sp; }
      const cached = localStorage.getItem("pl_sharecode");
      if (cached) return cached;
    } catch (e) {}
    return "";
  }
  function apiUrl(path) {
    const sc = shareCode();
    if (!sc) return path;
    /* ⚠️ path 里可能已经有 query ✅ ✅（比如 /api/orders/xxx?email=… ✅ ✅）
       → 必须用 & ✅ ✅，否则会拼成 "?sharecode=xx?email=yy" ✅ ❗❗
       → 服务端拿不到 email ✅ ❗❗ → 403 ✅ ❗❗（查单/查单据一路失败 ✅ ✅）*/
    return path + (path.indexOf("?") > -1 ? "&" : "?") + "sharecode=" + encodeURIComponent(sc);
  }

  async function sendOrder(order) {
    const payload = prepare(order);
    const r = await fetch(apiUrl("/api/orders"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: payload, meta: { hp: "", order_no: payload.number, ts: Date.now() } }),
      keepalive: true
    });
    const ct = r.headers.get("content-type") || "";
    const j = await r.json().catch(() => ({}));
    if (ct.indexOf("json") < 0) throw new Error("gateway_blocked");   /* 拿到的是拦截页，不是 JSON */
    if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || "http_" + r.status);
    return j;
  }

  /* 注册/订阅邮箱上报：注册邮箱与付款邮箱都要进后台的集合 */
  function queueLead(lead) {
    try {
      const q = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]");
      if (!q.some(x => x.email === lead.email && x.source === lead.source)) {
        q.push(lead);
        localStorage.setItem(LEAD_QUEUE_KEY, JSON.stringify(q.slice(-100)));
      }
    } catch (e) { /* 存不了就算了 */ }
  }
  function dequeueLead(lead) {
    try {
      const q = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]")
        .filter(x => !(x.email === lead.email && x.source === lead.source));
      localStorage.setItem(LEAD_QUEUE_KEY, JSON.stringify(q));
    } catch (e) { /* ignore */ }
  }
  function leadBody(lead) {
    return JSON.stringify({
      email: lead.email, name: lead.name || "", nickname: lead.nickname || "",
      source: lead.source || "account",
      pet_name: lead.pet_name || "", pet_age: lead.pet_age || "", pet_gender: lead.pet_gender || "",
      user_agent: (navigator.userAgent || "").slice(0, 300)
    });
  }
  async function sendLead(lead) {
    const r = await fetch(apiUrl("/api/leads"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: leadBody(lead),
      keepalive: true
    });
    if (!r.ok) throw new Error("http_" + r.status);
    try { return await r.json(); } catch (e) { return {}; }
  }
  /* 页面被切走/关闭时的**最后一搏** ✅ ✅：sendBeacon ✅ ✅
     —— iPhone 用户注册完立刻切走（微信里注册完就回消息 ✅ ✅）→
        fetch 会被掐 ✅ ❗❗，beacon 能在页面卸载后继续发出去 ✅ ✅ ✅
     （2026-11-19 两位新 iPhone 客户的注册留资就是这样丢的 ✅ ✅）*/
  function beaconLead(lead) {
    try {
      if (!navigator.sendBeacon) return false;
      const blob = new Blob([leadBody(lead)], { type: "application/json" });
      return !!navigator.sendBeacon(apiUrl("/api/leads"), blob);
    } catch (e) { return false; }
  }
  /* 页面隐藏/卸载时，把还没发出去的留资用 beacon 补发 ✅ ✅ */
  function flushLeadsOnExit() {
    let q = [];
    try { q = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]"); } catch (e) { q = []; }
    q.forEach(l => { if (beaconLead(l)) dequeueLead(l); });
  }
  async function reportLead(email, name, source, nickname, pet) {
    if (!email) return false;
    const lead = { email, name: name || "", nickname: nickname || "", source: source || "account",
                   pet_name: (pet && pet.name) || "", pet_age: (pet && pet.age) || "", pet_gender: (pet && pet.gender) || "",
                   user_agent: (navigator.userAgent || "").slice(0, 300) };
    /* 和订单一样：先重试 3 次，还不行就入队，持续补传 */
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const known = await sendLead(lead);
        dequeueLead(lead);
        /* 服务端已有昵称而本地没有 → 自愈补全（老用户重新登录时用）*/
        try {
          if (known && known.nickname && window.PL && PL.store) {
            const u = PL.store.user();
            if (u && u.email === email && !u.nickname) {
              PL.store.login(email, known.nickname, u.pet);
            }
          }
        } catch (e) { /* ignore */ }
        return true;
      }
      catch (e) { if (attempt < 3) await new Promise(r => setTimeout(r, 600 * attempt)); }
    }
    queueLead(lead);
    scheduleFlush();
    return false;
  }

  async function submitOrder(order) {
    if (!(await probe())) {
      /* 后端暂时不可达：照样入队，等服务恢复后自动补传 —— 绝不丢单 */
      queueOrder(order);
      scheduleFlush();
      return { ok: false, reason: "queued" };
    }
    /* 先就地重试 3 次（发布重启、瞬时抖动都不会丢单）*/
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const j = await sendOrder(order);
        dequeue(order);
        return j;
      } catch (e) {
        if (attempt < 3) await new Promise(r => setTimeout(r, 600 * attempt));
      }
    }
    /* 仍失败：入本地队列，后台持续补传，绝不丢单 */
    queueOrder(order);
    scheduleFlush();
    return { ok: false, reason: "queued" };
  }

  /* 补传队列里的订单：页面加载 / 定时 / 切回页面时都会跑 */
  let flushing = false;
  async function flushQueue() {
    if (flushing) return;
    flushing = true;
    try {
      let q = [];
      try { q = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch (e) { q = []; }
      let lq0 = [];
      try { lq0 = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]"); } catch (e) { lq0 = []; }
      if (!q.length && !lq0.length) return;      /* 两个队列都空才退出（否则留资会被跳过）*/
      await probe();   /* 只是刷新探活状态，真正发送在下面（失败会留在队列里）*/
      /* 先补传留资（昵称/注册邮箱） */
      let lq = [];
      try { lq = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]"); } catch (e) { lq = []; }
      for (const l of lq) {
        try {
          if (document.hidden) { if (beaconLead(l)) dequeueLead(l); continue; }
          await sendLead(l); dequeueLead(l);
        } catch (e) { break; }
      }
      for (const o of q) {
        try { await sendOrder(o); dequeue(o); }
        catch (e) { break; }              /* 服务器还没起来，留着下次再试 */
      }
    } finally { flushing = false; }
  }

  /* 有待补传订单时，每 20 秒重试一次（页面开着就一直守着）*/
  let flushTimer = null;
  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setInterval(() => {
      let n = 0, m = 0;
      try { n = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]").length; } catch (e) { n = 0; }
      try { m = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]").length; } catch (e) { m = 0; }
      if (n || m) flushQueue();
    }, 20000);
  }

  /* --------------------------------------------------------------- 查询 */
  /* ---- 跨浏览器会话（微信内置浏览器 → 外部浏览器）------------------
     微信里填的表单、购物车、甚至"还没发出去"的订单都存在 localStorage 里，
     而微信内置浏览器和系统浏览器是两个独立环境 → 一跳转就全没了 ❗❗
     （"下单成功但后台没有"就是这么来的 ✅）。
     办法：把状态按 sid 存一份到服务端 ✅，sid 写进地址栏 ✅，
     这样在微信里点"在浏览器中打开"、地址栏带着 sid → 新浏览器能接上 ✅。 */
  const SID_KEY = "pl_sid";
  function sessionId() {
    try {
      const fromUrl = new URLSearchParams(location.search).get("pl_sid");
      if (fromUrl) { try { localStorage.setItem(SID_KEY, fromUrl); } catch (e) {} return fromUrl; }
      let sid = localStorage.getItem(SID_KEY);
      if (!sid) {
        sid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, "")
              : (Math.random().toString(36).slice(2) + Date.now().toString(36));
        try { localStorage.setItem(SID_KEY, sid); } catch (e) {}
      }
      return sid;
    } catch (e) { return ""; }
  }
  /* 把 sid 写进地址栏 → 换浏览器时地址栏里的 sid 也跟着走 ✅ */
  function putSidInUrl() {
    try {
      const sid = sessionId();
      if (!sid) return;
      const u = new URL(location.href);
      if (u.searchParams.get("pl_sid") === sid) return;
      u.searchParams.set("pl_sid", sid);
      history.replaceState(null, "", u.toString());
    } catch (e) { /* ignore */ }
  }
  let sidTimer = null;
  function saveSession(data) {
    if (sidTimer) clearTimeout(sidTimer);
    sidTimer = setTimeout(async () => {
      const sid = sessionId();
      if (!sid) return;
      try {
        await fetch(apiUrl("/api/session"), {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sid, data: data || {} })
        });
      } catch (e) { /* 存不上不影响下单，本地还在 ✅ */ }
    }, 900);
  }
  async function loadSession() {
    const sid = sessionId();
    if (!sid) return null;
    try {
      const r = await fetch(apiUrl("/api/session?sid=" + encodeURIComponent(sid)), { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      return (j && j.ok) ? (j.session || null) : null;
    } catch (e) { return null; }
  }
  function pendingOrders() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch (e) { return []; }
  }
  function pendingLeads() {
    try { return JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]"); } catch (e) { return []; }
  }
  /* 从别的浏览器/设备恢复回来的待发队列 → 重新入队并立刻补传 ✅ */
  function restorePending(list) {
    if (!Array.isArray(list) || !list.length) return 0;
    let n = 0;
    try {
      const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      list.forEach(o => {
        if (o && o.number && !q.some(x => x.number === o.number)) { q.push(o); n++; }
      });
      localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-50)));
    } catch (e) { /* ignore */ }
    if (n) { flushQueue(); scheduleFlush(); }
    return n;
  }
  function restorePendingLeads(list) {
    if (!Array.isArray(list) || !list.length) return 0;
    let n = 0;
    try {
      const q = JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]");
      list.forEach(l => {
        if (l && l.email && !q.some(x => x.email === l.email && x.source === l.source)) { q.push(l); n++; }
      });
      localStorage.setItem(LEAD_QUEUE_KEY, JSON.stringify(q.slice(-100)));
    } catch (e) { /* ignore */ }
    if (n) { flushQueue(); scheduleFlush(); }
    return n;
  }

  async function lookupOrder(orderNo, email) {
    /* ⚠️ 这里**不要**用 probe() 拦 ✅ ✅ —— 探活抖一下就会把"查单"判成"查不到" ✅ ❗❗
       （2026-11-19 感谢页跨浏览器取单失败 ✅ ✅ 就是这么来的 ✅ ✅）
       直接查，查不到再如实说没有 ✅ ✅ */
    if (!orderNo) return { ok: false, reason: "no_order_no" };
    try {
      const r = await fetch(apiUrl("/api/orders/" + encodeURIComponent(orderNo) +
        "?email=" + encodeURIComponent(email || "")), { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      return j && j.ok ? j : { ok: false, reason: (j && j.error) || "not_found" };
    } catch (e) {
      return { ok: false, reason: "network" };
    }
  }

  /* --------------------------------------------------------------- 管理 */
  const admin = {
    async list(token, status) {
      const u = "/api/admin/orders?token=" + encodeURIComponent(token) + (status ? "&status=" + encodeURIComponent(status) : "");
      const r = await fetch(u, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      return j;
    },
    async stats(token) {
      const r = await fetch("/api/admin/stats?token=" + encodeURIComponent(token), { cache: "no-store" });
      return await r.json().catch(() => ({}));
    },
    async update(token, orderNo, patch) {
      const r = await fetch("/api/admin/orders/" + encodeURIComponent(orderNo), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ token: token }, patch))
      });
      return await r.json().catch(() => ({}));
    },
    exportUrl(token, ext) {
      return "/api/admin/export." + (ext || "xlsx") + "?token=" + encodeURIComponent(token);
    }
  };

  /* 手动重发队列里的订单（用户在感谢页点"重新同步"时用）*/
  async function resendQueued() {
    await flushQueue();
    let n = 0;
    try { n = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]").length; } catch (e) { n = 0; }
    return { ok: n === 0, remaining: n };
  }
  async function resendOrder(order) {
    /* 订单重发时，连带把会员昵称/注册邮箱也补报一次 */
    const u = (window.PL && PL.store && PL.store.user && PL.store.user()) || null;
    if (u && u.email) {
      await reportLead(u.email, u.name, "account", u.nickname || "", u.pet || {});
    }
    return submitOrder(order);
  }
  async function resendLead(email, name, nickname, source, pet) {
    return reportLead(email, name, source || "account", nickname || "", pet);
  }
  function leadQueueCount() {
    try { return JSON.parse(localStorage.getItem(LEAD_QUEUE_KEY) || "[]").length; } catch (e) { return 0; }
  }
  function queuedCount() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]").length; } catch (e) { return 0; }
  }
  P.api = { probe, submitOrder, lookupOrder, prepare, admin, deviceType, flushQueue, reportLead, resendQueued, resendOrder, resendLead, queuedCount, leadQueueCount, shareCode, sessionId, putSidInUrl, saveSession, loadSession, pendingOrders, pendingLeads, restorePending, restorePendingLeads, beaconLead, flushLeadsOnExit };

  /* 补传触发时机：页面打开 / 回到该标签页 / 定时守着 */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { flushQueue(); scheduleFlush(); });
  } else {
    flushQueue(); scheduleFlush();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushLeadsOnExit();      /* 切走/锁屏 → beacon 补发 ✅ ✅ */
    else flushQueue();
  });
  window.addEventListener("pagehide", () => flushLeadsOnExit());   /* 关闭页面 ✅ ✅ */
  window.addEventListener("online", () => flushQueue());
})();
