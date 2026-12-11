/* PawLoom — cart, currency, discounts, orders. Plain JS, localStorage backed. */
(function () {
  const KEY = "pl_state_v1";
  const DEFAULTS = { cart: [], currency: "USD", discount: null, user: null, recent: [], orders: [], popupSeen: false };

  let lastSubmit = null;      /* 最近一次下单的提交 promise ✅ */

  function read() {
    try {
      return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || "{}"));
    } catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function write(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    document.dispatchEvent(new CustomEvent("pl:change"));
    /* 同步一份到服务端 → 换浏览器/换设备也能接上 ✅（微信里 → 外部浏览器）*/
    syncSession();
  }

  /* 把购物车、会员、已下过的单、以及"还没发出去"的队列同步到服务端 ✅
     —— 微信内置浏览器跳到系统浏览器时，这些不会跟着 localStorage 一起消失 ✅ */
  function syncSession() {
    if (!window.PL || !PL.api || !PL.api.saveSession) return;
    try {
      PL.api.saveSession({
        cart: state.cart || [],
        user: state.user || null,
        /* 测试/沙箱订单不同步 ✅ ✅（否则回归测试单会串进会员浏览器 ✅ ✅）*/
        orders: (state.orders || []).filter(o => o && !/example\.com$/i.test(String(o.email || ""))).slice(0, 20),
        recent: state.recent || [],
        currency: state.currency || "USD",
        discount: state.discount || null,
        pending: PL.api.pendingOrders ? PL.api.pendingOrders() : [],
        pendingLeads: PL.api.pendingLeads ? PL.api.pendingLeads() : [],
        saved_at: new Date().toISOString()
      });
    } catch (e) { /* ignore */ }
  }

  /* 从服务端把状态接回来（另一个浏览器/设备打开同一条链接时）✅ */
  async function restoreSession() {
    if (!window.PL || !PL.api || !PL.api.loadSession) return;
    let s = null;
    try { s = await PL.api.loadSession(); } catch (e) { s = null; }
    if (!s) return;
    if (Array.isArray(s.cart) && s.cart.length && !state.cart.length) state.cart = s.cart;
    if (s.user && !state.user) state.user = s.user;
    if (Array.isArray(s.orders) && s.orders.length) {
      const seen = new Set((state.orders || []).map(o => o.number));
      s.orders.forEach(o => { if (o && o.number && !seen.has(o.number)) state.orders.push(o); });
      state.orders = state.orders.slice(0, 20);
    }
    if (Array.isArray(s.recent) && s.recent.length && !(state.recent || []).length) state.recent = s.recent;
    if (s.discount && !state.discount) state.discount = s.discount;
    if (s.currency && PL.brand && PL.brand.rates && PL.brand.rates[s.currency]) state.currency = s.currency;
    write(state);
    /* 别的地方存着的"还没发出去"的订单 → 重新入队并立刻补传 ✅ */
    try {
      if (PL.api.restorePending && Array.isArray(s.pending)) PL.api.restorePending(s.pending);
      if (PL.api.restorePendingLeads && Array.isArray(s.pendingLeads)) PL.api.restorePendingLeads(s.pendingLeads);
    } catch (e) { /* ignore */ }
  }

  let state = read();

  const store = {
    get state() { return state; },
    get currency() { return state.currency; },

    setCurrency(c) {
      if (!PL.brand.rates[c]) return;
      state.currency = c;
      write(state);
    },

    fmt(usd) {
      const rate = PL.brand.rates[state.currency] || 1;
      const value = usd * rate;
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: state.currency,
        minimumFractionDigits: value % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2
      }).format(value);
    },

    /* ---------------------------------------------------------------- cart */
    cart() { return state.cart; },

    add(item, qty = 1) {
      const key = item.key || [item.id, item.size || "", item.color || "", item.custom ? JSON.stringify(item.custom).length : ""].join("|");
      const existing = state.cart.find(l => l.key === key);
      if (existing) {
        existing.qty = Math.min(99, existing.qty + qty);
      } else {
        state.cart.push(Object.assign({}, item, { key, qty }));
      }
      write(state);
      return key;
    },

    setQty(key, qty) {
      const line = state.cart.find(l => l.key === key);
      if (!line) return;
      line.qty = Math.max(0, Math.min(99, qty));
      if (line.qty === 0) state.cart = state.cart.filter(l => l.key !== key);
      write(state);
    },

    remove(key) {
      state.cart = state.cart.filter(l => l.key !== key);
      write(state);
    },

    clear() {
      state.cart = [];
      state.discount = null;
      write(state);
    },

    count() { return state.cart.reduce((n, l) => n + l.qty, 0); },
    subtotal() { return state.cart.reduce((n, l) => n + l.price * l.qty, 0); },

    /* ----------------------------------------------------------- discounts */
    discount() {
      if (!state.discount) return { code: null, amount: 0, freeShipping: false, label: "" };
      const def = PL.discounts[state.discount];
      if (!def) return { code: null, amount: 0, freeShipping: false, label: "" };
      const sub = this.subtotal();
      let amount = 0;
      if (def.type === "percent") {
        if (!def.min || sub >= def.min) amount = Math.round(sub * def.value) / 100;
      }
      return {
        code: state.discount,
        amount: def.min && sub < def.min ? 0 : amount,
        freeShipping: def.type === "shipping",
        label: def.label,
        min: def.min || 0
      };
    },

    applyCode(raw) {
      const code = String(raw || "").trim().toUpperCase();
      if (!code) return { ok: false, message: "Enter a discount code." };
      const def = PL.discounts[code];
      if (!def) return { ok: false, message: "That code is not valid." };
      if (def.min && this.subtotal() < def.min) {
        return { ok: false, message: `Code applies to orders over ${this.fmt(def.min)}.` };
      }
      state.discount = code;
      write(state);
      return { ok: true, code: code, message: def.label + " applied." };   /* 带上码 ✅ ✅（弹窗要用 ✅ ✅）*/
    },

    removeCode() {
      state.discount = null;
      write(state);
    },

    /* ------------------------------------------------------------ shipping */
    shippingFor(methodId) {
      if (!state.cart.length) return 0;
      const method = PL.shippingMethods.find(m => m.id === methodId) || PL.shippingMethods[0];
      const afterDiscount = this.subtotal() - this.discount().amount;
      if (method.id === "standard") {
        if (this.discount().freeShipping) return 0;
        return afterDiscount >= PL.brand.freeShipping ? 0 : method.price;
      }
      return method.price;
    },

    totals(methodId = "standard") {
      const sub = this.subtotal();
      const disc = this.discount();
      const shipping = this.shippingFor(methodId);
      const tax = Math.round((sub - disc.amount) * PL.brand.taxRate * 100) / 100;
      return {
        subtotal: sub,
        discount: disc.amount,
        shipping,
        tax,
        total: Math.max(0, sub - disc.amount + shipping + tax)
      };
    },

    freeShipRemaining() {
      return Math.max(0, PL.brand.freeShipping - (this.subtotal() - this.discount().amount));
    },

    /* -------------------------------------------------------------- orders */
    placeOrder(payload) {
      const method = payload.shippingMethod || "standard";
      const totals = this.totals(method);
      const code = state.discount;                 /* 折扣码在下面会被清空，先留一份 */
      const now = new Date();
      const ymd = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
      const num = "PL-" + ymd + "-" + String(Math.floor(1000 + Math.random() * 9000));
      const order = Object.assign({
        number: num,
        createdAt: now.toISOString(),
        currency: state.currency,
        items: this.cart().map(l => Object.assign({}, l)),
        totals,
        status: "confirmed",
        shippingMethod: method,
        eta: method === "express" ? "2–3 business days" : method === "studio" ? "Ready in 2 hours" : "5–8 business days",
        discount_code: code || "",
        tax_rate: PL.brand ? PL.brand.taxRate : null,
        account_email: state.user ? state.user.email : "",
        account_nickname: state.user ? (state.user.nickname || state.user.name || "") : "",
        pet_name: state.user && state.user.pet ? (state.user.pet.name || "") : "",
        pet_age: state.user && state.user.pet ? (state.user.pet.age || "") : "",
        pet_gender: state.user && state.user.pet ? (state.user.pet.gender || "") : ""
      }, payload);
      state.orders.unshift(order);
      state.cart = [];
      state.discount = null;
      write(state);
      /* 上报后台订单数据集合：失败不阻塞下单；
         把提交 promise 存下来，让结账页在跳转前能 await 它（否则跳转会把请求掐掉）。*/
      if (window.PL && PL.api && PL.api.submitOrder) {
        try { lastSubmit = PL.api.submitOrder(order); } catch (e) { lastSubmit = null; }
      }
      return order;
    },

    /* 把服务器上的订单存进本地 ✅ ✅
       —— 换浏览器 / 清缓存后打开"感谢页"也能看到 ✅ ✅（跨浏览器 ✅ ✅）*/
    rememberOrder(o) {
      if (!o || !o.number) return null;
      const exist = state.orders.find(x => x.number === o.number);
      if (exist) return exist;
      /* ⚠️ 这里要把**渲染要用到的字段都带上** ✅ ✅
         （之前漏了 address ✅ ❗❗ → 感谢页重绘时 order.address.line1 直接炸 ✅ ❗❗）*/
      const rec = {
        number: o.number, createdAt: o.createdAt || o.created_at || new Date().toISOString(),
        email: o.email || o.customer_email || "", name: o.name || o.customer_name || "",
        items: o.items || [],
        totals: o.totals || { subtotal: 0, discount: 0, shipping: 0, tax: 0, total: o.total_amount || 0 },
        address: o.address || { line1: "", line2: "", city: "", state: "", zip: "", country: "" },
        eta: o.eta || "", shippingMethod: o.shippingMethod || o.shipping_method || "standard",
        currency: o.currency || "USD", discount_code: o.discount_code || "",
        status: o.status || o.order_status || "", fromServer: true
      };
      state.orders.unshift(rec);
      state.orders = state.orders.slice(0, 20);
      write(state);
      return rec;
    },

    /* 最近一次下单的提交 promise（结账页跳转前 await 它） */
    submitPromise() { return lastSubmit || Promise.resolve(null); },

    lastOrder() { return state.orders[0] || null; },
    orderByNumber(n) { return state.orders.find(o => o.number.toLowerCase() === String(n).toLowerCase()) || null; },

    /* ---------------------------------------------------------------- misc */
    user() { return state.user; },
    /* 真会员登录 ✅ ✅：调服务端 ✅ ✅（口令校验在服务端 ✅ ✅）
       —— 保留旧签名以兼容其它调用点 ✅ ✅ */
    async loginReal(email, password, nickname, pet, isRegister) {
      const sc = (window.PL && PL.api && PL.api.shareCode) ? "?sharecode=" + PL.api.shareCode() : "";
      const url = (isRegister ? "/api/auth/register" : "/api/auth/login") + sc;
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email, password: password, nickname: nickname || "",
          pet_name: (pet && pet.name) || "", pet_age: (pet && pet.age) || "", pet_gender: (pet && pet.gender) || "",
          user_agent: (navigator.userAgent || "").slice(0, 300)
        })
      });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) {
        const msg = { email_taken: "That email already has an account — please log in ✅",
                      wrong_password: "That password does not match ✅",
                      no_such_account: "No account with that email yet ✅",
                      password_too_short: "Use at least 6 characters ✅" }[j.error] || "Could not sign you in ✅";
        throw new Error(msg);
      }
      state.memberToken = j.token || "";
      state.user = { email: j.email || email, name: j.nickname || nickname || email,
                     nickname: j.nickname || nickname || "",
                     pet: { name: (pet && pet.name) || "", age: (pet && pet.age) || "", gender: (pet && pet.gender) || "" },
                     memberSince: "" };
      write(state);
      return state.user;
    },
    memberToken() { return state.memberToken || ""; },
    async memberInfo() {
      const tok = state.memberToken || "";
      if (!tok) return null;
      const sc = (window.PL && PL.api && PL.api.shareCode) ? "?sharecode=" + PL.api.shareCode() + "&" : "?";
      try {
        const r = await fetch("/api/auth/me" + sc + "token=" + encodeURIComponent(tok));
        const j = await r.json().catch(() => ({}));
        return j && j.ok ? j : null;
      } catch (e) { return null; }
    },

    login(email, nickname, pet) {
      const raw = String(email).split("@")[0].replace(/[._-]+/g, " ").trim();
      const derived = raw.split(" ").map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(" ");
      /* 登录（而非注册）时保留之前保存过的昵称，别把昵称冲掉 */
      const prev = (state.user && String(state.user.email).toLowerCase() === String(email).toLowerCase()) ? state.user : null;
      const nick = String(nickname || "").trim() || (prev ? (prev.nickname || "") : "");  
      state.user = { email, name: nick || derived, nickname: nick,
                     pet: { name: (pet && pet.name) || "", age: (pet && pet.age) || "", gender: (pet && pet.gender) || "" } };
      write(state);
      /* 注册邮箱 + 昵称上报后台（和付款邮箱一起被收集）*/
      try { if (window.PL && PL.api && PL.api.reportLead) PL.api.reportLead(email, state.user.name, "account", state.user.nickname, state.user.pet); }
      catch (e) { /* 不影响注册 */ }
      return state.user;
    },
    logout() { state.user = null; state.memberToken = ""; state.serverOrders = []; write(state); },

    recent() { return state.recent; },
    pushRecent(id) {
      state.recent = [id].concat(state.recent.filter(x => x !== id)).slice(0, 4);
      write(state);
    }
  };

  PL.store = store;
  document.addEventListener("pl:change", () => {
    if (window.PL.ui && PL.ui.syncChrome) PL.ui.syncChrome();
  });

  /* 启动：把 sid 写进地址栏（换浏览器时靠它接上）✅ + 从服务端接回状态 ✅ */
  try {
    if (window.PL && PL.api && PL.api.putSidInUrl) PL.api.putSidInUrl();
  } catch (e) { /* ignore */ }
  try { restoreSession(); } catch (e) { /* ignore */ }
})();
