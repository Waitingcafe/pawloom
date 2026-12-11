/* PawLoom — shared chrome: header, drawer, search, modals, toasts, promos. */
(function () {
  const B = PL.brand;
  const S = PL.store;

  const icons = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 5l14 14M19 5 5 19"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7h18M3 12h18M3 17h18"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m4 12.5 5 5L20 6.5"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5-4.8-4.6 6.6-.9z"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 7h11v9H2zM13 10h4l4 4v2h-8z"/><circle cx="6.5" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 20C4 11 10 4 20 4c0 10-6 16-16 16Z"/><path d="M4 20 14 10"/></svg>',
    paw: '<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="7" cy="8.4" rx="2.2" ry="2.6"/><ellipse cx="12" cy="6.8" rx="2.2" ry="2.6"/><ellipse cx="17" cy="8.4" rx="2.2" ry="2.6"/><ellipse cx="20" cy="13" rx="2" ry="2.3"/><path d="M12 11c3.3 0 6 2.4 6 5s-2.7 4-6 4-6-1.4-6-4 2.7-5 6-5Z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m6 9 6 6 6-6"/></svg>'
  };
  PL.icon = n => icons[n] || "";

  /* 品牌标记：所有产品图右下角统一的爪印 + 品牌名 */
  function brandMark(withWord) {
    return `<span class="media-brand" aria-label="${B.name}">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
        <ellipse cx="7" cy="8.4" rx="2.2" ry="2.6"/><ellipse cx="12" cy="6.8" rx="2.2" ry="2.6"/>
        <ellipse cx="17" cy="8.4" rx="2.2" ry="2.6"/><ellipse cx="20" cy="13" rx="2" ry="2.3"/>
        <path d="M12 11c3.3 0 6 2.4 6 5s-2.7 4-6 4-6-1.4-6-4 2.7-5 6-5Z"/>
      </svg>${withWord === false ? "" : `<em>${B.name.toUpperCase()}</em>`}
    </span>`;
  }

  const money = v => S.fmt(v);
  const stars = (n, cls = "") => {
    let out = '<span class="stars ' + cls + '">';
    for (let i = 1; i <= 5; i++) out += '<span class="' + (i <= Math.round(n) ? "on" : "") + '">' + icons.star + "</span>";
    return out + "</span>";
  };

  /* ------------------------------------------------------------------ header */
  function announceHTML() {
    return `
<div class="announce" id="announce">
  <div class="announce__inner container">
    <div class="announce__rotator" id="announce-rotator">
      <span>Free tracked shipping over ${money(B.freeShipping)}</span>
      <span>30-night scratch test on every scratcher</span>
      <span>Made to order in 10 days · carbon-neutral delivery</span>
      <span>New: the Waffle Summer Throw</span>
    </div>
    <button class="announce__close" aria-label="Dismiss announcement" data-close-announce>${icons.close}</button>
  </div>
</div>`;
  }

  function headerHTML(announce) {
    return `
${announce || ""}<header class="site-head" id="site-head">
  <div class="container head__row">
    <div class="head__left">
      <button class="icon-btn nav-toggle" aria-label="Menu" data-open-nav>${icons.menu}</button>
      <a class="brand" href="index.html" aria-label="${B.name} home">
        <span class="brand__mark">${icons.paw}</span>
        <span class="brand__word">${B.name}</span>
      </a>
    </div>
    <nav class="head__nav" aria-label="Primary">
      <div class="nav-item has-mega">
        <a href="shop.html">Shop ${icons.chevron}</a>
        <div class="mega">
          <div class="mega__cols">
            <div class="mega__col">
              <p class="eyebrow">By category</p>
              <a href="shop.html?c=scratchers">Scratchers</a>
              <a href="shop.html?c=blankets">Blankets</a>
              <a href="custom.html">Made to order</a>
              <a href="shop.html?sort=new">New arrivals</a>
            </div>
            <div class="mega__col">
              <p class="eyebrow">By cat</p>
              <a href="shop.html?c=scratchers">Small spaces</a>
              <a href="shop.html?c=scratchers">Senior cats</a>
              <a href="shop.html?c=blankets">Kittens</a>
              <a href="shop.html?sort=best">Bestsellers</a>
            </div>
            <a class="mega__feature" href="shop.html?c=blankets">
              <img src="assets/img/marshmallow.svg" alt="Marshmallow Throw" loading="lazy">
              <span class="eyebrow">Now shipping</span>
              <strong>The Marshmallow Throw</strong>
              <span class="link-arrow">Shop blankets ${icons.arrow}</span>
            </a>
          </div>
        </div>
      </div>
      <a href="custom.html">Made to order</a>
      <a href="about.html">Our materials</a>
      <a href="faq.html">Help</a>
    </nav>
    <div class="head__acts">
      <button class="icon-btn" aria-label="Search" data-open-search>${icons.search}</button>
      <a class="icon-btn" href="account.html" aria-label="Account">${icons.user}</a>
      <button class="icon-btn cart-btn" aria-label="Cart" data-open-cart>
        ${icons.bag}<span class="cart-count" data-cart-count>0</span>
      </button>
    </div>
  </div>
</header>`;
  }

  /* ------------------------------------------------------------------ footer */
  function footerHTML() {
    return `
<footer class="site-foot">
  <div class="container">
    <div class="foot__top">
      <div class="foot__news">
        <p class="eyebrow">The studio letter</p>
        <h3>New weaves, restocks, and the occasional cat photo.</h3>
        <form class="news-form" data-news-form>
          <label class="sr-only" for="foot-email">Email address</label>
          <input id="foot-email" type="email" name="email" placeholder="you@example.com" required>
          <button class="btn btn--ink" type="submit">Join ${icons.arrow}</button>
        </form>
        <p class="fine" data-news-note>One letter a month. Unsubscribe in a click.</p>
      </div>
      <div class="foot__grid">
        <div class="foot__col">
          <p class="eyebrow">Shop</p>
          <a href="shop.html?c=scratchers">Scratchers</a>
          <a href="shop.html?c=blankets">Blankets</a>
          <a href="custom.html">Made to order</a>
          <a href="shop.html">All products</a>
        </div>
        <div class="foot__col">
          <p class="eyebrow">Help</p>
          <a href="faq.html">FAQ</a>
          <a href="track.html">Track your order</a>
          <a href="policies.html?doc=shipping">Shipping</a>
          <a href="policies.html?doc=returns">Returns &amp; refunds</a>
        </div>
        <div class="foot__col">
          <p class="eyebrow">Studio</p>
          <a href="about.html">Our materials</a>
          <a href="about.html#process">How it is made</a>
          <a href="contact.html">Contact</a>
          <a href="policies.html?doc=trade">Trade program</a>
          <a href="admin.html">Staff · order data &amp; exports</a>
        </div>
        <div class="foot__col">
          <p class="eyebrow">Follow</p>
          <a href="#" data-noop>Instagram</a>
          <a href="#" data-noop>Pinterest</a>
          <a href="mailto:${B.email}">${B.email}</a>
        </div>
      </div>
    </div>

    <div class="foot__meta">
      <div class="foot__brand">
        <a class="brand" href="index.html" aria-label="${B.name} home">
          <span class="brand__mark">${icons.paw}</span>
          <span>© ${new Date().getFullYear()} ${B.name} Studio</span>
        </a>
      </div>
      <div class="foot__policies">
        <a href="policies.html?doc=privacy">Privacy</a>
        <a href="policies.html?doc=terms">Terms</a>
        <a href="policies.html?doc=returns">Refunds</a>
        <a href="policies.html?doc=accessibility">Accessibility</a>
        <span class="foot__build" title="Build stamp — if this looks stale, refresh the page">build ${(document.documentElement.dataset.build || "dev")}</span>
      </div>
      <div class="foot__tools">
        <label class="currency">
          <span class="sr-only">Currency</span>
          <select data-currency>
            ${Object.keys(B.rates).map(c => `<option value="${c}" ${S.currency === c ? "selected" : ""}>${c} ${B.symbols[c]}</option>`).join("")}
          </select>
        </label>
        <div class="paymarks" aria-label="Payment methods">
          <span>VISA</span><span>MC</span><span>AMEX</span><span>Pay</span><span>GPay</span>
        </div>
      </div>
    </div>
  </div>
</footer>`;
  }

  /* ------------------------------------------------------------- cart drawer */
  function lineHTML(l) {
    const meta = [l.color, l.size].filter(Boolean).join(" · ");
    return `
<div class="cart-line" data-key="${l.key}">
  <a class="cart-line__img" href="product.html?id=${l.id}"><img src="${l.image}" alt="${l.title}"></a>
  <div class="cart-line__body">
    <div class="cart-line__head">
      <a href="product.html?id=${l.id}" class="cart-line__title">${l.title}</a>
      <button class="link-quiet" data-remove="${l.key}">Remove</button>
    </div>
    ${meta ? `<p class="cart-line__meta">${meta}</p>` : ""}
    ${l.custom ? `<p class="cart-line__meta">${l.custom.summary || "Custom specification"}</p>` : ""}
    <div class="cart-line__foot">
      <div class="stepper">
        <button data-qty="${l.key}:-1" aria-label="Decrease quantity">${icons.minus}</button>
        <span>${l.qty}</span>
        <button data-qty="${l.key}:1" aria-label="Increase quantity">${icons.plus}</button>
      </div>
      <span class="price">${money(l.price * l.qty)}</span>
    </div>
  </div>
</div>`;
  }

  function drawerHTML() {
    return `
<div class="scrim" data-close-cart></div>
<aside class="drawer" id="cart-drawer" aria-label="Shopping cart" aria-hidden="true">
  <div class="drawer__head">
    <h2>Your basket <span data-cart-count-inline></span></h2>
    <button class="icon-btn" data-close-cart aria-label="Close cart">${icons.close}</button>
  </div>
  <div class="ship-bar" data-ship-bar></div>
  <div class="drawer__body" data-drawer-body></div>
  <div class="drawer__foot" data-drawer-foot></div>
</aside>`;
  }

  /* ------------------------------------------------------------ search panel */
  function searchHTML() {
    return `
<div class="search-panel" id="search-panel" aria-hidden="true">
  <div class="container">
    <div class="search-panel__head">
      <p class="eyebrow">Search the studio</p>
      <button class="icon-btn" data-close-search aria-label="Close search">${icons.close}</button>
    </div>
    <div class="search-panel__field">
      ${icons.search}
      <input type="search" placeholder="Try “sisal”, “throw”, “senior cat”…" data-search-input autocomplete="off">
    </div>
    <div class="search-panel__suggest" data-search-suggest>
      <span>Popular:</span>
      <button data-term="sisal">sisal</button><button data-term="throw">throw</button>
      <button data-term="wall">wall panel</button><button data-term="custom">custom</button>
    </div>
    <div class="search-results" data-search-results></div>
  </div>
</div>`;
  }

  /* ------------------------------------------------------------- mobile nav */
  function navHTML() {
    return `
<div class="scrim" data-close-nav></div>
<aside class="nav-drawer" id="nav-drawer" aria-hidden="true">
  <div class="drawer__head">
    <span class="eyebrow">Menu</span>
    <button class="icon-btn" data-close-nav aria-label="Close menu">${icons.close}</button>
  </div>
  <nav>
    <a href="shop.html">All products</a>
    <a href="shop.html?c=scratchers">Scratchers</a>
    <a href="shop.html?c=blankets">Blankets</a>
    <a href="custom.html">Made to order</a>
    <a href="about.html">Our materials</a>
    <a href="faq.html">Help</a>
    <a href="account.html">Account</a>
  </nav>
  <div class="nav-drawer__foot">
    <p class="fine">${B.email}</p>
    <p class="fine">Free shipping over ${money(B.freeShipping)}</p>
  </div>
</aside>`;
  }

  /* ---------------------------------------------------------------- promo */
  function promoHTML() {
    return `
<div class="modal" id="promo-modal" aria-hidden="true">
  <div class="modal__scrim" data-close-promo></div>
  <div class="promo" role="dialog" aria-modal="true" aria-label="Welcome offer">
    <button class="icon-btn promo__close" data-close-promo aria-label="Close">${icons.close}</button>
    <div class="promo__art"><img src="assets/img/cat-nap.svg" alt="Cat Nap Blanket"></div>
    <div class="promo__body">
      <p class="eyebrow">First order</p>
      <h2>Take 10% off,<br>and a better nap.</h2>
      <p class="muted">Join the studio letter for first access to new weaves and small-batch drops.</p>
      <form class="promo__form" data-promo-form>
        <input type="email" placeholder="you@example.com" required aria-label="Email address">
        <button class="btn btn--ink" type="submit">Get the code</button>
      </form>
      <div class="promo__code" data-promo-code hidden>
        <span class="code">WELCOME10</span>
        <button class="link-arrow" data-copy="WELCOME10">Copy code ${icons.arrow}</button>
      </div>
      <p class="fine" id="promo-expiry"></p>
    </div>
  </div>
</div>`;
  }

  function toastHTML() { return '<div class="toast" id="toast" role="status" aria-live="polite"></div>'; }

  function mount() {
    const head = document.querySelector("[data-site-header]");
    const foot = document.querySelector("[data-site-footer]");
    /* 公告栏：默认在页头最上面；若页面给了 data-site-announce 插槽，就放到那个位置 */
    const slot = document.querySelector("[data-site-announce]");
    const announce = announceHTML();
    if (head) head.innerHTML = headerHTML(slot ? "" : announce);   /* 插槽存在时公告栏只出现在插槽里，不重复 */
    if (slot) slot.innerHTML = announce;
    if (foot) foot.innerHTML = footerHTML();
    document.body.insertAdjacentHTML("beforeend", drawerHTML() + searchHTML() + navHTML() + promoHTML() + toastHTML());
    bind();
    syncChrome();
    startPromo();
    rotateAnnouncements();
    /* 站内链接全部带上 sharecode（否则分享链接/预览面板打开会空白）*/
    patchLinks();
    watchLinks();
  }

  /* ------------------------------------------------------------------ bind */
  function bind() {
    bindSearchDismiss();
    document.addEventListener("click", e => {
      const t = e.target.closest("[data-open-cart],[data-close-cart],[data-open-search],[data-close-search],[data-open-nav],[data-close-nav],[data-close-promo],[data-close-announce],[data-remove],[data-qty],[data-copy],[data-noop],[data-quick]");
      if (!t) return;
      if (t.matches("[data-open-cart]")) { openCart(); }
      if (t.matches("[data-close-cart]")) { closeCart(); }
      if (t.matches("[data-open-search]")) { openSearch(); }
      if (t.matches("[data-close-search]")) { closeSearch(); }
      if (t.matches("[data-open-nav]")) { openNav(); }
      if (t.matches("[data-close-nav]")) { closeNav(); }
      if (t.matches("[data-close-promo]")) { closePromo(); }
      if (t.matches("[data-close-announce]")) { document.getElementById("announce").remove(); }
      if (t.matches("[data-remove]")) { S.remove(t.dataset.remove); renderCart(); toast("Removed from basket"); }
      if (t.matches("[data-qty]")) {
        const [key, d] = t.dataset.qty.split(":");
        const line = S.cart().find(l => l.key === key);
        if (line) { S.setQty(key, line.qty + Number(d)); renderCart(); }
      }
      if (t.matches("[data-copy]")) {
        navigator.clipboard && navigator.clipboard.writeText(t.dataset.copy);
        toast("Code copied — WELCOME10");
      }
      if (t.matches("[data-quick]")) { quickAdd(t.dataset.quick); }
      if (t.matches("[data-noop]")) { e.preventDefault(); toast("Demo link — connect your social handle here."); }
    });

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") { closeCart(); closeSearch(); closeNav(); closePromo(); closeModal(); }
    });

    /* click anywhere outside the basket closes it (whatever overlay is on top) */
    document.addEventListener("click", e => {
      const drawer = document.getElementById("cart-drawer");
      if (!drawer || !drawer.classList.contains("is-open")) return;
      if (Date.now() - (drawer._openedAt || 0) < 350) return;   // the click that opened it
      if (e.target.closest("#cart-drawer")) return;              // inside the drawer
      if (e.target.closest("[data-open-cart], [data-quick], [data-add], #add, #sticky-add, #custom-add")) return;
      closeCart();
    });

    document.addEventListener("change", e => {
      if (e.target.matches("[data-currency]")) {
        S.setCurrency(e.target.value);
        document.querySelectorAll("[data-currency]").forEach(s => s.value = e.target.value);
        toast("Showing prices in " + e.target.value);
        document.dispatchEvent(new CustomEvent("pl:reprice"));
      }
    });

    document.querySelectorAll("[data-news-form]").forEach(f => {
      f.addEventListener("submit", ev => {
        ev.preventDefault();
        const note = document.querySelector("[data-news-note]");
        if (note) note.textContent = "You are on the list. Watch for the next letter.";
        f.reset();
        toast("Subscribed — welcome to the studio letter.");
      });
    });

    const promoForm = document.querySelector("[data-promo-form]");
    if (promoForm) promoForm.addEventListener("submit", ev => {
      ev.preventDefault();
      const code = document.querySelector("[data-promo-code]");
      promoForm.hidden = true;
      code.hidden = false;
      S.state.popupSeen = true;
      try {
        localStorage.setItem("pl_popup", String(Date.now()));
        localStorage.setItem("pl_promo_sub", String(Date.now()));   /* 已拿到优惠码 */
        const end = new Date(); end.setHours(23, 59, 59, 0);        /* 优惠码当天有效 */
        localStorage.setItem("pl_promo_sub_until", String(end.getTime()));
        localStorage.setItem("pl_popup_closes", "0");               /* 码过期后重新开始一轮 */
      } catch (e) {}
    });

    document.addEventListener("click", e => {
      const term = e.target.closest("[data-term]");
      if (term) {
        const input = document.querySelector("[data-search-input]");
        input.value = term.dataset.term;
        runSearch(term.dataset.term);
      }
    });

    const searchInput = document.querySelector("[data-search-input]");
    if (searchInput) {
      searchInput.addEventListener("input", () => runSearch(searchInput.value));
    }

    window.addEventListener("scroll", () => {
      const h = document.getElementById("site-head");
      if (h) h.classList.toggle("is-stuck", window.scrollY > 24);
    }, { passive: true });
  }

  /* -------------------------------------------------------------- chrome sync */
  function syncChrome() {
    document.querySelectorAll("[data-cart-count]").forEach(el => {
      el.textContent = S.count();
      el.classList.toggle("is-empty", S.count() === 0);
      el.classList.add("bump");
      setTimeout(() => el.classList.remove("bump"), 400);
    });
    const inline = document.querySelector("[data-cart-count-inline]");
    if (inline) inline.textContent = S.count() ? `(${S.count()})` : "";
    document.querySelectorAll("[data-subtotal]").forEach(el => el.textContent = money(S.subtotal()));
    if (document.getElementById("cart-drawer")) renderCart();
  }
  /* 站内链接一律带上 sharecode（否则分享链接/预览面板打开会空白）
     ＋ pl_sid（换浏览器时靠它把购物车/会员接回来）✅ */
  function withShare(href) {
    if (!href) return href;
    if (/^(https?:)?\/\//i.test(href) || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return href;
    try {
      const sc = (window.PL && PL.api && PL.api.shareCode) ? PL.api.shareCode() : "";
      const sid = (window.PL && PL.api && PL.api.sessionId) ? PL.api.sessionId() : "";
      if (!sc && !sid) return href;
      const u = new URL(href, location.href);
      if (u.origin !== location.origin) return href;
      if (sc && !u.searchParams.get("sharecode")) u.searchParams.set("sharecode", sc);
      if (sid && !u.searchParams.get("pl_sid")) u.searchParams.set("pl_sid", sid);
      return u.pathname + u.search + u.hash;
    } catch (e) { return href; }
  }

  function patchLinks(root) {
    const scope = root || document;
    scope.querySelectorAll && scope.querySelectorAll("a[href]").forEach(a => {
      const h = a.getAttribute("href");
      if (!h) return;
      const n = withShare(h);
      if (n !== h) a.setAttribute("href", n);
    });
  }

  /* 动态渲染出来的链接也自动补上 */
  function watchLinks() {
    if (!window.MutationObserver) return;
    const mo = new MutationObserver(muts => {
      muts.forEach(m => m.addedNodes && m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches("a[href]")) {
          const h = n.getAttribute("href");
          const w = withShare(h);
          if (w !== h) n.setAttribute("href", w);
        }
        patchLinks(n);
      }));
    });
    const start = () => { try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {} };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }

  /* 备用收款：写一封带订单内容的邮件 ✅ —— 同时把客户邮箱上报后台 ✅ ✅
     （PayPal 在墙内加载不出来 ✅ ❗，这条是真正能收上钱的路 ✅ ✅） */
  function requestPaymentLink() {
    const fb = (window.PL && PL.checkoutFallback) ? PL.checkoutFallback : null;
    const to = (fb && fb.email) || (PL.brand && PL.brand.email) || "hello@pawloom.com";
    const lines = ["Hi PawLoom,", "", "I'd like to order — please send me a payment link.", ""];
    let email = "";
    try {
      const cart = S.cart();
      if (cart.length) {
        lines.push("In my basket:");
        cart.forEach(l => lines.push("· " + l.title + (l.size ? " · " + l.size : "") +
          (l.color ? " · " + l.color : "") + " × " + l.qty + " — " + money(l.price * l.qty)));
        lines.push("");
      }
      const em = document.querySelector('[name="email"]');
      if (em && em.value) { email = em.value.trim(); lines.push("My email: " + email); }
    } catch (e) { /* ignore */ }
    lines.push("", "Order number (if you already have one):", "", "Thanks!");
    try {
      if (email && window.PL && PL.api && PL.api.reportLead) PL.api.reportLead(email, "Fallback", "checkout", "Payment link", {});
    } catch (e) { /* ignore */ }
    location.href = "mailto:" + to + "?subject=" + encodeURIComponent("PawLoom — please send me a payment link") +
      "&body=" + encodeURIComponent(lines.join("\n"));
    toast("Opening your mail app — we will reply with a payment link");
  }

  PL.ui = { promoGate, syncChrome, withShare, patchLinks, watchLinks, renderCart: () => renderCart(), toast, openCart, closeCart, money, stars, productCard, quickAdd, modal, closeModal, runSearch, tileArt, onTile, isPhoto, brandMark, requestPaymentLink };

  /* --------------------------------------------------------------- cart view */
  function renderCart() {
    const body = document.querySelector("[data-drawer-body]");
    const foot = document.querySelector("[data-drawer-foot]");
    const bar = document.querySelector("[data-ship-bar]");
    if (!body) return;
    const items = S.cart();
    if (!items.length) {
      body.innerHTML = `
        <div class="cart-empty">
          <span class="cart-empty__mark">${icons.bag}</span>
          <h3>Your basket is empty.</h3>
          <p class="muted">Start with the mat that saves sofas, or a blanket that gets stolen.</p>
          <a class="btn btn--ink" href="shop.html">Shop all ${icons.arrow}</a>
        </div>`;
      foot.innerHTML = "";
      bar.innerHTML = `<p class="ship-bar__msg">Free tracked shipping over ${money(B.freeShipping)}.</p>`;
      return;
    }

    body.innerHTML = items.map(lineHTML).join("") + upsellHTML(items);
    const remaining = S.freeShipRemaining();
    const pct = Math.min(100, Math.round((1 - remaining / B.freeShipping) * 100));
    bar.innerHTML = remaining > 0
      ? `<p class="ship-bar__msg">${money(remaining)} away from free tracked shipping</p>
         <div class="ship-bar__track"><span style="width:${pct}%"></span></div>`
      : `<p class="ship-bar__msg is-win">${icons.check} Free tracked shipping unlocked</p>
         <div class="ship-bar__track"><span style="width:100%"></span></div>`;

    const d = S.discount();
    foot.innerHTML = `
      <div class="drawer__row"><span>Subtotal</span><strong>${money(S.subtotal())}</strong></div>
      ${d.amount ? `<div class="drawer__row is-disc"><span>${d.code}</span><strong>−${money(d.amount)}</strong></div>` : ""}
      <p class="fine">Taxes and shipping calculated at checkout. Duties included for EU, UK, CA, AU.</p>
      <a class="btn btn--ink btn--full" href="checkout.html">Checkout ${icons.arrow}</a>
      <a class="link-quiet center" href="cart.html">View basket &amp; discount code</a>`;
  }

  function upsellHTML(items) {
    const has = items.some(l => l.id === "cat-nap");
    if (has) return "";
    const p = PL.products.find(x => x.id === "cat-nap");
    return `
      <div class="upsell">
        <p class="eyebrow">Pairs well</p>
        <div class="upsell__row">
          <img src="${p.images[0]}" alt="${p.title}">
          <div>
            <strong>${p.title}</strong>
            <p class="fine">${p.subtitle} · ${money(p.price)}</p>
          </div>
          <button class="btn btn--ghost btn--sm" data-quick="${p.id}">Add</button>
        </div>
      </div>`;
  }

  /* -------------------------------------------------------------- quick add */
  function quickAdd(id) {
    const p = PL.products.find(x => x.id === id);
    if (!p) return;
    if (!p.stock) { toast("This piece is sold out — join the waitlist on the product page."); return; }
    const sizes = p.sizes.map((s, i) => `<option value="${i}">${s.label} — ${s.note}</option>`).join("");
    const colors = p.colors.map((c, i) => `<option value="${i}">${c.name}</option>`).join("");
    modal(`
      <div class="quick">
        <img class="quick__img" src="${p.images[0]}" alt="${p.title}">
        <div class="quick__body">
          <p class="eyebrow">Quick add</p>
          <h3>${p.title}</h3>
          <p class="muted">${p.subtitle}</p>
          <p class="price price--lg">${money(p.price)}</p>
          <label class="field"><span>Size</span><select data-q-size>${sizes}</select></label>
          <label class="field"><span>Colour</span><select data-q-color>${colors}</select></label>
          <button class="btn btn--ink btn--full" data-q-add="${p.id}">Add to basket ${icons.arrow}</button>
        </div>
      </div>`);
    document.querySelector("[data-q-add]").addEventListener("click", ev => {
      const si = Number(document.querySelector("[data-q-size]").value);
      const ci = Number(document.querySelector("[data-q-color]").value);
      const size = p.sizes[si], color = p.colors[ci];
      S.add({
        id: p.id, title: p.title, image: p.images[0],
        price: p.price + (size.delta || 0),
        size: size.label + " · " + size.note, color: color.name
      });
      closeModal(); openCart(); toast("Added to basket");
    });
  }

  /* ------------------------------------------------------------ search logic */
  function runSearch(q) {
    const box = document.querySelector("[data-search-results]");
    if (!box) return;
    q = (q || "").trim().toLowerCase();
    if (!q) { box.innerHTML = ""; return; }
    const hits = PL.products.filter(p =>
      (p.title + " " + p.subtitle + " " + p.material + " " + p.category + " " + p.blurb).toLowerCase().includes(q)
    ).slice(0, 4);
    box.innerHTML = hits.length
      ? `<p class="eyebrow">${hits.length} result${hits.length > 1 ? "s" : ""}</p><div class="grid grid--4">${hits.map(productCard).join("")}</div>`
      : `<p class="muted">No pieces match “${q}”. Try “sisal”, “wool” or <a href="custom.html">make it to order</a>.</p>`;
  }

  /* ink that survives a coloured tile */
  function onTile(hex) {
    if (!hex || hex.charAt(0) !== "#" || hex.length < 7) return "#3A3A3C";
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum > 0.56 ? "#3A3A3C" : "#FFF9FD";
  }

  /* ------------------------------------------------------------ tile line art */
  function tileArt(p, n) {
    const id = p.id || "";
    /* 线稿 = 轮廓；填充 = 产品本色（var(--tile)）。底色由容器负责，两者不混用。 */
    const solid = 'fill="var(--tile)" stroke="rgba(58,50,48,.42)" stroke-linejoin="round" stroke-linecap="round"';
    const common = 'fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"';
    let body;
    if (id === "cloud-loop") {
      body = `<circle cx="100" cy="100" r="46" ${solid} stroke-width="2.2"/>
              <circle cx="100" cy="100" r="30" ${common} stroke-width="1.2" stroke-dasharray="3 4" opacity=".5"/>`;
    } else if (id === "wall-panel") {
      body = `<rect x="66" y="52" width="68" height="96" rx="3" ${solid} stroke-width="2.2"/>
              <path d="M78 62v76M90 62v76M102 62v76M114 62v76M126 62v76" ${common} stroke-width="1" opacity=".45"/>`;
    } else if (p.category === "blankets") {
      body = `<rect x="46" y="74" width="108" height="18" rx="4" ${solid} stroke-width="2.2"/>
              <rect x="52" y="94" width="96" height="18" rx="4" ${solid} stroke-width="2.2"/>
              <rect x="58" y="114" width="84" height="18" rx="4" ${solid} stroke-width="2.2"/>`;
    } else if (id === "travel-fold") {
      body = `<path d="M62 70h40v60H62z" ${solid} stroke-width="2.2"/>
              <path d="M104 70h34v60h-34z" ${solid} stroke-width="2.2" opacity=".72"/>
              <path d="M62 130c0 8 12 12 38 12s42-4 42-12" ${common} stroke-width="2.2" opacity=".6"/>`;
    } else {
      body = `<path d="M44 96 L120 76 Q128 74 132 82 L166 146 Q169 154 160 156 L74 174 Q65 176 61 168 L34 106 Q31 98 44 96 Z" ${solid} stroke-width="2.2"/>
              <path d="M52 104l20 40M70 99l20 40M88 95l20 40M106 90l20 40" ${common} stroke-width="1" opacity=".45"/>`;
    }
    return `<svg class="tile-art__svg" viewBox="0 0 200 200" aria-hidden="true"><g transform="translate(100 106) scale(1.45) translate(-100 -106)">${body}</g></svg>`;
  }

  /* ---------------------------------------------------------------- product card */
  function isPhoto(p) {
    return !!(p && p.images && p.images[0] && /\.(jpe?g|png|webp)$/i.test(p.images[0]));
  }
  function productCard(p) {
    const sale = p.compareAt && p.compareAt > p.price;
    const sold = !p.stock;
    const photo = isPhoto(p);
    return `
<article class="card ${sold ? "is-sold" : ""}">
  <div class="card__media" style="--tile:${p.tile || 'var(--linen)'}; --bar:${p.tileBar || p.tile || 'var(--line)'}">
    <a class="card__link" href="product.html?id=${p.id}" aria-label="${escAttr(p.title)}"></a>
    ${photo ? `<img class="card__photo" src="${p.images[0]}" alt="${escAttr(p.title)}" loading="lazy">`
            : `<span class="tile-art">${tileArt(p)}</span>`}
    <span class="tile-code">${p.category === "blankets" ? "WOOL" : "SISAL"} · ${(p.sizes && p.sizes[1] ? p.sizes[1].note : "")}</span>
    <span class="tile-bar"></span>
    ${brandMark()}
    <div class="card__badges">
      ${sold ? '<span class="badge badge--sold">Sold out</span>' : ""}
      ${sale && !sold ? '<span class="badge badge--sale">Save ' + money(p.compareAt - p.price) + "</span>" : ""}
      ${p.badge && !sold && !sale ? '<span class="badge">' + p.badge + "</span>" : ""}
    </div>
    ${!sold ? `<button class="card__quick" data-quick="${p.id}" aria-label="Quick add ${escAttr(p.title)}">Quick add ${icons.plus}</button>` : ""}
  </div>
  <div class="card__body">
    <div class="card__row">
      <h3><a href="product.html?id=${p.id}">${p.title}</a></h3>
      <span class="price">${money(p.price)}${sale ? `<s>${money(p.compareAt)}</s>` : ""}</span>
    </div>
    <p class="card__sub">${p.subtitle}</p>
    <div class="card__meta">${stars(p.rating)}<span>${p.rating} · ${p.reviewCount}</span></div>
  </div>
</article>`;
  }
  function escAttr(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ------------------------------------------------------------------ shells */
  function openCart() {
    const promo = document.getElementById("promo-modal");
    if (promo && promo.classList.contains("is-open")) closePromo();   // never stack under the promo overlay
    const drawer = document.getElementById("cart-drawer");
    drawer.classList.add("is-open");
    drawer._openedAt = Date.now();                                     // guards the click that opened it
    document.querySelectorAll(".scrim").forEach(s => s.classList.add("is-open"));
    document.body.classList.add("no-scroll");
    renderCart();
  }
  function closeCart() {
    const d = document.getElementById("cart-drawer");
    if (!d) return;
    d.classList.remove("is-open");
    if (!document.querySelector(".nav-drawer.is-open, .search-panel.is-open, .modal.is-open")) {
      document.querySelectorAll(".scrim").forEach(s => s.classList.remove("is-open"));
      document.body.classList.remove("no-scroll");
    }
  }
  let searchOpener = null;
  function openSearch() {
    const promo = document.getElementById("promo-modal");
    if (promo && promo.classList.contains("is-open")) closePromo();
    searchOpener = document.activeElement;
    document.getElementById("search-panel").classList.add("is-open");
    document.body.classList.add("no-scroll");
    setTimeout(() => { const i = document.querySelector("[data-search-input]"); if (i) i.focus(); }, 120);
  }
  function closeSearch() {
    const p = document.getElementById("search-panel");
    if (!p) return;
    p.classList.remove("is-open");
    document.body.classList.remove("no-scroll");
  }
  /* 搜索面板：点击面板以外的任意位置自动收起 */
  function bindSearchDismiss() {
    document.addEventListener("click", e => {
      const panel = document.getElementById("search-panel");
      if (!panel || !panel.classList.contains("is-open")) return;
      if (panel.contains(e.target)) return;                       /* 面板内部点击不关 */
      if (e.target.closest("[data-open-search]")) return;         /* 触发按钮不关 */
      if (e.target.closest(".toast, .promo-modal")) return;
      closeSearch();
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeSearch();
    });
  }

  function openNav() {
    const promo = document.getElementById("promo-modal");
    if (promo && promo.classList.contains("is-open")) closePromo();
    document.getElementById("nav-drawer").classList.add("is-open");
    document.querySelectorAll(".scrim").forEach(s => s.classList.add("is-open"));
    document.body.classList.add("no-scroll");
  }
  function closeNav() {
    const d = document.getElementById("nav-drawer");
    if (!d) return;
    d.classList.remove("is-open");
    document.querySelectorAll(".scrim").forEach(s => s.classList.remove("is-open"));
    document.body.classList.remove("no-scroll");
  }

  function modal(html) {
    let m = document.getElementById("generic-modal");
    if (!m) {
      m = document.createElement("div");
      m.id = "generic-modal";
      m.className = "modal";
      m.innerHTML = '<div class="modal__scrim" data-close-modal></div><div class="modal__box" role="dialog" aria-modal="true"></div>';
      document.body.appendChild(m);
      m.addEventListener("click", e => { if (e.target.closest("[data-close-modal]")) closeModal(); });
    }
    m.querySelector(".modal__box").innerHTML = html;
    m.classList.add("is-open");
    document.body.classList.add("no-scroll");
  }
  function closeModal() {
    document.querySelectorAll(".modal.is-open").forEach(m => {
      if (m.id === "promo-modal") return;
      m.classList.remove("is-open");
    });
    document.body.classList.remove("no-scroll");
  }

  /* ------------------------------------------------------------------ toast */
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("is-on"), 2600);
  }

  /* ------------------------------------------------------------ announce + promo */
  function rotateAnnouncements() {
    /* 页面里可能有多个公告栏（页头 + 页面插槽），每个都要能轮播 */
    document.querySelectorAll(".announce__rotator").forEach(wrap => {
      const items = [...wrap.children];
      if (items.length < 2) return;
      let i = 0;
      items.forEach((el, n) => el.classList.toggle("is-on", n === 0));
      setInterval(() => {
        items[i].classList.remove("is-on");
        i = (i + 1) % items.length;
        items[i].classList.add("is-on");
      }, 4200);
    });
  }

  /* 弹窗节奏：
     · 第一次访问                → 4 秒后弹
     · 只是关掉、没订阅          → 2 / 4 / 6 / 8 / 10 分钟递进后再弹
     · 第 5 次（10 分钟那次）关掉 → 不再弹
     · 已经拿到优惠码            → 优惠码有效期内不再弹 */
  const PROMO_STEPS_MIN = [2, 4, 6, 8, 10];

  function promoGate() {
    try {
      const now = Date.now();
      const until = Number(localStorage.getItem("pl_promo_sub_until") || 0);
      if (until > now) return { allow: false, delay: 0, reason: "code_valid" };   /* 码还有效 */
      const closes = Number(localStorage.getItem("pl_popup_closes") || 0);
      /* 关过 5 次 = 10 分钟那一次仍要弹；关过 6 次才彻底不再弹 */
      if (closes > PROMO_STEPS_MIN.length) return { allow: false, delay: 0, reason: "given_up" };
      if (closes === 0) return { allow: true, delay: 4000, reason: "first_visit" };
      /* 递进间隔从"上次关掉"那一刻算起：
         关掉后过了 2 分钟 → 下一次打开页面立刻弹；
         没过 2 分钟 → 本页等到满 2 分钟再弹。 */
      const step = PROMO_STEPS_MIN[closes - 1] * 60000;
      const last = Number(localStorage.getItem("pl_popup") || 0);
      const since = last > 0 ? (Date.now() - last) : 0;
      return { allow: true, delay: Math.max(0, step - since), reason: "step_" + closes };
    } catch (e) {
      return { allow: true, delay: 4000, reason: "first_visit" };
    }
  }

  function startPromo() {
    if (["checkout", "thank-you"].includes(document.body.dataset.page)) return;
    const gate = promoGate();
    if (!gate.allow) return;
    /* 已经过去的时间（页面开始加载到现在）——用于让弹窗按"从打开页面算"计时 */
  function elapsedSinceLoad() {
    try {
      const origin = (window.performance && window.performance.timeOrigin) || Date.now();
      return Date.now() - origin;
    } catch (e) { return 0; }
  }

  /* 会员弹窗：4 秒内出现（原来是 7 秒，太慢），且计时从页面加载开始算 */
    setTimeout(() => {
      const m = document.getElementById("promo-modal");
      if (!m) return;
      m.classList.add("is-open");
      document.body.classList.add("no-scroll");
      const exp = document.getElementById("promo-expiry");
      if (exp) {
        const end = new Date(); end.setHours(23, 59, 59, 0);
        const tick = () => {
          const ms = Math.max(0, end - new Date());
          const h = String(Math.floor(ms / 3.6e6)).padStart(2, "0");
          const m = String(Math.floor(ms % 3.6e6 / 6e4)).padStart(2, "0");
          const s = String(Math.floor(ms % 6e4 / 1000)).padStart(2, "0");
          exp.textContent = `Code expires in ${h}:${m}:${s}`;
        };
        tick();
        setInterval(tick, 1000);
      }
    }, Math.max(600, gate.delay - elapsedSinceLoad()));
  }
  function closePromo() {
    const m = document.getElementById("promo-modal");
    if (!m) return;
    m.classList.remove("is-open");
    document.body.classList.remove("no-scroll");
    /* 记下"看过"的时间并累计关掉次数：下次按 2/4/6/8/10 分钟递进再弹 */
    try {
      localStorage.setItem("pl_popup", String(Date.now()));
      const closes = Number(localStorage.getItem("pl_popup_closes") || 0) + 1;
      localStorage.setItem("pl_popup_closes", String(closes));
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", mount);
})();
