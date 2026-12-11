/* ==========================================================================
   PawLoom — PayPal (sandbox) Smart Buttons
   Client-side only: order create + capture happen through the SDK.
   Swap to server-side create/capture for production (see README).

   Rendering rules (these fix "container element removed from DOM"):
   - every mount gets a brand-new child node, the old one is only detached
     after buttons.close()
   - a mount sequence number lets stale renders bail out silently
   ========================================================================== */
(function () {
  const CFG = (window.PL && PL.brand && PL.brand.paypal) || {};
  let OVERRIDE = "";
  try { OVERRIDE = localStorage.getItem("pl_pp_client") || ""; } catch (e) {}
  const CLIENT_ID = OVERRIDE || CFG.clientId || "sb";   // "sb" = PayPal's shared demo id
  const CURRENCY = CFG.currency || "USD";
  const IS_SANDBOX = CLIENT_ID === "sb" || CFG.mode !== "live";

  let serverMode = false;              /* 是否走服务端 create/capture（更稳）*/
  let sdkPromise = null;
  let mountSeq = 0;
  let activeButtons = null;
  let lastOpts = null;
  let lastHost = null;
  const state = {
    mounted: false, buttons: null, lastError: null,
    lastOrderId: "", lastOrderAt: 0, inFlight: false, lastCancelAt: 0, lastApproveAt: 0,
    gateOk: true          /* 结账页两个确认勾选都勾上才允许付款 */
  };

  /* 由结账页调用：勾选未完成时禁止发起 PayPal 支付 */
  function setGate(ok) {
    state.gateOk = ok !== false;
    return state.gateOk;
  }

  /* 诊断信息：出问题时一眼看到卡在哪一步 */
  function paintDiag() {
    const el = document.getElementById("pp-diag");
    if (!el) return;
    if (!/[?&]diag=1/.test(location.search)) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    const rows = [
      ["client", (CLIENT_ID || "").slice(0, 18) + (CLIENT_ID.length > 18 ? "…" : "")],
      ["mode", IS_SANDBOX ? "sandbox" : "live"],
      ["order", state.lastOrderId ? state.lastOrderId.slice(0, 22) + "…" : "—"],
      ["create", state.lastOrderAt ? ((Date.now() - state.lastOrderAt) / 1000).toFixed(1) + "s ago" : "—"],
      ["approve", state.lastApproveAt ? new Date(state.lastApproveAt).toLocaleTimeString() : "—"],
      ["cancel", state.lastCancelAt ? new Date(state.lastCancelAt).toLocaleTimeString() : "—"],
      ["error", state.lastError ? String(state.lastError).slice(0, 60) : "—"]
    ];
    el.innerHTML = rows.map(r => `<span><b>${r[0]}</b>${esc(r[1])}</span>`).join("");
    el.hidden = false;
  }
  function esc(t) {
    return String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  function loadSDK() {
    if (window.paypal && window.paypal.Buttons) return Promise.resolve(window.paypal);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(CLIENT_ID) +
              "&currency=" + encodeURIComponent(CURRENCY) +
              "&intent=capture&components=buttons&disable-funding=credit,paylater";
      s.async = true;
      s.onload = () => window.paypal ? resolve(window.paypal) : reject(new Error("SDK loaded without paypal object"));
      s.onerror = () => reject(new Error("PayPal SDK failed to load"));
      document.head.appendChild(s);
    });
    return sdkPromise;
  }

  function money2(n) { return (Math.round(n * 100) / 100).toFixed(2); }

  /* 探测服务器是否支持服务端 PayPal（配了密钥才支持）*/
  async function detectServerMode() {
    try {
      const r = await fetch("/api/ping", { cache: "no-store" });
      const j = await r.json();
      serverMode = !!(j && j.paypal_server);
    } catch (e) { serverMode = false; }
    return serverMode;
  }

  function paintNote() {
    const note = document.getElementById("pp-note");
    if (!note) return;
    /* 客户侧只保留必要提示；调试信息（client id / 流程状态）放到 ?diag=1 才显示 */
    const diag = /[?&]diag=1/.test(location.search);
    note.innerHTML = IS_SANDBOX
      ? (diag
          ? 'Sandbox test — no money moves. Client ID: <code>' + CLIENT_ID.slice(0, 10) + "…</code>"
          : "Test mode — no real money moves. Sign in with a PayPal sandbox account.")
      : "Secure payment by PayPal.";
  }

  function showFailure(host, msg) {
    /* 说人话 ✅ ✅：墙内客户加载不到 paypal.com ✅ ❗ 是常态 ✅，
       把技术报错换成"为什么 + 怎么办" ✅ —— 并直接给出备用收款入口 ✅ ✅。 */
    const fallback = (window.PL && PL.checkoutFallback && PL.checkoutFallback.enabled) ? PL.checkoutFallback : null;
    host.innerHTML =
      '<p class="pp-fail">PayPal could not start on this network.</p>' +
      '<p class="fine">' + (fallback
        ? String(fallback.body).replace(/[<>&]/g, "")
        : "PayPal needs a connection to paypal.com, which some networks block.") + '</p>' +
      '<button type="button" class="btn btn--ghost btn--sm pp-retry">Try PayPal again</button>' +
      (fallback ? '<button type="button" class="btn btn--ink btn--sm pp-fallback-mail">Email us a payment link</button>' : "");
    const retry = host.querySelector(".pp-retry");
    if (retry) retry.addEventListener("click", () => {
      if (lastHost && lastOpts) mount(lastHost, lastOpts);
    });
    const mail = host.querySelector(".pp-fallback-mail");
    if (mail) mail.addEventListener("click", () => {
      try {
        if (window.PL && PL.ui && PL.ui.requestPaymentLink) PL.ui.requestPaymentLink();
      } catch (e) { /* ignore */ }
    });
  }

  /* mount(container, opts) -------------------------------------------------
     opts: { total, currency, validate() -> bool, onPaid(details, captureId), onError(msg) }
  */
  async function mount(sel, opts) {
    const host = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (!host) return false;
    lastHost = host; lastOpts = opts;
    paintNote();

    const seq = ++mountSeq;
    detectServerMode().then(() => { paintDiag(); });

    // one stable wrapper inside the host; the render node is always fresh
    let slot = host.querySelector(".pp-slot");
    if (!slot) {
      host.innerHTML = '<div class="pp-slot"><div class="pp-loading">Loading PayPal…</div></div>';
      slot = host.querySelector(".pp-slot");
    }

    if (state.inFlight) {
      /* 正在支付流程中：绝不能关闭按钮，否则 PayPal 会把这次支付判成"取消" */
      paintDiag();
      return false;
    }
    if (activeButtons && activeButtons.close) {
      try { activeButtons.close(); } catch (e) {}
      activeButtons = null;
    }
    const renderNode = document.createElement("div");
    slot.replaceChildren(renderNode);

    try {
      const paypal = await loadSDK();
      if (seq !== mountSeq) return false;           // superseded while loading

      const buttons = paypal.Buttons({
        style: { layout: "vertical", shape: "rect", label: "paypal", height: 48 },
        onClick: (data, actions) => {
          if (!state.gateOk) {
            PL.ui && PL.ui.toast("Please tick both confirmations before paying: billing address and the terms.");
            return actions.reject();
          }
          state.inFlight = true;
          paintDiag();
          if (opts.validate && !opts.validate()) {
            PL.ui && PL.ui.toast("Please complete your contact and delivery details first.");
            return actions.reject();
          }
          PL.ui && PL.ui.toast("Opening PayPal sandbox…");
          return actions.resolve();
        },
        createOrder: async (data, actions) => {
          const t0 = Date.now();
          if (serverMode) {
            /* 服务端建单：不受弹窗与网络抖动影响，稳得多 */
            try {
              const r = await fetch("/api/paypal/create", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ total: opts.total, currency: opts.currency || CURRENCY,
                                       description: "PawLoom order" })
              });
              const j = await r.json();
              if (!j || !j.ok || !j.order_id) throw new Error(j && j.error || "create failed");
              state.lastOrderId = j.order_id; state.lastOrderAt = Date.now(); paintDiag();
              return j.order_id;
            } catch (e) {
              state.lastError = e; paintDiag();
              PL.ui && PL.ui.toast("PayPal could not start the order: " + (e.message || e));
              throw e;
            }
          }
          const make = actions.order.create({
            intent: "CAPTURE",
            purchase_units: [{
              reference_id: "pawloom-" + Date.now(),
              description: "PawLoom order",
              amount: { currency_code: opts.currency || CURRENCY, value: money2(opts.total) }
            }],
            application_context: {
              brand_name: "PawLoom",
              shipping_preference: "NO_SHIPPING",
              user_action: "PAY_NOW"
            }
          });
          /* 网络慢时不要急着判死：最多等 90 秒，并提示正在等待 */
          const slow = setTimeout(() => {
            PL.ui && PL.ui.toast("PayPal is still responding — the network is slow, please wait…");
          }, 9000);
          const guard = setTimeout(() => {
            clearTimeout(slow);
            reject(new Error("PayPal did not respond in time. Your network may be blocking paypal.com"));
          }, 90000);
          function reject(e) { state.lastError = e; paintDiag(); }
          return Promise.race([
            make.then(id => { clearTimeout(slow); clearTimeout(guard);
                              state.lastOrderId = id || ""; state.lastOrderAt = Date.now(); paintDiag(); return id; }),
            new Promise((_, rej) => setTimeout(() => { clearTimeout(slow); rej(new Error("PayPal did not respond in time. Your network may be blocking paypal.com")); }, 90000))
          ]);
        },
        onApprove: async (data, actions) => {
          state.inFlight = false;
          state.lastApproveAt = Date.now();
          if (data && data.orderID) { state.lastOrderId = data.orderID; }
          paintDiag();
          try {
            let details = null, capId = null;
            if (serverMode) {
              const r = await fetch("/api/paypal/capture", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ order_id: (data && data.orderID) || state.lastOrderId })
              });
              const j = await r.json();
              if (!j || !j.ok) throw new Error((j && j.error) || "capture failed");
              details = j.details; capId = j.capture_id;
            } else {
              details = await actions.order.capture();
              const cap = details.purchase_units &&
                          details.purchase_units[0].payments &&
                          details.purchase_units[0].payments.captures &&
                          details.purchase_units[0].payments.captures[0];
              capId = cap ? cap.id : data.orderID;
            }
            opts.onPaid && opts.onPaid(details, capId);
          } catch (err) {
            state.lastError = err;
            opts.onError && opts.onError((err && err.message) || "Capture failed");
          }
        },
        onCancel: async (data, actions) => {
          state.inFlight = false;
          state.lastCancelAt = Date.now();
          paintDiag();
          /* 关键：先核实这笔订单到底付没付 —— 有些"取消"其实是弹窗被中断但款已扣 */
          let verified = null;
          try {
            if (actions && actions.order && typeof actions.order.get === "function") {
              const od = await actions.order.get();
              verified = od && od.status ? od.status : "";
              if (verified === "APPROVED" && typeof actions.order.capture === "function") {
                const details = await actions.order.capture();
                const cap = details.purchase_units &&
                            details.purchase_units[0].payments &&
                            details.purchase_units[0].payments.captures &&
                            details.purchase_units[0].payments.captures[0];
                opts.onPaid && opts.onPaid(details, cap ? cap.id : data.orderID);
                return;
              }
            }
          } catch (e) { state.lastError = e; }
          PL.ui && PL.ui.toast(verified === "APPROVED"
            ? "PayPal approved your payment but the capture failed — please try once more."
            : "Payment was cancelled — nothing was charged. Your basket is saved, you can try again whenever you like.");
        },
        onError: err => {
          const msg = (err && err.message) || "PayPal error";
          state.lastError = err;
          console.error("[paypal]", err);
          paintDiag();
          if (/removed from DOM/i.test(msg)) return;   // stale container, ignore
          PL.ui && PL.ui.toast("PayPal: " + msg);
          opts.onError && opts.onError(msg);
        }
      });

      activeButtons = buttons;
      await buttons.render(renderNode);

      if (seq !== mountSeq) {                       // a newer mount replaced us
        try { buttons.close(); } catch (e) {}
        return false;
      }
      if (IS_SANDBOX && /[?&]diag=1/.test(location.search) && !host.querySelector(".pp-hint")) {
        const hint = document.createElement("p");
        hint.className = "fine pp-hint";
        hint.innerHTML = "Window spinning? Your network may be blocking paypal.com — pay by card below, or retry with a VPN.";
        host.appendChild(hint);
      }
      state.mounted = true;
      state.buttons = buttons;
      return true;
    } catch (err) {
      const msg = String((err && err.message) || err);
      console.error("[paypal] mount failed", err);
      if (seq !== mountSeq && /removed from DOM/i.test(msg)) return false;
      showFailure(slot, msg);
      return false;
    }
  }

  window.PL = window.PL || {};
  PL.paypal = { diag: state, detectServerMode, setGate, serverMode: () => serverMode, paintDiag, mount, loadSDK, isSandbox: () => IS_SANDBOX, clientId: CLIENT_ID, hasOverride: !!OVERRIDE, state };
})();
