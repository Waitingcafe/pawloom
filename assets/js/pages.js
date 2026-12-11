/* PawLoom — page controllers. */
(function () {
  const S = PL.store;
  const B = PL.brand;
  const money = v => S.fmt(v);
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';

  PL.pages = {};

  /* 宠物年龄选项：未满一岁按月（1-11 个月），一岁以上按岁（1-15 岁） */
  function petAgeOptions() {
    let out = "";
    for (let m = 1; m <= 11; m++) out += `<option value="${m} month${m>1?"s":""}">${m} month${m>1?"s":""}</option>`;
    for (let y = 1; y <= 15; y++) out += `<option value="${y} year${y>1?"s":""}">${y} year${y>1?"s":""}</option>`;
    out += `<option value="15+ years">15+ years</option>`;
    return out;
  }

  document.addEventListener("DOMContentLoaded", () => {
    initAccordions();
    const page = document.body.dataset.page || "";
    const fn = PL.pages[page];
    if (fn) { try { fn(); } catch (e) { console.error("page init failed", page, e); } }
    document.addEventListener("pl:reprice", () => {
      if (PL._reprice) { try { PL._reprice(); } catch (e) { console.error(e); } }
      else if (fn) fn();
    });
  });

  function initAccordions() {
    document.addEventListener("click", e => {
      const q = e.target.closest(".acc__q");
      if (!q) return;
      const item = q.parentElement;
      const open = item.classList.contains("is-open");
      const acc = item.closest(".acc");
      if (acc && !acc.dataset.multi) {
        Array.from(acc.children).forEach(c => c.classList.remove("is-open"));
      }
      item.classList.toggle("is-open", !open);
    });
  }

  function accHTML(items) {
    return items.map(f => `
      <div class="acc__item">
        <button class="acc__q" aria-expanded="false">${esc(f.q)}<span class="sign"></span></button>
        <div class="acc__a"><div>${esc(f.a)}</div></div>
      </div>`).join("");
  }

  /* ===================================================================== HOME */
  PL.pages.home = function () {
    const picks = ["everyday-mat", "cloud-loop", "monstera-mat", "scallop-mat"];
    const wrap = $("#home-picks");
    if (wrap) wrap.innerHTML = picks.map(id => PL.ui.productCard(PL.products.find(p => p.id === id))).join("");

    const quotes = $("#home-quotes");
    if (quotes) quotes.innerHTML = PL.reviews.map(r => `
      <figure class="quote">
        <div class="quote__stars">${'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5-4.8-4.6 6.6-.9z"/></svg>'.repeat(r.stars)}</div>
        <blockquote>“${esc(r.quote)}”</blockquote>
        <figcaption class="quote__by"><strong>${esc(r.name)}</strong>${esc(r.city)} · ${esc(r.product)}</figcaption>
      </figure>`).join("");

    const faq = $("#home-faq");
    if (faq) faq.innerHTML = accHTML(PL.faqs.slice(0, 5));

    PL._reprice = PL.pages.home;
  };

  /* ===================================================================== SHOP */
  PL.pages.shop = function () {
    const params = new URLSearchParams(location.search);
    const state = {
      cats: params.get("c") ? [params.get("c")] : [],
      sort: params.get("sort") || "featured",
      colors: [],
      price: [],
      stock: false
    };

    const root = $("#shop-root");
    if (!root) return;

    const all = PL.products;
    const colorNames = [...new Set(all.flatMap(p => (p.colors||[]).map(c => c.name)))];

    const catCount = id => all.filter(p => p.category === id).length;

    root.innerHTML = `
      <div class="page-head">
        <div class="container">
          <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Shop</span></div>
          <h1 id="shop-title">All pieces</h1>
          <p class="lede" id="shop-lede">${PL.products.length} things, made in small runs. Sisal for claws, wool for laps.</p>
        </div>
      </div>
      <div class="container shop-layout">
        <aside class="filters" id="filters">
          <div class="shop-bar" style="margin:0 0 4px">
            <p class="eyebrow">Filters</p>
            <button class="icon-btn" id="close-filters" aria-label="Close filters" style="display:none">${PL.icon("close")}</button>
          </div>
          <div class="filter-group">
            <p class="eyebrow">Category</p>
            <label class="check"><input type="checkbox" data-f="cat" value="scratchers">Scratchers <span class="count">${catCount("scratchers")}</span></label>
            <label class="check"><input type="checkbox" data-f="cat" value="blankets">Blankets <span class="count">${catCount("blankets")}</span></label>
          </div>
          <div class="filter-group">
            <p class="eyebrow">Price</p>
            <label class="check"><input type="checkbox" data-f="price" value="0-50">Under $50</label>
            <label class="check"><input type="checkbox" data-f="price" value="50-90">$50 – $90</label>
            <label class="check"><input type="checkbox" data-f="price" value="90-999">$90 and up</label>
          </div>
          <div class="filter-group">
            <p class="eyebrow">Colour</p>
            ${colorNames.map(c => `<label class="check"><input type="checkbox" data-f="color" value="${c}">${c}</label>`).join("")}
          </div>
          <div class="filter-group">
            <p class="eyebrow">Availability</p>
            <label class="check"><input type="checkbox" data-f="stock">In stock only</label>
          </div>
          <div class="filter-group">
            <p class="eyebrow">Make it yours</p>
            <a class="link-arrow" href="custom.html">Custom sizes ${arrow}</a>
          </div>
        </aside>

        <div>
          <div class="shop-bar">
            <div class="chips" id="active-chips"></div>
            <div style="display:flex;gap:16px;align-items:center">
              <button class="btn btn--ghost btn--sm mobile-filter-btn" id="open-filters">Filters</button>
              <label class="select-inline">Sort
                <select id="sort">
                  <option value="featured">Featured</option>
                  <option value="new">Newest</option>
                  <option value="best">Best selling</option>
                  <option value="low">Price: low to high</option>
                  <option value="high">Price: high to low</option>
                  <option value="rating">Top rated</option>
                </select>
              </label>
            </div>
          </div>
          <div class="grid grid--3" id="shop-grid"></div>
          <p class="fine" id="shop-count" style="margin-top:26px"></p>
        </div>
      </div>`;

    const grid = $("#shop-grid");
    const sortEl = $("#sort");
    sortEl.value = state.sort;

    function matches(p) {
      if (state.cats.length && !state.cats.includes(p.category)) return false;
      if (state.stock && !p.stock) return false;
      if (state.colors.length && !(p.colors||[]).some(c => state.colors.includes(c.name))) return false;
      if (state.price.length) {
        const ok = state.price.some(range => {
          const [a, b] = range.split("-").map(Number);
          return p.price >= a && p.price <= b;
        });
        if (!ok) return false;
      }
      return true;
    }

    function sortList(list) {
      const l = list.slice();
      switch (state.sort) {
        case "low": return l.sort((a, b) => a.price - b.price);
        case "high": return l.sort((a, b) => b.price - a.price);
        case "rating": return l.sort((a, b) => b.rating - a.rating);
        case "best": return l.sort((a, b) => b.reviewCount - a.reviewCount);
        case "new": return l.sort((a, b) => (b.id === "cloud-loop" ? 1 : 0) - (a.id === "cloud-loop" ? 1 : 0));
        default: return l.sort((a, b) => (b.badge ? 1 : 0) - (a.badge ? 1 : 0) || b.reviewCount - a.reviewCount);
      }
    }

    function render() {
      const list = sortList(all.filter(matches));
      grid.innerHTML = list.length
        ? list.map(PL.ui.productCard).join("")
        : `<div class="empty-state" style="grid-column:1/-1">
             <h3>Nothing matches those filters.</h3>
             <p class="muted">Try clearing a filter — or have it made to order.</p>
             <a class="btn btn--ink" href="custom.html">Open the configurator</a>
           </div>`;
      $("#shop-count").textContent = `${list.length} of ${all.length} pieces`;
      $("#shop-title").textContent = state.cats.length === 1
        ? (state.cats[0] === "scratchers" ? "Scratchers" : "Blankets")
        : "All pieces";
      $("#shop-lede").textContent = state.cats[0] === "scratchers"
        ? "Sisal, bouclé and corrugated surfaces — cut, bound and backed by hand." 
        : state.cats[0] === "blankets"
          ? "Wool, cotton and waffle weaves from a family mill in northern Portugal."
          : `${PL.products.length} things, made in small runs. Sisal for claws, wool for laps.`;

      const chips = [];
      state.cats.forEach(c => chips.push(`<span class="chip">${c}<button data-chip="cat:${c}">${PL.icon("close")}</button></span>`));
      state.colors.forEach(c => chips.push(`<span class="chip">${c}<button data-chip="color:${c}">${PL.icon("close")}</button></span>`));
      state.price.forEach(c => chips.push(`<span class="chip">${c.replace("-", "–")}<button data-chip="price:${c}">${PL.icon("close")}</button></span>`));
      if (state.stock) chips.push(`<span class="chip">In stock<button data-chip="stock:1">${PL.icon("close")}</button></span>`);
      $("#active-chips").innerHTML = chips.join("") || '<span class="fine">No filters applied</span>';

      $$("[data-f]").forEach(input => {
        const f = input.dataset.f, v = input.value;
        if (f === "cat") input.checked = state.cats.includes(v);
        if (f === "color") input.checked = state.colors.includes(v);
        if (f === "price") input.checked = state.price.includes(v);
        if (f === "stock") input.checked = state.stock;
      });
    }

    root.addEventListener("change", e => {
      const input = e.target.closest("[data-f]");
      if (input) {
        const f = input.dataset.f;
        if (f === "stock") state.stock = input.checked;
        else {
          const arr = state[f === "cat" ? "cats" : f === "color" ? "colors" : "price"];
          if (input.checked) arr.push(input.value);
          else arr.splice(arr.indexOf(input.value), 1);
        }
        render();
      }
      if (e.target.id === "sort") { state.sort = e.target.value; render(); }
    });

    root.addEventListener("click", e => {
      const chip = e.target.closest("[data-chip]");
      if (chip) {
        const [f, v] = chip.dataset.chip.split(":");
        if (f === "cat") state.cats = state.cats.filter(x => x !== v);
        if (f === "color") state.colors = state.colors.filter(x => x !== v);
        if (f === "price") state.price = state.price.filter(x => x !== v);
        if (f === "stock") state.stock = false;
        render();
      }
      if (e.target.closest("#open-filters")) {
        $("#filters").classList.add("is-open");
        const c = $("#close-filters"); if (c) c.style.display = "inline-flex";
      }
      if (e.target.closest("#close-filters")) {
        $("#filters").classList.remove("is-open");
      }
    });

    render();
    PL._reprice = render;
  };
  PL.pages.product = function () {
    const id = new URLSearchParams(location.search).get("id") || "everyday-mat";
    const p = PL.products.find(x => x.id === id) || PL.products[0];
    const root = $("#pdp-root");
    if (!root) return;

    const PHOTO = PL.ui.isPhoto(p);          /* 照片类商品：主图与缩略图都要显示 */
    let sizeIdx = Math.min(1, (p.sizes||[]).length - 1);
    let colorIdx = 0;
    let imgIdx = 0;
    let qty = 1;

    S.pushRecent(p.id);
    document.title = p.title + " — PawLoom";

    const related = PL.products.filter(x => x.category === p.category && x.id !== p.id).slice(0, 3);
    const recent = S.recent().map(rid => PL.products.find(x => x.id === rid)).filter(x => x && x.id !== p.id).slice(0, 4);

    root.innerHTML = `
      <div class="container">
        <div class="crumbs">
          <a href="index.html">Home</a><span>/</span>
          <a href="shop.html">Shop</a><span>/</span>
          <a href="shop.html?c=${p.category}">${p.category === "scratchers" ? "Scratchers" : "Blankets"}</a><span>/</span>
          <span>${esc(p.title)}</span>
        </div>

        <div class="pdp">
          <div class="pdp__gallery" id="pdp-gallery" style="--tile:${p.tile || 'var(--linen)'}; --on-tile:${PL.ui.onTile(p.tile)}">
            <div class="pdp__thumbs${PHOTO ? " is-photo" : ""}" id="thumbs">
              ${(p.images||[]).map((src, i) => `<button class="${i === 0 ? "is-on" : ""}" data-img="${i}" aria-label="View image ${i + 1}"><img src="${src}" alt=""></button>`).join("")}
            </div>
            <div class="pdp__main${PHOTO ? " is-photo" : ""}" style="--tile:${p.tile || 'var(--linen)'}; --bar:${p.tileBar || p.tile || 'var(--line)'}">
              ${PL.ui.isPhoto(p)
                ? `<img id="main-img" src="${(p.images||[])[0]}" alt="${esc(p.title)}">`
                : `<span class="tile-art">${PL.ui.tileArt(p)}</span>
                   <span class="tile-code">${p.category === "blankets" ? "WOOL" : "SISAL"} · ${(p.sizes||[])[1] ? p.sizes[1].note : ""} · ${esc(((p.colors||[])[0]||{}).name || "")}</span>
                   <span class="tile-bar"></span>
                   <img id="main-img" src="${(p.images||[])[0]}" alt="${esc(p.title)}" hidden>`}
              ${PL.ui.brandMark()}
            </div>
          </div>

          <div class="pdp__info">
            <div class="pdp__rating">
              ${PL.ui.stars(p.rating)}
              <span>${p.rating} · ${p.reviewCount} reviews</span>
              <a href="#reviews">Read reviews</a>
            </div>
            <div>
              <h1 class="pdp__title">${esc(p.title)}</h1>
              <p class="muted" style="margin-top:6px">${esc(p.subtitle)}</p>
            </div>
            <div class="pdp__price">
              <span class="price--lg" id="pdp-price">${money(p.price)}</span>
              ${p.compareAt ? `<s>${money(p.compareAt)}</s><span class="save">Save ${money(p.compareAt - p.price)}</span>` : ""}
            </div>
            <p class="pdp__blurb">${esc(p.blurb)}</p>

            <div class="opt">
              <div class="opt__head"><span class="eyebrow">Size</span><span id="size-note">${esc(((p.sizes||[])[sizeIdx]||{}).note || "")}</span></div>
              <div class="opt__pills" id="sizes">
                ${(p.sizes||[]).map((s, i) => `<button class="pill ${i === sizeIdx ? "is-on" : ""}" data-size="${i}">${esc(s.label)}<small>${esc(s.note)}${s.delta ? " · " + (s.delta > 0 ? "+" : "−") + money(Math.abs(s.delta)) : ""}</small></button>`).join("")}
              </div>
            </div>

            <div class="opt">
              <div class="opt__head"><span class="eyebrow">Colour</span><span id="color-note">${esc(p.colors[colorIdx].name)}</span></div>
              <div class="swatches" id="colors">
                ${(p.colors||[]).map((c, i) => `<button class="swatch ${i === 0 ? "is-on" : ""}" style="background:${c.hex}" data-color="${i}" aria-label="${esc(c.name)}" title="${esc(c.name)}"></button>`).join("")}
              </div>
            </div>

            <div class="buy-row">
              <div class="qty-row">
                <div class="qty">
                  <button data-qd="-1" aria-label="Decrease">${PL.icon("minus")}</button>
                  <span id="qty">1</span>
                  <button data-qd="1" aria-label="Increase">${PL.icon("plus")}</button>
                </div>
                ${p.stock
                  ? `<button class="btn btn--ink" style="flex:1" id="add">Add to basket — <span id="add-price">${money(p.price)}</span></button>`
                  : `<button class="btn btn--ink" style="flex:1" disabled>Sold out — 9 back in stock soon</button>`}
              </div>
              ${p.stock ? `<button class="btn btn--ghost btn--full" id="buy">Buy it now</button>` : `<button class="btn btn--ghost btn--full" id="notify">Notify me when it is back</button>`}
            </div>

            <div class="pdp__meta">
              <span>${p.stock ? `<span class="badge-dot"></span> In stock — ${p.stock} left` : "Restocking in 3 weeks"}</span>
              <span>Ships in 1–2 business days</span>
              <span>Free over ${money(B.freeShipping)}</span>
              <button class="link-quiet" id="share-link">Share</button>
            </div>

            <ul class="trust-list">
              <li>${PL.icon("truck")}<div><strong>Free tracked shipping over ${money(B.freeShipping)}.</strong> Carbon-neutral delivery, 5–8 business days.</div></li>
              <li>${PL.icon("check")}<div><strong>30-night scratch test.</strong> If your cat ignores it, we refund it — return shipping on us.</div></li>
              <li>${PL.icon("leaf")}<div><strong>${esc(p.material)}.</strong> Oeko-Tex certified, no adhesives on the scratch face.</div></li>
            </ul>

            <div class="spec-bars">
              ${[["Durability", p.specs.durability], ["Softness", p.specs.softness], ["Thickness", p.specs.thickness], ["Mess", p.specs.mess]]
                .map(([label, val]) => `<div class="spec"><div class="spec__head"><span>${label}</span><span>${val}/5</span></div><div class="spec__track"><i style="width:${val * 20}%"></i></div></div>`).join("")}
            </div>

            <div class="acc" data-multi="1">
              <div class="acc__item is-open">
                <button class="acc__q" aria-expanded="true">Details &amp; dimensions<span class="sign"></span></button>
                <div class="acc__a"><div><ul>${(p.details||[]).map(d => `<li>${esc(d)}</li>`).join("")}</ul></div></div>
              </div>
              <div class="acc__item">
                <button class="acc__q">Shipping &amp; returns<span class="sign"></span></button>
                <div class="acc__a"><div>In-stock pieces leave the studio in 1–2 business days. Standard tracked delivery is 5–8 business days, express is 2–3. Returns are free within 30 nights in the US and EU — see the <a href="policies.html?doc=returns" style="text-decoration:underline">refund policy</a>.</div></div>
              </div>
              <div class="acc__item">
                <button class="acc__q">Care<span class="sign"></span></button>
                <div class="acc__a"><div>${p.category === "scratchers"
                  ? "Vacuum with a brush head or knock it outside. Spot clean with a damp cloth and mild soap — never soak sisal. Rotate monthly for even wear."
                  : "Machine wash cold on a gentle cycle, dry flat away from direct heat. Wool: hand wash cold or dry clean. Do not wring."}</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section class="section section--paper" id="reviews">
        <div class="container">
          <div class="sec-head">
            <div class="sec-head__left">
              <p class="eyebrow">Reviews</p>
              <h2>What people say after a month.</h2>
            </div>
            <button class="btn btn--ghost" id="write-review">Write a review</button>
          </div>
          <div class="review-summary">
            <div class="review-score" id="live-score">
              <strong>${p.rating}</strong>
              ${PL.ui.stars(p.rating)}
              <span class="fine">${p.reviewCount} verified reviews</span>
              ${[5, 4, 3, 2, 1].map(n => {
                const pct = n === 5 ? 78 : n === 4 ? 16 : n === 3 ? 4 : n === 2 ? 1 : 1;
                return `<div class="spec"><div class="spec__head"><span>${n} star</span><span>${pct}%</span></div><div class="spec__track"><i style="width:${pct}%"></i></div></div>`;
              }).join("")}
            </div>
            <div class="review-list" id="review-list"></div>
          </div>
        </div>
      </section>

      ${recent.length ? `<section class="section"><div class="container">
        <div class="sec-head"><div class="sec-head__left"><p class="eyebrow">Recently viewed</p><h2>Still thinking about it.</h2></div></div>
        <div class="grid grid--4">${recent.map(PL.ui.productCard).join("")}</div>
      </div></section>` : ""}

      <section class="section ${recent.length ? "" : "section--paper"}">
        <div class="container">
          <div class="sec-head">
            <div class="sec-head__left"><p class="eyebrow">Pairs well</p><h2>Complete the corner.</h2></div>
            <a class="link-arrow" href="shop.html?c=${p.category}">All ${p.category}${arrow}</a>
          </div>
          <div class="grid grid--3">${related.map(PL.ui.productCard).join("")}</div>
        </div>
      </section>

      <div class="sticky-atc" id="sticky-atc">
        <div class="container">
          <div class="sticky-atc__meta">
            <img src="${p.images[0]}" alt="">
            <div><strong>${esc(p.title)}</strong><span>${esc(p.sizes[sizeIdx].label)} · ${esc(p.colors[colorIdx].name)} · <span id="sticky-price">${money(p.price)}</span></span></div>
          </div>
          <button class="btn btn--ink" id="sticky-add" ${p.stock ? "" : "disabled"}>${p.stock ? "Add to basket" : "Sold out"}</button>
        </div>
      </div>`;

    const reviews = (p.reviews || []).slice();   /* 缺字段也不让整页崩 */

    /* 主图加载失败时退回线稿图，避免出现空白框 */
    const mainImg = $("#main-img");
    if (mainImg) {
      mainImg.addEventListener("error", () => {
        const stage = document.querySelector(".pdp__main");
        if (!stage || stage.querySelector(".tile-art")) return;
        stage.insertAdjacentHTML("afterbegin", `<span class="tile-art">${PL.ui.tileArt(p)}</span>`);
        mainImg.remove();
      }, { once: true });
    }
    /* 拉后台的真实评价 ✅ ✅ → 合并进列表 ✅ ✅ + 更新平均分与星标 ✅ ✅ */
    async function loadServerReviews() {
      try {
        const sc = PL.api && PL.api.shareCode ? "?sharecode=" + PL.api.shareCode() + "&" : "?";
        const r = await fetch("/api/reviews" + sc + "product=" + encodeURIComponent(p.id));
        const j = await r.json().catch(() => ({}));
        if (!j.ok || !j.reviews) return;
        const known = new Set(reviews.map(x => (x.body || "") + "|" + x.rating));
        j.reviews.forEach(rv => {
          const key = (rv.body || "") + "|" + rv.rating;
          if (known.has(key)) return;
          known.add(key);
          reviews.push({
            name: rv.name || "Customer", rating: rv.rating, title: rv.title || "",
            body: rv.body, date: (rv.created_at_local || rv.created_at || "").slice(0, 10),
            verified: !!rv.verified
          });
        });
        reviews.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        renderReviews();
        /* 星标与数量用**真实评价**重算 ✅ ✅ */
        const score = $("#live-score"), cnt = $("#live-count");
        if (score && j.count) {
          const avg = j.avg || 0;
          score.innerHTML = `<strong>${avg.toFixed(1)}</strong>${PL.ui.stars(avg)}
            <span class="fine">${j.count} review${j.count > 1 ? "s" : ""} from buyers</span>`;
        }
        if (cnt) cnt.textContent = j.count || 0;
      } catch (e) { /* 拉不到就还用内置评价 ✅ ✅ */ }
    }

    loadServerReviews();          /* 载入后台的真实评价 ✅ ✅ */

    function renderReviews() {
      $("#review-list").innerHTML = reviews.map(r => `
        <article class="review">
          <div class="review__head">
            <strong>${esc(r.title)}</strong>
            ${PL.ui.stars(r.rating)}
          </div>
          <p class="review__body">${esc(r.body)}</p>
          <div class="review__by">${esc(r.name)} · ${new Date(r.date).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
            ${r.verified ? `<span class="verified">${PL.icon("check")} Verified buyer</span>` : ""}</div>
        </article>`).join("");
    }
    renderReviews();

    function unitPrice() {
      return p.price + (p.sizes[sizeIdx].delta || 0);
    }
    /* 换颜色 / 换形状时：只改产品本体（图形填充与色条），底色保持中性不变 */
    function applyProductColor() {
      const hex = (p.colors[colorIdx] && p.colors[colorIdx].hex) || p.tile;
      const gal = $("#pdp-gallery");
      const main = document.querySelector(".pdp__main");
      if (gal) gal.style.setProperty("--tile", hex);
      if (main) {
        main.style.setProperty("--tile", hex);
        main.style.setProperty("--on-tile", PL.ui.onTile(hex));
        main.style.setProperty("--bar", p.tileBar || hex);
      }
      const code = document.querySelector(".pdp__main .tile-code");
      if (code && p.colors[colorIdx]) {
        code.textContent = (p.category === "blankets" ? "WOOL" : "SISAL") + " · " +
          (p.sizes[1] ? p.sizes[1].note : "") + " · " + p.colors[colorIdx].name;
      }
    }

    function refreshPrice() {
      const v = unitPrice();
      const el = $("#pdp-price"), add = $("#add-price"), sp = $("#sticky-price");
      if (el) el.textContent = money(v);
      if (add) add.textContent = money(v);
      if (sp) sp.textContent = money(v);
      const note = $("#size-note");
      if (note) note.textContent = p.sizes[sizeIdx].note;
      const cn = $("#color-note");
      if (cn) cn.textContent = p.colors[colorIdx].name;
      const meta = document.querySelector("#sticky-atc .sticky-atc__meta span");
      if (meta) meta.innerHTML = `${esc(p.sizes[sizeIdx].label)} · ${esc(p.colors[colorIdx].name)} · <span id="sticky-price">${money(v)}</span>`;
    }

    root.addEventListener("click", e => {
      const th = e.target.closest("[data-img]");
      if (th) {
        imgIdx = Number(th.dataset.img);
        $("#main-img").src = p.images[imgIdx];
        $$("#thumbs button").forEach(b => b.classList.toggle("is-on", b === th));
      }
      const sz = e.target.closest("[data-size]");
      if (sz) {
        sizeIdx = Number(sz.dataset.size);
        $$("#sizes .pill").forEach(b => b.classList.toggle("is-on", b === sz));
        refreshPrice();
      }
      const co = e.target.closest("[data-color]");
      if (co) {
        colorIdx = Number(co.dataset.color);
        $$("#colors .swatch").forEach(b => b.classList.toggle("is-on", b === co));
        applyProductColor();
        refreshPrice();
      }
      const qd = e.target.closest("[data-qd]");
      if (qd) {
        qty = Math.max(1, Math.min(99, qty + Number(qd.dataset.qd)));
        $("#qty").textContent = qty;
      }
      if (e.target.closest("#add") || e.target.closest("#sticky-add")) addToCart(false);
      if (e.target.closest("#buy")) addToCart(true);
      if (e.target.closest("#share-link")) {
        const url = location.href;
        if (navigator.share) navigator.share({ title: p.title, url }).catch(() => {});
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => PL.ui.toast("Link copied"));
      }
      if (e.target.closest("#notify")) {
        PL.ui.modal(`<div style="display:flex;flex-direction:column;gap:12px">
          <p class="eyebrow">Back in stock</p><h3>Notify me — ${esc(p.title)}</h3>
          <p class="muted">We restock every three weeks. Leave an email and you will hear first.</p>
          <form class="contact-form" data-notify-form><label class="field"><span>Email</span><input type="email" required placeholder="you@example.com"></label>
          <button class="btn btn--ink" type="submit">Notify me</button></form></div>`);
        $("#generic-modal").addEventListener("submit", ev => {
          if (ev.target.matches("[data-notify-form]")) {
            ev.preventDefault();
            PL.ui.closeModal();
            PL.ui.toast("You are on the list — we will email you.");
          }
        });
      }
      if (e.target.closest("#write-review")) {
        PL.ui.modal(`<div style="display:flex;flex-direction:column;gap:12px">
          <p class="eyebrow">Your review</p><h3>${esc(p.title)}</h3>
          <form class="contact-form" data-review-form>
            <label class="field"><span>Rating</span><select name="rating"><option value="5">5 — perfect</option><option value="4">4 — very good</option><option value="3">3 — fine</option><option value="2">2 — disappointing</option><option value="1">1 — not for us</option></select></label>
            <label class="field"><span>Headline</span><input name="title" required maxlength="60" placeholder="Sums it up"></label>
            <label class="field"><span>Review</span><textarea name="body" rows="4" required placeholder="How did it hold up?"></textarea></label>
            <label class="field"><span>Name</span><input name="name" required placeholder="First name, last initial"></label>
            <button class="btn btn--ink" type="submit">Submit review</button>
          </form></div>`);
        $("#generic-modal").addEventListener("submit", async ev => {
          if (!ev.target.matches("[data-review-form]")) return;
          ev.preventDefault();
          const f = new FormData(ev.target);
          const u = (S.user && S.user()) || {};
          /* 评价要**真的存进后台** ✅ ✅（否则刷新就没了 ✅ ❗，差评也收不到 ✅ ❗）*/
          try {
            const r = await fetch("/api/reviews" + (PL.api && PL.api.shareCode ? "?sharecode=" + PL.api.shareCode() : ""), {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                product_id: p.id, name: f.get("name"), rating: Number(f.get("rating")),
                title: f.get("title"), body: f.get("body"), email: u.email || "",
                user_agent: (navigator.userAgent || "").slice(0, 300)
              })
            });
            const j = await r.json().catch(() => ({}));
            if (!j.ok) throw new Error(j.error || "failed");
            reviews.unshift({
              name: f.get("name"), rating: Number(f.get("rating")), title: f.get("title"),
              body: f.get("body"), date: new Date().toISOString().slice(0, 10), verified: !!j.verified
            });
            renderReviews();
            PL.ui.closeModal();
            PL.ui.toast(j.verified ? "Review published — thank you ✅" : "Review published ✅");
            loadServerReviews();
          } catch (e) {
            PL.ui.toast("Could not save the review — please try again ✅");
          }
        });
      }
    });

    function addToCart(goCheckout) {
      if (!p.stock) return;
      S.add({
        id: p.id, title: p.title, image: p.images[0],
        price: unitPrice(),
        size: p.sizes[sizeIdx].label + " · " + p.sizes[sizeIdx].note,
        color: p.colors[colorIdx].name
      }, qty);
      if (goCheckout) { location.href = "checkout.html"; return; }
      PL.ui.openCart();
      PL.ui.toast("Added to basket");
    }

    const sticky = $("#sticky-atc");
    const info = $(".pdp__info");
    if (sticky && info && "IntersectionObserver" in window) {
      new IntersectionObserver(entries => {
        sticky.classList.toggle("is-on", !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0);
      }, { threshold: 0 }).observe(info);
    }

    PL._reprice = () => location.reload();
  };

  /* =================================================================== CUSTOM */
  PL.pages.custom = function () {
    const root = $("#studio-root");
    if (!root) return;
    const C = PL.custom;
    const state = {
      base: "mat", size: "m", weave: "sisal", color: "oat",
      pattern: "plain", extras: [], monogram: "", note: "", qty: 1,
      design: null, designFile: null, designName: "", tolerance: 42,
      place: { scale: 100, x: 0, y: 0, rotate: 0 },
      monoColor: "#2B2320",
      mock: null, view: "flat"
    };

    function monoColorName(hex) {
      return { "#2B2320": "Black thread", "#FBF7F2": "White thread", "#B08D3F": "Gold thread" }[hex] || "";
    }
    function sizeOpts() { return C.sizes[state.base]; }
    function findSize(id) { return sizeOpts().find(s => s.id === id) || sizeOpts()[0]; }
    function findWeave(id) { return C.weaves.find(w => w.id === id); }
    function findColor(id) { return C.colors.find(c => c.id === id); }
    function findPattern(id) { return C.patterns.find(p => p.id === id); }

    function price() {
      const base = C.bases.find(b => b.id === state.base).price;
      const size = findSize(state.size).delta || 0;
      const weave = findWeave(state.weave).delta || 0;
      const color = findColor(state.color).delta || 0;
      const pat = findPattern(state.pattern).delta || 0;
      const extras = C.extras.filter(x => state.extras.includes(x.id)).reduce((n, x) => n + x.delta, 0);
      return base + size + weave + color + pat + extras;
    }

    /* 图案只作用在产品本体（#preview-art）上，底色（.preview-stage）保持中性 */
    const patternCSS = {
      plain: "none",
      stripe: "repeating-linear-gradient(90deg, rgba(58,50,48,.30) 0 18px, rgba(255,255,255,.14) 18px 24px, transparent 24px 62px)",
      windowpane: "repeating-linear-gradient(90deg, rgba(58,50,48,.26) 0 5px, transparent 5px 78px), repeating-linear-gradient(0deg, rgba(58,50,48,.26) 0 5px, transparent 5px 78px)",
      paw: "radial-gradient(circle at 50% 50%, rgba(58,50,48,.82) 0 13px, transparent 14px), radial-gradient(circle at 50% 50%, rgba(58,50,48,.82) 0 13px, transparent 14px)"
    };
    const weaveCSS = {
      sisal: "repeating-linear-gradient(90deg, rgba(0,0,0,.07) 0 2px, transparent 2px 8px), repeating-linear-gradient(0deg, rgba(255,255,255,.07) 0 2px, transparent 2px 8px)",
      boucle: "radial-gradient(circle at 25% 25%, rgba(0,0,0,.08) 0 3px, transparent 4px), radial-gradient(circle at 70% 65%, rgba(255,255,255,.1) 0 3px, transparent 4px)",
      waffle: "repeating-linear-gradient(90deg, rgba(0,0,0,.08) 0 1px, transparent 1px 26px), repeating-linear-gradient(0deg, rgba(0,0,0,.08) 0 1px, transparent 1px 26px)",
      herringbone: "repeating-linear-gradient(45deg, rgba(0,0,0,.07) 0 6px, transparent 6px 14px), repeating-linear-gradient(-45deg, rgba(255,255,255,.07) 0 6px, transparent 6px 14px)"
    };

    root.innerHTML = `
      <div class="page-head">
        <div class="container">
          <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Made to order</span></div>
          <h1>Make it yours.</h1>
          <p class="lede">Your size, your weave, your colour. Priced live, proofed in 48 hours, cut in ten days.</p>
        </div>
      </div>

      <div class="container studio">
        <div class="studio__preview">
          <div class="preview-stage">
            <img class="preview-stage__img" id="preview-img" alt="Your product mockup" hidden>
            <div class="preview-stage__art" id="preview-art">
              <div class="stitch"></div>
              <span class="pawmark">${PL.icon("paw")}</span>
              <span class="art-label">${esc(B.name.toUpperCase())}</span>
              <span class="mono-label" id="preview-mono"></span>
            </div>
            <span class="preview-stage__caption" id="preview-caption">Live preview — approximate colour</span>
            <button class="preview-zoom" type="button" id="preview-zoom" aria-label="View a larger preview">View larger preview</button>
          </div>
          <div class="design-gallery" id="design-gallery" hidden></div>
          <div class="preview-total">
            <div>
              <p class="eyebrow">Your build</p>
              <strong id="total">${money(C.bases[0].price)}</strong>
            </div>
            <p class="fine" id="summary-line">Mat · Medium 60 × 40 cm · Sisal · Oat</p>
          </div>
          <div class="qty-row">
            <div class="qty">
              <button data-cq="-1" aria-label="Decrease">${PL.icon("minus")}</button>
              <span id="cqty">1</span>
              <button data-cq="1" aria-label="Increase">${PL.icon("plus")}</button>
            </div>
            <button class="btn btn--ink" style="flex:1" id="custom-add">Add to basket</button>
          </div>
          <p class="fine">Every made-to-order piece is produced to the nearest centimetre. Lead time is 10 business days after proof approval.</p>
        </div>

        <div class="studio__form">
          <div class="studio-block" style="border-top:0;padding-top:0">
            <div class="studio-block__head"><h3>Base</h3><span class="num">01</span></div>
            <div class="opt-list">
              ${C.bases.map(b => `<button class="opt-card ${b.id === state.base ? "is-on" : ""}" data-base="${b.id}"><strong>${b.title}</strong><span>${b.id === "mat" ? "Sisal-friendly, floor-level" : "Woven, lap-sized"}</span><em>from ${money(b.price)}</em></button>`).join("")}
            </div>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Size</h3><span class="num">02</span></div>
            <div class="opt-list" id="size-list"></div>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Weave</h3><span class="num">03</span></div>
            <div class="opt-list">
              ${C.weaves.map(w => `<button class="opt-card ${w.id === state.weave ? "is-on" : ""}" data-weave="${w.id}"><strong>${w.label}</strong><span>${w.note}</span><em>${w.delta ? "+" + money(w.delta) : "Included"}</em></button>`).join("")}
            </div>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Colour</h3><span class="num">04</span></div>
            <div class="swatches" style="gap:14px">
              ${C.colors.map(c => `<button class="swatch ${c.id === state.color ? "is-on" : ""}" style="background:${c.hex};width:36px;height:36px" data-ccolor="${c.id}" title="${c.label}" aria-label="${c.label}"></button>`).join("")}
            </div>
            <p class="fine" id="color-name">Oat · undyed</p>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Pattern</h3><span class="num">05</span></div>
            <div class="opt-list">
              ${C.patterns.map(p => `<button class="opt-card ${p.id === state.pattern ? "is-on" : ""}" data-pattern="${p.id}"><strong>${p.label}</strong><span>${p.id === "plain" ? "No pattern" : "Woven in"}</span><em>${p.delta ? "+" + money(p.delta) : "Included"}</em></button>`).join("")}
            </div>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Personalisation</h3><span class="num">06</span></div>
            ${C.extras.map(x => `
              <label class="check" style="align-items:flex-start;gap:12px;padding:6px 0">
                <input type="checkbox" data-extra="${x.id}" ${state.extras.includes(x.id) ? "checked" : ""}>
                <span style="display:flex;flex-direction:column;gap:1px">
                  <strong style="font-weight:500">${x.label} · ${x.delta > 0 ? "+" + money(x.delta) : "free"}</strong>
                  <span class="fine">${x.note}</span>
                </span>
              </label>`).join("")}
            <label class="field" id="mono-field" hidden><span>Name to embroider (max 25)</span><input id="mono-input" maxlength="25" placeholder="Miso" value="${esc(state.monogram)}"></label>
            <div class="mono-colors" id="mono-colors" hidden>
              <span class="fine">Thread colour</span>
              ${[["#2B2320", "Black"], ["#FBF7F2", "White"], ["#B08D3F", "Gold"]].map((c, i) => `
                <button type="button" class="swatch ${i === 0 ? "is-on" : ""}" data-monocolor="${c[0]}"
                        style="background:${c[0]}" title="${c[1]}" aria-label="${c[1]}"></button>`).join("")}
            </div>
          </div>

          <div class="studio-block">
            <div class="studio-block__head"><h3>Design upload</h3><span class="num">07</span></div>
            <label class="upload">
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/tiff,image/gif,image/bmp,application/pdf,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.tif,.tiff,.gif,.bmp,.pdf" id="design-file">
              ${PL.icon("plus")}
              <strong style="font-weight:500;font-size:13px">Upload a pattern or reference photo</strong>
              <span class="fine">JPG, JPEG, PNG, WebP, AVIF, HEIC, TIFF, GIF or PDF · up to 20 MB · 1200–4000 px on the long side · background removed automatically</span>
            </label>
            <p class="fine" style="margin:-2px 0 4px">
              <strong>File rules:</strong> JPG or JPEG first — that is what every phone and printer handles best. PNG, WebP and AVIF work too, and so do the formats your phone saves by default: iPhone HEIC/HEIF and TIFF, Android WebP/AVIF/GIF. PDFs are attached for the studio to work from. Up to 20 MB. Long side between 1200 and 4000 px: we cut out at 2400 px, so anything larger is trimmed for you, and under 800 px the print comes out soft.
              <br><strong>One thing to know:</strong> an iPhone photo is usually HEIC, and some browsers cannot read that format. If the preview stays empty, share the photo as JPG (on iPhone: Settings → Camera → Formats → Most Compatible) or save it as JPG and upload that.
              <br><strong>For a clean cut-out:</strong> a plain single-colour background, the subject clear of the frame edges, and no large pale areas inside the subject that match the background. A transparent PNG skips the cut-out entirely. If part of the subject is removed, lower <em>Cutout strength</em>; if the background stays, raise it.
            </p>
            <div class="design-tools" id="design-tools" hidden>
              <p class="fine" id="design-status"></p>
              <div id="design-analysis" hidden></div>
              <div id="design-place" hidden>
                <p class="fine" style="margin:12px 0 4px"><strong>Placement on the product</strong> — size and placement on the product</p>
                <label class="field">
                  <span>Size <b id="place-scale-v">100%</b></span>
                  <input type="range" id="place-scale" min="40" max="160" value="100" step="5">
                </label>
                <label class="field">
                  <span>Left / right <b id="place-x-v">0</b></span>
                  <input type="range" id="place-x" min="-100" max="100" value="0" step="5">
                </label>
                <label class="field">
                  <span>Up / down <b id="place-y-v">0</b></span>
                  <input type="range" id="place-y" min="-100" max="100" value="0" step="5">
                </label>
                <label class="field">
                  <span>Rotate <b id="place-rotate-v">0°</b></span>
                  <input type="range" id="place-rotate" min="-180" max="180" value="0" step="5">
                </label>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 6px">
                  <button type="button" class="btn btn--ghost btn--sm" id="place-center">Centre it</button>
                  <button type="button" class="btn btn--ghost btn--sm" id="place-reset">Reset</button>
                </div>
              </div>
              <label class="field">
                <span>Cutout strength <b id="tol-value">42</b></span>
                <input type="range" id="design-tolerance" min="12" max="90" value="42" step="2">
              </label>
              <div style="display:flex;gap:10px;flex-wrap:wrap">
                <button type="button" class="btn btn--ghost btn--sm" id="design-retry">Re-cut</button>
                <button type="button" class="btn btn--ghost btn--sm" id="design-clear">Remove design</button>
              </div>
            </div>
            <label class="field"><span>Notes for the studio</span><textarea id="custom-note" rows="3" placeholder="Any detail we should know — exact dimensions, colour reference, deadline…"></textarea></label>
          </div>

          <div class="studio-block">
            <div class="acc" data-multi="1">
              <div class="acc__item">
                <button class="acc__q">What happens after I order?<span class="sign"></span></button>
                <div class="acc__a"><div>A proof arrives by email within 48 hours. Nothing is cut until you approve it. Production takes 10 business days, then tracked shipping (5–8 days, or 2–3 express).</div></div>
              </div>
              <div class="acc__item">
                <button class="acc__q">Can I return a made-to-order piece?<span class="sign"></span></button>
                <div class="acc__a"><div>Yes — the 30-night scratch test applies. Made-to-order pieces are also covered if the size is wrong on our side. Change-of-mind returns within 30 days, return shipping on us in the US and EU.</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="studio-dock" id="studio-dock" hidden>
        <div class="studio-dock__art" id="studio-dock-art" aria-hidden="true"></div>
        <div class="studio-dock__meta">
          <strong id="studio-dock-total"></strong>
          <span id="studio-dock-sum"></span>
        </div>
        <button class="btn btn--ink btn--sm" type="button" id="studio-dock-view">View</button>
      </div>`;

    const art = $("#preview-art");

    /* ── 手机端：预览不用上下挪 ──────────────────────────────
       ① 吸底小预览条：改配置时随时能看见当前效果 ✅
       ② 点"View larger preview" → 全屏放大看细节 ✅ */
    const dock = $("#studio-dock"), dockArt = $("#studio-dock-art");
    const lb = document.createElement("div");
    lb.className = "preview-lightbox";
    lb.hidden = true;
    lb.innerHTML = '<button class="preview-lightbox__close" type="button" aria-label="Close">✕</button><div class="preview-lightbox__box"></div>';
    document.body.appendChild(lb);
    function openLightbox() {
      const box = lb.querySelector(".preview-lightbox__box");
      box.innerHTML = "";
      const img = $("#preview-img");
      if (img && !img.hidden && img.getAttribute("src")) {
        const el = document.createElement("img");
        el.src = img.getAttribute("src");
        el.alt = "Your product mockup";
        box.appendChild(el);
      } else {
        const clone = art.cloneNode(true);
        clone.id = "";
        box.appendChild(clone);
      }
      lb.hidden = false;
    }
    lb.addEventListener("click", e => {
      if (e.target === lb || (e.target.classList && e.target.classList.contains("preview-lightbox__close"))) lb.hidden = true;
    });
    const zoomBtn = $("#preview-zoom");
    if (zoomBtn) zoomBtn.addEventListener("click", openLightbox);
    const dockView = $("#studio-dock-view");
    if (dockView) dockView.addEventListener("click", openLightbox);

    function renderSizes() {
      $("#size-list").innerHTML = sizeOpts().map(s => `
        <button class="opt-card ${s.id === state.size ? "is-on" : ""}" data-csize="${s.id}">
          <strong>${s.label}</strong><span>${s.note}</span><em>${s.delta ? "+" + money(s.delta) : "Included"}</em>
        </button>`).join("");
    }

    function renderPreview() {
      const c = findColor(state.color);
      art.style.background = c.hex;
      const pawTile = state.pattern === "paw" && PL.mockup && PL.mockup.patternTile
        ? PL.mockup.patternTile("paw", findColor(state.color).hex)
        : "";
      const layers = [];
      /* 图层顺序：pattern 在上、weave 在下；中心爪印是独立的上层元素，不再挖空 pattern */
      if (pawTile) layers.push(`url(${pawTile})`);
      else if (patternCSS[state.pattern] && patternCSS[state.pattern] !== "none") layers.push(patternCSS[state.pattern]);
      if (weaveCSS[state.weave] && weaveCSS[state.weave] !== "none") layers.push(weaveCSS[state.weave]);
      art.style.backgroundImage = layers.length ? layers.join(", ") : "none";
      /* 爪印用无缝贴图平铺（尺寸即贴图原尺寸），其余图案保持自适应 */
      if (pawTile) {
        art.style.backgroundSize = "auto, auto";
        art.style.backgroundPosition = "0 0, 0 0";
      } else {
        art.style.backgroundSize = "auto, auto";
        art.style.backgroundPosition = "0 0, 0 0";
      }
      art.classList.toggle("is-blanket", state.base === "blanket");
      const monoEl = $("#preview-mono");
      if (monoEl) {
        monoEl.textContent = state.monogram ? state.monogram.toUpperCase() : "";
        monoEl.style.color = state.monoColor || "";
      }
      /* 吸底小预览：跟着当前配色/图案走 ✅ */
      if (dock && dockArt) {
        dockArt.style.backgroundColor = art.style.backgroundColor || "#e8dcc8";
        dockArt.style.backgroundImage = art.style.backgroundImage || "none";
        const dt = $("#studio-dock-total"), ds = $("#studio-dock-sum");
        if (dt) dt.textContent = money(price());
        if (ds) ds.textContent = [findSize(state.size).label, findWeave(state.weave).label, c.label].join(" · ");
        dock.hidden = false;
        document.body.classList.add("has-dock");
      }
      $("#color-name").textContent = c.label + (c.delta ? " · colour match +" + money(c.delta) : "");
      $("#total").textContent = money(price());
      $("#summary-line").textContent = [
        C.bases.find(b => b.id === state.base).title,
        findSize(state.size).label + " " + findSize(state.size).note,
        findWeave(state.weave).label,
        c.label,
        findPattern(state.pattern).id !== "plain" ? findPattern(state.pattern).label : null,
        state.extras.includes("giftwrap") ? "Gift wrap & card" : null,
        state.extras.includes("monogram") ? "Embroidered" + (state.monogram ? " " + state.monogram.toUpperCase() : "") + " · " + (monoColorName(state.monoColor)) : null,
        state.extras.includes("rush") ? "Rush production · ships in 4 days" : null
      ].filter(Boolean).join(" · ");
      const mono = $("#mono-field");
      if (mono) mono.hidden = !state.extras.includes("monogram");
      const mc = $("#mono-colors");
      if (mc) mc.hidden = !state.extras.includes("monogram");
      renderMockups();
    }

    /* ---- uploaded design → cutout → product mockup -------------------- */
    function renderMockups() {
      const img = $("#preview-img");
      const gallery = $("#design-gallery");
      const caption = $("#preview-caption");
      const hasGift = state.extras.includes("giftwrap");
      const mockState = Object.assign({}, state, {
        color: findColor(state.color).hex,
        monoColor: state.monoColor,
        place: { scale: state.place.scale / 100, x: state.place.x, y: state.place.y, rotate: state.place.rotate }
      });

      if ((!state.design && !hasGift) || !window.PL.mockup) {
        if (img) img.hidden = true;
        if (art) art.hidden = false;
        if (gallery) { gallery.hidden = true; gallery.innerHTML = ""; }
        if (caption) caption.textContent = "Live preview — approximate colour";
        state.mock = null;
        return;
      }

      /* 产品图（带图案 / 刺绣 / 上传稿） */
      const flat = PL.mockup.compose(mockState, state.design || null, { zoom: 1 });
      const detail = document.createElement("canvas");
      detail.width = 900; detail.height = 1125;
      const dctx = detail.getContext("2d");
      const cw = 900 * 0.7, ch = 1125 * 0.7;
      dctx.drawImage(flat, (900 - cw) / 2, (1125 - ch) / 2 - 70, cw, ch, 0, 0, 900, 1125);

      const views = [
        { id: "flat", src: PL.mockup.exportJpeg(flat, 1200, 1500, 0.92), label: "Product" },
        { id: "detail", src: PL.mockup.exportJpeg(detail, 1200, 1500, 0.92), label: "Detail" }
      ];

      /* 选了 gift wrap → 追加包装、卡片、合集三张效果图 */
      if (hasGift) {
        views.push({ id: "box", src: PL.mockup.exportJpeg(PL.mockup.composeBox(mockState), 1200, 1500, 0.92), label: "Packaging" });
        views.push({ id: "card", src: PL.mockup.exportJpeg(PL.mockup.composeCard(mockState), 1200, 1500, 0.92), label: "Card" });
        views.push({ id: "set", src: PL.mockup.exportJpeg(PL.mockup.composeSet(mockState, flat), 1200, 1500, 0.92), label: "Set" });
      }

      const thumbUrl = PL.mockup.exportJpeg(flat, 600, 750, 0.85);
      state.mock = { flat: views[0].src, detail: views[1].src, thumb: thumbUrl };

      const cur = views.find(v => v.id === state.view) || views[0];
      img.src = cur.src;
      img.hidden = false;
      art.hidden = true;
      gallery.hidden = false;

      const captionMap = {
        flat: state.design
          ? "Your uploaded artwork on the " + (state.base === "blanket" ? "blanket" : "mat")
          : "Your build — " + (state.base === "blanket" ? "blanket" : "mat"),
        detail: "Close-up of weave, pattern and stitching",
        box: "Gift wrap — recycled kraft box with cotton ribbon",
        card: "Handwritten card, tucked inside the box",
        set: "Everything together — product, wrap and card"
      };
      if (caption) caption.textContent = captionMap[cur.id] || "Live preview";

      gallery.innerHTML = views.map(v => `<button type="button" class="design-thumb ${state.view === v.id ? "is-on" : ""}" data-view="${v.id}">
          <img src="${v.src}" alt="${v.label}"><span>${v.label}</span></button>`).join("");
    }

    async function applyDesign(file) {
      if (!file) return;
      /* 体积闸门：超过 20MB 先拦下来，别把手机卡死 ✅ */
      if (file.size > 20 * 1024 * 1024) {
        PL.ui.toast("That file is over 20 MB — please send a smaller JPG.");
        const fi = $("#design-file"); if (fi) fi.value = "";
        return;
      }
      if (!/^image\//.test(file.type)) {
        if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) {
          state.design = null; state.designName = file.name; state.mock = null;
          $("#design-tools").hidden = false;
          $("#design-status").innerHTML = "PDF received · <strong>" + file.name + "</strong> — the studio will send a proof";
          renderMockups();
          PL.ui.toast("PDF attached — we will send a proof within 48 hours");
        } else {
          PL.ui.toast("Please upload an image (JPG, PNG, WebP, AVIF, HEIC) or a PDF.");
        }
        return;
      }
      state.designFile = file;
      state.designName = file.name;
      $("#design-tools").hidden = false;
      $("#design-status").textContent = "Analysing colours (background / subject / text)…";
      try {
        const out = await PL.mockup.process(file, state.tolerance);
        state.design = out.canvas;
        state.analysis = out.analysis || null;
        state.view = "flat";
        const an = state.analysis || {};
        const pxNote = an.source_px
          ? " · <strong>" + an.source_px[0] + " × " + an.source_px[1] + " px</strong>"
            + (an.down_scaled ? " (cut out at " + an.processed_px[0] + " × " + an.processed_px[1] + ")" : "")
            + (an.too_small ? " · this one is small — a sharper photo would print better" : "")
          : "";
        $("#design-status").innerHTML = "Background removed · <strong>" + file.name + "</strong>" + pxNote;
        renderDesignAnalysis(state.analysis);
        const pb = $("#design-place"); if (pb) pb.hidden = false;
        renderMockups();
        PL.ui.toast("Design applied — the original colours are kept");
      } catch (err) {
        console.error(err);
        $("#design-status").textContent = "This browser could not read that file — save it as JPG and upload that.";
        PL.ui.toast("Could not read that file — try JPG");
      }
    }

    /* 展示识别到的背景 / 主体 / 文字色，让用户看得见系统怎么分的 */
    function renderDesignAnalysis(a) {
      const box = $("#design-analysis");
      if (!box) return;
      if (!a || !a.clusters || !a.clusters.length) { box.hidden = true; box.innerHTML = ""; return; }
      box.hidden = false;
      const label = { background: "Background", subject: "Subject", text: "Text" };
      const roleColor = { background: "#e9e2d9", subject: "#4472C4", text: "#b87a6e" };
      const swatches = a.clusters
        .filter(c => c.share >= 0.005)
        .sort((x, y) => y.share - x.share)
        .map(c => `<span class="dswatch" title="${label[c.role] || c.role} · ${(c.share * 100).toFixed(1)}%">
            <i style="background:rgb(${c.rgb.join(",")});border-color:${roleColor[c.role] || "#ccc"}"></i>
            <em>${label[c.role] || c.role}</em><b>${(c.share * 100).toFixed(1)}%</b></span>`)
        .join("");
      const note = a.fallback === "kept-original"
        ? "The background fills almost the whole image, so we could not separate it reliably — the original was kept, uncropped."
        : `Separated: background ${(a.bgShare * 100).toFixed(1)}% ｜ subject ${((a.subjectShare || 0) * 100).toFixed(1)}% ｜ text ${((a.textShare || 0) * 100).toFixed(1)}%`;
      box.innerHTML = `<div class="dswatches">${swatches}</div><p class="fine">${note}</p>`;
    }

    function clearDesign() {
      state.design = null; state.designFile = null; state.designName = ""; state.mock = null; state.analysis = null;
      const f = $("#design-file"); if (f) f.value = "";
      $("#design-tools").hidden = true;
      $("#design-status").textContent = "";
      const box = $("#design-analysis"); if (box) { box.hidden = true; box.innerHTML = ""; }
      const pb = $("#design-place"); if (pb) pb.hidden = true;
      renderMockups();
    }

    renderSizes();
    renderPreview();

    root.addEventListener("click", e => {
      const b = e.target.closest("[data-base]");
      if (b) {
        state.base = b.dataset.base;
        state.size = "m";
        $$("[data-base]").forEach(x => x.classList.toggle("is-on", x === b));
        renderSizes(); renderPreview();
      }
      const s = e.target.closest("[data-csize]");
      if (s) {
        state.size = s.dataset.csize;
        $$("[data-csize]").forEach(x => x.classList.toggle("is-on", x === s));
        renderPreview();
      }
      const w = e.target.closest("[data-weave]");
      if (w) {
        state.weave = w.dataset.weave;
        $$("[data-weave]").forEach(x => x.classList.toggle("is-on", x === w));
        renderPreview();
      }
      const c = e.target.closest("[data-ccolor]");
      if (c) {
        state.color = c.dataset.ccolor;
        $$("[data-ccolor]").forEach(x => x.classList.toggle("is-on", x === c));
        renderPreview();
      }
      const mc = e.target.closest("[data-monocolor]");
      if (mc) {
        state.monoColor = mc.dataset.monocolor;
        $$("[data-monocolor]").forEach(x => x.classList.toggle("is-on", x === mc));
        renderPreview();
      }
      const p = e.target.closest("[data-pattern]");
      if (p) {
        state.pattern = p.dataset.pattern;
        $$("[data-pattern]").forEach(x => x.classList.toggle("is-on", x === p));
        renderPreview();
      }
      const q = e.target.closest("[data-cq]");
      if (q) {
        state.qty = Math.max(1, Math.min(50, state.qty + Number(q.dataset.cq)));
        $("#cqty").textContent = state.qty;
      }
      const view = e.target.closest("[data-view]");
      if (view) { state.view = view.dataset.view; renderMockups(); }
      if (e.target.closest("#design-retry")) {
        if (state.designFile) applyDesign(state.designFile);
      }
      if (e.target.closest("#design-clear")) clearDesign();
      if (e.target.closest("#custom-add")) {
        const size = findSize(state.size), weave = findWeave(state.weave), color = findColor(state.color), pat = findPattern(state.pattern);
        const extras = C.extras.filter(x => state.extras.includes(x.id)).map(x => x.label);
        const summary = [C.bases.find(b => b.id === state.base).title, size.label + " " + size.note, weave.label, color.label, pat.label !== "Plain" ? pat.label : null, ...extras].filter(Boolean).join(" · ");
        S.add({
          key: ["custom", state.base, size.id, state.weave, state.color, state.pattern, state.extras.slice().sort().join("+"), state.monogram, state.designName].join("|"),
          id: "custom-" + state.base,
          title: "Custom " + (state.base === "mat" ? "mat" : "blanket"),
          image: (state.mock && state.mock.thumb) || (state.base === "mat" ? "assets/img/custom-mat.svg" : "assets/img/made-to-order-throw.jpg"),
          price: price(),
          size: size.label + " · " + size.note,
          color: color.label,
          custom: {
            summary, monogram: state.monogram, note: state.note, base: state.base,
            size: size.id, weave: state.weave, color: state.color, pattern: state.pattern,
            extras: state.extras, design: state.designName || null,
            placement: state.design ? { scale: state.place.scale, x: state.place.x, y: state.place.y, rotate: state.place.rotate } : null,
            monoColor: state.extras.includes("monogram") ? state.monoColor : null,
            mockup: state.mock ? state.mock.flat : null
          }
        }, state.qty);
        PL.ui.openCart();
        PL.ui.toast(state.mock ? "Custom build with your artwork added" : "Custom build added — proof in 48 hours");
      }
    });

    root.addEventListener("change", e => {
      const x = e.target.closest("[data-extra]");
      if (x) {
        const id = x.dataset.extra;
        if (x.checked) state.extras.push(id);
        else state.extras = state.extras.filter(v => v !== id);
        renderPreview();
      }
      if (e.target.id === "design-file" && e.target.files[0]) applyDesign(e.target.files[0]);
      if (e.target.id === "design-tolerance") {
        state.tolerance = Number(e.target.value);
        if (state.designFile) applyDesign(state.designFile);
      }
    });

    root.addEventListener("input", e => {
      if (e.target.id === "mono-input") {
        state.monogram = String(e.target.value || "").slice(0, 25);
        renderPreview();
      }
      if (e.target.id === "custom-note") { state.note = e.target.value; }
      if (e.target.id === "design-tolerance") { $("#tol-value").textContent = e.target.value; }
      if (e.target.id && e.target.id.startsWith("place-")) {
        const key = e.target.id.slice(6);
        state.place[key] = Number(e.target.value);
        const unit = { scale: "%", rotate: "°" }[key] || "";
        const v = $("#place-" + key + "-v");
        if (v) v.textContent = e.target.value + unit;
        renderMockups();
      }
    });

    root.addEventListener("click", e => {
      if (e.target.closest("#place-center")) {
        state.place.x = 0; state.place.y = 0;
        $("#place-x").value = 0; $("#place-y").value = 0;
        $("#place-x-v").textContent = "0"; $("#place-y-v").textContent = "0";
        renderMockups();
      }
      if (e.target.closest("#place-reset")) {
        state.place = { scale: 100, x: 0, y: 0, rotate: 0 };
        ["scale", "x", "y", "rotate"].forEach(k => {
          const el = $("#place-" + k); if (el) el.value = state.place[k];
          const v = $("#place-" + k + "-v");
          if (v) v.textContent = state.place[k] + ({ scale: "%", rotate: "°" }[k] || "");
        });
        renderMockups();
      }
    });

    PL._reprice = () => location.reload();
  };

  /* ===================================================================== CART */
  PL.pages.cart = function () {
    const root = $("#cart-root");
    if (!root) return;

    function render() {
      const items = S.cart();
      const d = S.discount();
      const t = S.totals("standard");
      const remaining = S.freeShipRemaining();

      root.innerHTML = `
        <div class="page-head">
          <div class="container">
            <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Basket</span></div>
            <h1>Your basket</h1>
            <p class="lede">${items.length ? `${S.count()} piece${S.count() > 1 ? "s" : ""} reserved for 60 minutes.` : "Nothing in here yet — the sofa is still at risk."}</p>
          </div>
        </div>

        ${items.length ? `
        <div class="container cart-page">
          <div>
            <div class="ship-bar" style="padding:0 0 18px">
              ${remaining > 0
                ? `<p class="ship-bar__msg">${money(remaining)} away from free tracked shipping</p><div class="ship-bar__track"><span style="width:${Math.min(100, Math.round((1 - remaining / B.freeShipping) * 100))}%"></span></div>`
                : `<p class="ship-bar__msg is-win">${PL.icon("check")} Free tracked shipping unlocked</p><div class="ship-bar__track"><span style="width:100%"></span></div>`}
            </div>

            <div class="cart-table">
              ${items.map(l => `
                <div class="cart-row">
                  <a class="cart-row__img" href="product.html?id=${l.id}"><img src="${l.image}" alt="${esc(l.title)}"></a>
                  <div class="cart-row__body">
                    <h3><a href="product.html?id=${l.id}">${esc(l.title)}</a></h3>
                    <p class="fine">${esc([l.color, l.size].filter(Boolean).join(" · "))}</p>
                    ${l.custom ? `<p class="fine">${esc(l.custom.summary)}</p>` : ""}
                    ${l.custom && l.custom.note ? `<p class="fine">Note: ${esc(l.custom.note)}</p>` : ""}
                    <div class="stepper" style="margin-top:8px">
                      <button data-cqty="${l.key}:-1" aria-label="Decrease">${PL.icon("minus")}</button>
                      <span>${l.qty}</span>
                      <button data-cqty="${l.key}:1" aria-label="Increase">${PL.icon("plus")}</button>
                    </div>
                  </div>
                  <div class="cart-row__end">
                    <span class="price">${money(l.price * l.qty)}</span>
                    <button class="link-quiet" data-crm="${l.key}">Remove</button>
                  </div>
                </div>`).join("")}
            </div>

            <div class="upsell-strip" style="margin-top:24px">
              <p class="eyebrow">Add before you check out</p>
              ${PL.products.filter(p => p.stock && !items.some(i => i.id === p.id)).slice(0, 2).map(p => `
                <div class="upsell-strip__row">
                  <img src="${p.images[0]}" alt="">
                  <div style="flex:1"><strong style="font-size:13px;font-weight:500">${esc(p.title)}</strong><p class="fine">${esc(p.subtitle)} · ${money(p.price)}</p></div>
                  <button class="btn btn--ghost btn--sm" data-cquick="${p.id}">Add</button>
                </div>`).join("")}
            </div>

            <label class="gift-note field" style="margin-top:22px">
              <span>Gift note (optional)</span>
              <textarea rows="2" placeholder="We pack it by hand — no prices in the box."></textarea>
            </label>

            <div style="display:flex;justify-content:space-between;margin-top:22px;gap:16px;flex-wrap:wrap">
              <a class="link-arrow" href="shop.html">${PL.icon("arrow")} Continue shopping</a>
              <span class="fine">Prices include duties for EU, UK, CA and AU.</span>
            </div>
          </div>

          <aside class="summary">
            <h3>Order summary</h3>
            <div class="summary__row"><span>Subtotal</span><strong>${money(t.subtotal)}</strong></div>
            ${d.amount ? `<div class="summary__row is-disc"><span>${d.code}</span><strong>−${money(d.amount)}</strong></div>` : ""}
            <div class="summary__row"><span>Shipping</span><span>${t.shipping ? money(t.shipping) : "Free"}</span></div>
            <div class="summary__row"><span>Estimated tax</span><span>${money(t.tax)}</span></div>
            <div class="summary__row is-total"><span>Total</span><strong>${money(t.total)}</strong></div>

            <form class="code-form" id="code-form">
              <input placeholder="Discount code" id="code-input" aria-label="Discount code">
              <button class="btn btn--ghost btn--sm" type="submit">Apply</button>
            </form>
            ${d.code ? `<p class="fine">${esc(d.label)} — <button class="link-quiet" id="remove-code">remove</button></p>` : `<p class="promo-note">${PL.icon("paw")} Try WELCOME10 for 10% off your first order.</p>`}

            <a class="btn btn--ink btn--full" href="checkout.html">Checkout ${PL.icon("arrow")}</a>
            <div class="secure">${PL.icon("lock")} Secure checkout · TLS 1.3</div>
          </aside>
        </div>` : `
        <div class="container" style="padding-block:60px 100px">
          <div class="cart-empty">
            <span class="cart-empty__mark">${PL.icon("bag")}</span>
            <h3>Your basket is empty.</h3>
            <p class="muted">Start with the mat that saves sofas, or a blanket that gets stolen.</p>
            <a class="btn btn--ink" href="shop.html">Shop all pieces ${PL.icon("arrow")}</a>
          </div>
        </div>`}`;
    }

    root.addEventListener("click", e => {
      const q = e.target.closest("[data-cqty]");
      if (q) {
        const [key, d] = q.dataset.cqty.split(":");
        const line = S.cart().find(l => l.key === key);
        if (line) { S.setQty(key, line.qty + Number(d)); render(); }
      }
      const rm = e.target.closest("[data-crm]");
      if (rm) { S.remove(rm.dataset.crm); PL.ui.toast("Removed from basket"); render(); }
      if (e.target.closest("#remove-code")) { S.removeCode(); render(); }
      const quick = e.target.closest("[data-cquick]");
      if (quick) { PL.ui.quickAdd(quick.dataset.cquick); }
    });

    root.addEventListener("submit", e => {
      if (!e.target.matches("#code-form")) return;
      e.preventDefault();
      const input = $("#code-input");
      const res = S.applyCode(input.value);
      PL.ui.toast(res.message);
      if (res.ok) { render(); askMemberSignup(res.code); }   /* 拿了优惠码 → 邀请注册会员 ✅ ✅ */
    });

    document.addEventListener("pl:change", render);
    render();
    PL._reprice = render;
    /* 购物车里已经有优惠码 ✅ ✅（本次会话刚应用 ✅ ✅ 或之前就留着 ✅ ✅）
       → 也邀请注册会员 ✅ ✅ */
    setTimeout(() => {
      const d = S.discount && S.discount();
      if (d && d.code) askMemberSignup(d.code);
    }, 900);
  };

  /* 用了优惠码 → 邀请注册会员 ✅ ✅（拿过折扣的人最可能成为常客 ✅ ✅）
     不强制 ✅ ✅：可以关掉继续结账 ✅ ✅ */
  function askMemberSignup(code) {
    if (!code) return;
    if (S.user && S.user()) return;              /* 已登录就不用问了 ✅ ✅ */
    if (sessionStorage.getItem("pl_member_prompted")) return;   /* 本次会话只问一次 ✅ ✅ */
    sessionStorage.setItem("pl_member_prompted", "1");
    const dlg = document.createElement("div");
    dlg.className = "member-prompt";
    dlg.innerHTML = `
      <div class="member-prompt__box">
        <button class="member-prompt__close" type="button" aria-label="Close">✕</button>
        <p class="eyebrow">Your code ${esc(code)} is applied ✅</p>
        <h3>Save it to your account — and your next order is faster.</h3>
        <p class="fine">Create a free PawLoom account and we keep your codes, orders and your pet's details together. You can close this and check out as usual.</p>
        <div class="field" style="margin-top:12px"><span>Email</span><input id="mp-email" type="email" placeholder="you@example.com"></div>
        <div class="field" style="margin-top:10px"><span>Password</span><input id="mp-pw" type="password" placeholder="At least 6 characters"></div>
        <div class="field" style="margin-top:10px"><span>Nickname</span><input id="mp-nick" placeholder="What should we call you?" maxlength="40"></div>
        <div class="row-edit" style="margin-top:14px">
          <button class="btn btn--ink" type="button" id="mp-go">Create my account</button>
          <button class="btn btn--ghost" type="button" id="mp-skip">Continue without</button>
        </div>
        <p class="fine" id="mp-msg" style="margin-top:8px"></p>
      </div>`;
    document.body.appendChild(dlg);
    const close = () => dlg.remove();
    dlg.querySelector(".member-prompt__close").addEventListener("click", close);
    dlg.querySelector("#mp-skip").addEventListener("click", close);
    dlg.querySelector("#mp-go").addEventListener("click", async () => {
      const em = dlg.querySelector("#mp-email").value.trim();
      const pw = dlg.querySelector("#mp-pw").value;
      const nk = dlg.querySelector("#mp-nick").value.trim();
      const msg = dlg.querySelector("#mp-msg");
      if (!em || pw.length < 6) { msg.textContent = "Email and a password of 6+ characters please ✅"; return; }
      msg.textContent = "Creating your account…";
      try {
        await S.loginReal(em, pw, nk, null, true);
        msg.textContent = "Done ✅ — your account is ready.";
        PL.ui.toast("Account created ✅ Your details are saved with this order.");
        setTimeout(close, 900);
      } catch (err) {
        msg.textContent = (err && err.message) || "Could not create the account ✅";
      }
    });
  }

  /* ================================================================= CHECKOUT */
  PL.pages.checkout = function () {
    const root = $("#checkout-root");
    /* 卡通道开关 ✅ ✅：关着就不渲染卡表单 ✅ ✅（避免假"已付款"订单 ✅ ❗）*/
    const cardEnabled = !!(PL.payments && PL.payments.card && PL.payments.card.enabled);
    if (!root) return;

    const countryOptions = PL.countries.map(c => `<option${c === "United States" ? " selected" : ""}>${c}</option>`).join("");
    let method = "standard";

    if (!S.cart().length) {
      root.innerHTML = `
        <div class="container" style="padding-block:80px 120px">
          <div class="cart-empty">
            <span class="cart-empty__mark">${PL.icon("bag")}</span>
            <h3>Nothing to check out yet.</h3>
            <p class="muted">Add a piece to the basket and come back — we will hold your place.</p>
            <a class="btn btn--ink" href="shop.html">Shop all pieces ${PL.icon("arrow")}</a>
          </div>
        </div>`;
      return;
    }


    /* 登录状态下：联系信息自动带出账户邮箱/姓名，不用再填 */
    function prefillAccount() {
      const user = S.user();
      const f = $("#checkout-form");
      if (!user || !f) return;
      const em = f.querySelector('[name="email"]');
      if (em && !em.value) {
        em.value = user.email;
        em.readOnly = true;
        em.style.background = "var(--cream)";
      }
      const hint = $("#contact-hint");
      if (hint) hint.innerHTML = `Signed in: <strong>${esc(user.email)}</strong> · <a href="account.html">Switch account</a>`;
      /* 会员称呼：第一行用标题字号，第二行用 COUNTRY / REGION 标签字号 */
      const nick = user.nickname || "";      /* 只认昵称，不用邮箱派生的名字 */
      if (nick) {
        const greet = $("#contact-greet");
        const step = $("#contact-step");
        if (greet) { greet.textContent = "Hey，" + nick + "！"; greet.hidden = false; }
        if (step) { step.textContent = "Only one step to finish your order！"; step.hidden = false; }
      }
      const lock = $("#email-locked");
      if (lock) lock.hidden = !(em && em.readOnly);
      const un = $("#unlock-email");
      if (un) un.addEventListener("click", () => {
        em.readOnly = false;
        em.style.background = "";
        em.focus();
        lock.hidden = true;
      });
      /* 姓名不自动填：收件人姓名由客户自己输入 */
    }

    function renderAside() {
      const t = S.totals(method);
      const d = S.discount();
      const el = $("#aside-summary");
      if (!el) return;
      el.innerHTML = `
        ${S.cart().map(l => `
          <div class="summary-line">
            <img src="${l.image}" alt="">
            <div class="summary-line__body">
              <strong style="font-weight:500">${esc(l.title)}</strong>
              <span>${esc([l.color, l.size].filter(Boolean).join(" · "))}${l.qty > 1 ? " × " + l.qty : ""}</span>
              ${l.custom ? `<span>${esc(l.custom.summary)}</span>` : ""}
            </div>
            <span class="price">${money(l.price * l.qty)}</span>
          </div>`).join("")}
        <div style="border-top:1px solid var(--line);margin:10px 0"></div>
        <form class="code-form" id="checkout-code-form">
          <input placeholder="Discount code" id="checkout-code" aria-label="Discount code">
          <button class="btn btn--ghost btn--sm" type="submit">Apply</button>
        </form>
        ${d.code ? `<p class="fine">${esc(d.code)} — ${esc(d.label)} <button class="link-quiet" id="checkout-remove-code">remove</button></p>` : ""}
        <div class="summary__row"><span>Subtotal</span><strong>${money(t.subtotal)}</strong></div>
        ${d.amount ? `<div class="summary__row is-disc"><span>Discount</span><strong>−${money(d.amount)}</strong></div>` : ""}
        <div class="summary__row"><span>Shipping</span><span>${t.shipping ? money(t.shipping) : "Free"}</span></div>
        <div class="summary__row"><span>Estimated tax</span><span>${money(t.tax)}</span></div>
        <div class="summary__row is-total"><span>Total</span><strong>${money(t.total)}</strong></div>
        <p class="fine">Duties and import taxes included for EU, UK, Canada and Australia.</p>
        <div class="secure">${PL.icon("lock")} Encrypted checkout · demo mode, no card is charged</div>`;
    }

    root.innerHTML = `
      <div class="checkout-head">
        <div class="container">
          <a class="brand" href="index.html"><span class="brand__mark">${PL.icon("paw")}</span><span class="brand__word">${B.name}</span></a>
          <div class="checkout-steps">
            <span class="is-on">Basket</span><i></i><span class="is-on">Details</span><i></i><span>Payment</span>
          </div>
          <span class="fine">${S.count()} item${S.count() > 1 ? "s" : ""} · ${money(S.totals(method).total)}</span>
        </div>
      </div>
      <div class="checkout">
        <div class="checkout__main">
          <form id="checkout-form" novalidate>
            <p class="fine form-legend"><span class="req">*</span> Required — everything else is optional.</p>
            <div class="checkout-block">
              <h2>Express checkout</h2>
              <div class="express">
                <button type="button" data-wallet="Apple Pay">${PL.icon("paw")} Pay</button>
                <button type="button" data-wallet="Google Pay">G Pay</button>
                <button type="button" data-wallet="PayPal">PayPal</button>
              </div>
              <div class="or">or pay by card</div>
            </div>

            <div class="checkout-block">
              <h2>Contact <span class="fine" id="contact-hint">Already have an account? <a href="account.html">Log in</a></span></h2>
              <p class="checkout__greet" id="contact-greet" hidden></p>
              <p class="checkout__step" id="contact-step" hidden></p>
              <label class="field"><span><span class="req">*</span>Email</span><input type="email" name="email" id="email" required placeholder="you@example.com" autocomplete="email"></label>
              <p class="fine" id="email-locked" hidden style="margin-top:6px">Using your account email <button type="button" class="link-quiet" id="unlock-email" style="text-decoration:underline">Use a different email</button></p>
              <label class="check"><input type="checkbox" name="news" checked><span>Email me with news and offers</span></label>
            </div>

            <div class="checkout-block">
              <h2>Delivery</h2>
              <label class="field"><span>Country / region</span><select name="country" id="country">${countryOptions}</select></label>
              <div class="field-row">
                <label class="field"><span><span class="req">*</span>First name</span><input name="first" required autocomplete="given-name"></label>
                <label class="field"><span><span class="req">*</span>Last name</span><input name="last" required autocomplete="family-name"></label>
              </div>
              <label class="field"><span><span class="req">*</span>Address</span><input name="address" required placeholder="Street and number" autocomplete="address-line1"></label>
              <label class="field"><span>Apartment, suite, etc. (optional)</span><input name="address2" autocomplete="address-line2"></label>
              <div class="field-row">
                <label class="field"><span><span class="req">*</span>City</span><input name="city" required autocomplete="address-level2"></label>
                <label class="field"><span><span class="req">*</span>State / territory</span><input name="state" required autocomplete="address-level1"></label>
              </div>
              <div class="field-row">
                <label class="field"><span><span class="req">*</span>Postcode</span><input name="zip" required autocomplete="postal-code"></label>
                <label class="field"><span>Phone (optional)</span><input name="phone" autocomplete="tel"></label>
              </div>
              <div class="field-row">
                <label class="field"><span>Company (optional)</span><input name="company" autocomplete="organization"></label>
                <label class="field"><span>Tax / VAT no. (optional)</span><input name="vat" placeholder="EU business orders" autocomplete="off"></label>
              </div>
              <label class="check"><input type="checkbox" name="save"><span>Save this information for next time</span></label>
              <label class="check"><input type="checkbox" name="news" checked><span>Email me studio news and restock dates</span></label>
              <label class="field"><span>Delivery note (optional)</span><textarea name="note" rows="2" placeholder="Leave with the concierge, gift message, anything useful…"></textarea></label>
            </div>

            <div class="checkout-block">
              <h2>Shipping method</h2>
              <div id="methods">
                ${PL.shippingMethods.map(m => {
                  const free = m.id === "standard" && S.subtotal() - S.discount().amount >= B.freeShipping;
                  return `<label class="method">
                    <input type="radio" name="method" value="${m.id}" ${m.id === method ? "checked" : ""}>
                    <span class="method__body">
                      <strong>${m.label} — ${free || !m.price ? "Free" : money(m.price)}</strong>
                      <span>${m.eta}</span>
                    </span>
                  </label>`;
                }).join("")}
              </div>
            </div>

            <div class="checkout-block">
              <h2>Payment <span class="fine">${PL.icon("lock")}</span></h2>
              <div class="pay-panel">
                <div class="pay-panel__head">
                  <strong>PayPal</strong>
                  <span class="pp-badge">${PL.brand && PL.brand.paypal && PL.brand.paypal.mode === "live" ? "Secure" : "Sandbox"}</span>
                </div>
                ${new URLSearchParams(location.search).has("ppsetup") ? `
                <div class="pp-setup">
                  <p class="eyebrow">Sandbox setup</p>
                  <p class="fine">Sign in at developer.paypal.com with your normal PayPal account → Apps &amp; Credentials → Sandbox → your app. Paste the Client ID here; it stays in this browser and the buttons reload.</p>
                  <div class="pp-setup__row">
                    <input id="pp-client-input" placeholder="AXxxxxxxxxxxxxxxxx" value="${(localStorage.getItem("pl_pp_client") || "").replace(/"/g, "")}">
                    <button type="button" class="btn btn--ghost btn--sm" id="pp-client-save">Save &amp; reload</button>
                  </div>
                </div>` : ""}
                <div id="paypal-buttons" class="pp-buttons"></div>
                <p class="fine" id="pp-note">${PL.brand && PL.brand.paypal && PL.brand.paypal.mode === "live" ? "Pay securely with PayPal." : "Test mode — no real money moves."}</p>
                <p class="pp-diag" id="pp-diag" hidden></p>
              </div>
              ${(() => {
                const fb = PL.checkoutFallback;
                if (!fb || !fb.enabled) return "";
                const mailto = "mailto:" + fb.email + "?subject=" + encodeURIComponent("PawLoom — please send me a payment link");
                return `<div class="pay-fallback">
                  <h4>${esc(fb.heading)}</h4>
                  <p class="fine">${esc(fb.body)}</p>
                  <div class="pay-fallback__row">
                    <div class="pay-fallback__acts">
                      <a class="btn btn--ink btn--sm" href="${mailto}" data-fallback-mail>Email us a payment link</a>
                      ${fb.note ? `<p class="fine">${esc(fb.note)}</p>` : ""}
                    </div>
                  </div>
                </div>`;
              })()}
              <div class="or">or pay by card (test mode)</div>
              <label class="field"><span><span class="req">*</span>Card number</span><input name="card" id="card" inputmode="numeric" placeholder="4242 4242 4242 4242" required maxlength="19"></label>
              <div class="field-row">
                <label class="field"><span><span class="req">*</span>Expiry</span><input name="exp" id="exp" placeholder="MM / YY" required maxlength="7"></label>
                <label class="field"><span><span class="req">*</span>Security code</span><input name="cvc" id="cvc" inputmode="numeric" placeholder="123" required maxlength="4"></label>
              </div>
              <label class="field"><span><span class="req">*</span>Name on card</span><input name="cardname" required autocomplete="cc-name"></label>
              <label class="check"><input type="checkbox" name="billing" id="billing"><span><span class="req">*</span>Billing address same as delivery</span></label>
            </div>

            <div class="checkout-block" style="border-top:1px solid var(--line);padding-top:22px">
              <label class="check"><input type="checkbox" name="terms" id="terms" required><span><span class="req">*</span>I agree to the <a href="policies.html?doc=terms" target="_blank" style="text-decoration:underline">terms</a> and <a href="policies.html?doc=returns" target="_blank" style="text-decoration:underline">refund policy</a>.</span></label>
              <p class="fine" id="pay-gate" style="margin-top:4px"></p>
              ${cardEnabled
                ? `<button class="btn btn--ink btn--full btn--lg" type="submit" id="pay-card" disabled>Pay by card — ${money(S.totals(method).total)} ${PL.icon("arrow")}</button>`
                : `<button class="btn btn--ink btn--full btn--lg" type="button" id="pay-card-hint" disabled>Pay ${money(S.totals(method).total)} with PayPal ${PL.icon("arrow")}</button>
                   <p class="fine" style="margin-top:8px;text-align:center">Tap the PayPal button above to open the secure PayPal window.</p>`}
              <a class="link-quiet" href="cart.html" style="text-align:center">Return to basket</a>
            </div>
          </form>
        </div>

        <aside class="checkout__aside">
          <div class="summary" id="aside-summary"></div>
        </aside>
      </div>`;

    renderAside();
    prefillAccount();

    /* 备用收款码：图片没有就整块藏掉 ✅（不留破图 ✅） */
    root.querySelectorAll(".pay-fallback__qr img").forEach(img => {
      const hide = () => { const f = img.closest(".pay-fallback__qr"); if (f) f.remove(); };
      if (img.complete && !img.naturalWidth) hide();
      img.addEventListener("error", hide);
    });
    /* 点"Email us a payment link" → 带上购物车内容 ✅ */
    root.querySelectorAll("[data-fallback-mail]").forEach(a => {
      a.addEventListener("click", e => {
        e.preventDefault();
        if (PL.ui && PL.ui.requestPaymentLink) PL.ui.requestPaymentLink();
      });
    });

    /* 付款闸门：两个勾选框（账单地址同配送地址 + 同意条款）都勾上才能付款 */
    function payGate() {
      const b = $("#billing"), t = $("#terms"), btn = $("#pay-card") || $("#pay-card-hint"), hint = $("#pay-gate");
      const ok = !!(b && b.checked) && !!(t && t.checked);
      if (btn) {
        btn.disabled = !ok;
        btn.style.opacity = ok ? "" : ".45";
        btn.style.cursor = ok ? "" : "not-allowed";
      }
      if (hint) {
        hint.innerHTML = ok
          ? '<span style="color:#43705f">✓ Confirmed — you can pay now</span>'
          : "Please tick both before paying: ① Billing address same as delivery ② I agree to the terms and refund policy";
      }
      PL.paypal && PL.paypal.setGate && PL.paypal.setGate(ok);
      /* 卡通道关闭时，这个按钮不是"付款"，而是"去上面用 PayPal 付" ✅ ✅ */
      const hintBtn = $("#pay-card-hint");
      if (hintBtn) {
        hintBtn.disabled = !ok;
        hintBtn.style.opacity = ok ? "" : ".45";
        hintBtn.style.cursor = ok ? "pointer" : "not-allowed";
        if (ok && !hintBtn.dataset.bound) {
          hintBtn.dataset.bound = "1";
          hintBtn.addEventListener("click", () => {
            const pp = document.querySelector("#paypal-buttons");
            if (pp) pp.scrollIntoView({ block: "center", behavior: "smooth" });
          });
        }
      }
      return ok;
    }
    ["billing", "terms"].forEach(id => {
      const el = $("#" + id);
      if (el) el.addEventListener("change", payGate);
    });
    payGate();

    /* ---------------- PayPal sandbox ------------------------------------ */
    const setPayLabel = () => {
      const b = $(".checkout__main button[type=submit]");
      if (b) b.innerHTML = `Pay by card — ${money(S.totals(method).total)} ${PL.icon("arrow")}`;
    };

    function formEl() { return document.getElementById("checkout-form"); }

    function validContact() {
      const f = formEl();
      if (!f) return false;
      const names = ["email", "first", "last", "address", "city", "state", "zip", "terms"];
      let ok = true, first = null;
      names.forEach(n => {
        const el = f.elements[n];
        if (!el) return;
        const val = el.type === "checkbox" ? el.checked : String(el.value).trim();
        const wrap = el.closest(".field, .check");
        if (!val) { ok = false; wrap && wrap.classList.add("is-error"); first = first || el; }
        else wrap && wrap.classList.remove("is-error");
      });
      const email = f.elements.email ? f.elements.email.value : "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { ok = false; first = first || f.elements.email; }
      if (!ok && first) { try { first.focus(); } catch (e) {} }
      return ok;
    }

    function payPayload(payment, extra) {
      const f = formEl();
      return Object.assign({
        email: f.elements.email.value,
        name: f.elements.first.value + " " + f.elements.last.value,
        address: {
          line1: f.elements.address.value,
          line2: f.elements.address2.value,
          city: f.elements.city.value,
          state: f.elements.state.value,
          zip: f.elements.zip.value,
          country: f.elements.country.value
        },
        shippingMethod: method,
        note: f.elements.note.value,
        payment
      }, extra || {});
    }

    function mountPayPal() {
      const host = document.getElementById("paypal-buttons");
      if (!host || !PL.paypal) return;
      if (PL.paypal.state.buttons && PL.paypal.state.buttons.close) {
        try { PL.paypal.state.buttons.close(); } catch (e) {}
      }
      PL.paypal.mount(host, {
        total: S.totals(method).total,
        currency: "USD",
        validate: validContact,
        onPaid: async (details, captureId) => {
          const payload = payPayload("PayPal · " + captureId);
          /* PayPal 付款人邮箱只在表单没填邮箱时才用；
             否则客户填的联系邮箱/会员邮箱优先（账单要发到客户那里）。*/
          if (details && details.payer && details.payer.email_address && !payload.email) {
            payload.email = details.payer.email_address;
          }
          payload.paypal = {
            orderId: details && details.id,
            status: details && details.status,
            captureId,
            payerId: details && details.payer && details.payer.payer_id
          };
          /* 扣款成功 → 付款状态直接落"已付款"，后台收集到的才是真实状态 */
          payload.payment_status = "paid";
          payload.payment_reference = captureId || (details && details.id) || "";
          payload.paid_at = new Date().toISOString();
          const order = S.placeOrder(payload);
          /* 关键：订单必须先发出去再跳转。
             之前是 placeOrder 后立刻 location.href，keepalive 请求常在跳转时被掐掉，
             结果客户看到"支付成功"、后台却没有订单（本地队列也来不及补发）。
             这里最多等 8 秒把订单发出去，超时也照常跳转（队列会继续补发）。*/
          try {
            await Promise.race([
              S.submitPromise(),                       /* 等这一单真的发出去 */
              PL.api.flushQueue(),
              new Promise(res => setTimeout(res, 8000))
            ]);
          } catch (e) { /* 发不出去也要放客户走，队列里有备份 */ }
          /* 把邮箱也带上 ✅ ✅：换浏览器打开感谢页时才能从服务器取到这单 ✅ ✅ */
      location.href = "thank-you.html?order=" + encodeURIComponent(order.number) +
        "&email=" + encodeURIComponent(order.email || payload.email || (S.user() && S.user().email) || "");
        },
        onError: msg => PL.ui.toast("PayPal: " + msg)
      });
    }

    let ppTimer = null;
    function schedulePayPal() {
      clearTimeout(ppTimer);
      ppTimer = setTimeout(mountPayPal, 150);   // coalesce rapid total/method changes
    }

    mountPayPal();
    /* 进结账页时若已有优惠码 ✅ ✅ → 也邀请注册会员 ✅ ✅（要付款的那一刻 ✅ ✅）*/
    setTimeout(() => {
      const dd = S.discount && S.discount();
      if (dd && dd.code) askMemberSignup(dd.code);
    }, 1200);
    PL._reprice = () => { renderAside(); setPayLabel(); schedulePayPal(); };
    /* 支付诊断：出问题时能直接看出卡在哪一步 */
    if (PL.paypal && PL.paypal.paintDiag) setTimeout(() => PL.paypal.paintDiag(), 400);

    /* coming back from PayPal via the browser's back/forward cache */
    window.addEventListener("pageshow", e => { if (e.persisted) schedulePayPal(); });

    /* clear validation marks as soon as the visitor types */
    root.addEventListener("input", e => {
      const wrap = e.target.closest(".field, .check");
      if (wrap) wrap.classList.remove("is-error");
    });

    root.addEventListener("change", e => {
      if (e.target.matches('input[name="method"]')) {
        method = e.target.value;
        renderAside();
        setPayLabel();
        schedulePayPal();
      }
    });

    root.addEventListener("submit", e => {
      if (e.target.matches("#checkout-code-form")) {
        e.preventDefault();
        const res = S.applyCode($("#checkout-code").value);
        PL.ui.toast(res.message);
        renderAside();
        if (res.ok) askMemberSignup(res.code);   /* 结账时用了优惠码 → 邀请注册会员 ✅ ✅ */
        return;
      }
      if (!e.target.matches("#checkout-form")) return;
      e.preventDefault();
      if (!cardEnabled) {
        /* 没有真实卡通道时不许凭空生成"已付款"订单 ✅ ✅
           （假卡通道会做出"显示已付款、实际没收到钱"的单 ✅ ❗）*/
        const pp = document.querySelector("#paypal-buttons");
        if (pp) pp.scrollIntoView({ block: "center", behavior: "smooth" });
        PL.ui.toast("Use the PayPal button above to pay ✅");
        return;
      }
      const f = e.target;
      const required = cardEnabled
        ? ["email", "first", "last", "address", "city", "state", "zip", "card", "exp", "cvc", "cardname", "terms"]
        : ["email", "first", "last", "address", "city", "state", "zip", "terms"];
      let bad = null;
      required.forEach(n => {
        const el = f.elements[n];
        if (!el) return;
        const val = el.type === "checkbox" ? el.checked : String(el.value).trim();
        if (!val) { el.closest(".field, .check")?.classList.add("is-error"); if (!bad) bad = el; }
        else el.closest(".field, .check")?.classList.remove("is-error");
      });
      if (bad) {
        bad.focus();
        PL.ui.toast("Please complete the highlighted fields.");
        return;
      }
      const email = f.elements.email.value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { f.elements.email.focus(); PL.ui.toast("That email does not look right."); return; }
      if (!payGate()) { PL.ui.toast("Please tick both confirmations before paying."); (f.elements.billing && !f.elements.billing.checked ? f.elements.billing : f.elements.terms).focus(); return; }
      if (String(f.elements.card.value).replace(/\s/g, "").length < 15) { f.elements.card.focus(); PL.ui.toast("Enter a 16-digit card number (demo: 4242 4242 4242 4242)."); return; }

      const order = S.placeOrder({
        email,
        name: f.elements.first.value + " " + f.elements.last.value,
        phone: f.elements.phone ? f.elements.phone.value.trim() : "",
        company: f.elements.company ? f.elements.company.value.trim() : "",
        vat_number: f.elements.vat ? f.elements.vat.value.trim() : "",
        marketing_opt_in: !!(f.elements.news && f.elements.news.checked),
        terms_version: "2026-01",
        address: {
          line1: f.elements.address.value,
          line2: f.elements.address2.value,
          city: f.elements.city.value,
          state: f.elements.state.value,
          zip: f.elements.zip.value,
          country: f.elements.country.value
        },
        shippingMethod: method,
        note: f.elements.note.value,
        payment: "card ending " + String(f.elements.card.value).replace(/\s/g, "").slice(-4),
        payment_status: "paid",
        payment_reference: "card ending " + String(f.elements.card.value).replace(/\s/g, "").slice(-4),
        paid_at: new Date().toISOString()
      });
      /* 把邮箱也带上 ✅ ✅：换浏览器打开感谢页时才能从服务器取到这单 ✅ ✅ */
      location.href = "thank-you.html?order=" + encodeURIComponent(order.number) +
        "&email=" + encodeURIComponent(order.email || payload.email || (S.user() && S.user().email) || "");
    });

    root.addEventListener("click", e => {
      const w = e.target.closest("[data-wallet]");
      if (w) {
        if (w.dataset.wallet === "PayPal") {
          const panel = document.querySelector(".pay-panel");
          if (panel) panel.scrollIntoView({ behavior: "smooth", block: "center" });
          PL.ui.toast("Use the PayPal sandbox button below.");
        } else {
          PL.ui.toast(w.dataset.wallet + " is not connected — use PayPal or the card form below.");
        }
      }
      if (e.target.closest("#checkout-remove-code")) { S.removeCode(); renderAside(); }
      if (e.target.closest("#pp-client-save")) {
        const v = (document.getElementById("pp-client-input").value || "").trim();
        try {
          if (v) localStorage.setItem("pl_pp_client", v);
          else localStorage.removeItem("pl_pp_client");
        } catch (err) {}
        location.href = location.pathname + "?ppsetup=1";
      }
    });

    // card input formatting
    document.addEventListener("input", e => {
      if (e.target.id === "card") {
        let v = e.target.value.replace(/\D/g, "").slice(0, 16);
        e.target.value = v.replace(/(.{4})/g, "$1 ").trim();
      }
      if (e.target.id === "exp") {
        let v = e.target.value.replace(/\D/g, "").slice(0, 4);
        e.target.value = v.length > 2 ? v.slice(0, 2) + " / " + v.slice(2) : v;
      }
      if (e.target.id === "cvc") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4);
    });
  };

  /* ================================================================ THANK YOU */
  /* 订单同步状态：确认服务器已收到这��订单（收不到就持续提示并重试） */
  async function watchOrderSync(order) {
    const el = document.getElementById("sync-status");
    if (!el || !order || !PL.api || !PL.api.lookupOrder) return;
    let tries = 0;
    const check = async () => {
      tries += 1;
      try {
        const r = await PL.api.lookupOrder(order.number, order.email);
        if (r && r.ok) {
          el.innerHTML = "<span style='color:#43705f'>✓ ✓ Received by our order system</span>";
          el.dataset.state = "ok";
          return;
        }
      } catch (e) { /* 忽略 */ }
      if (tries < 12) {
        el.innerHTML = "Syncing to our order system… (keep this page open — we will retry automatically)";
        el.dataset.state = "pending";
        /* 没到服务器就立刻再推一次（队列 + 直发都试），
           免得客户干等两分钟还不知道结果 */
        if (tries === 1 && PL.api.resendOrder) {
          try { await PL.api.resendOrder(order); } catch (e) { /* 忽略 */ }
        }
        setTimeout(check, 10000);
      } else {
        el.innerHTML = `Your order is saved but not yet synced. <button type="button" class="link-quiet" id="resend-order" style="text-decoration:underline">Sync again</button> (or refresh this page in a moment)`;
        el.dataset.state = "pending";
        const btn = el.querySelector("#resend-order");
        if (btn) btn.addEventListener("click", async () => {
          btn.textContent = "Sending again…";
          await PL.api.resendOrder(order);
          check();
        });
      }
    };
    check();
  }

  PL.pages["thank-you"] = function () {
    const root = $("#thanks-root");
    if (!root) return;
    const num = new URLSearchParams(location.search).get("order");
    /* ⚠️ 顺序很重要 ✅ ✅：
       ① 有单号 → 只认这一单 ✅ ✅（本地没有就**去服务器取** ✅ ✅）
          —— 旧写法"取不到就回落 lastOrder"✅ ❗❗ 会**显示别人的单** ✅ ❗❗
       ② 没单号 → 才回落"最近一单" ✅ ✅ */
    let order = num ? S.orderByNumber(num) : null;
    /* 本地没有这笔单 ✅ ✅（换了浏览器 ✅ ✅ / 清了缓存 ✅ ✅）→ 去服务器取 ✅ ✅ */
    if (!order && num && PL.api && PL.api.lookupOrder) {
      /* 优先用**本次下单的邮箱**（URL 带的 ✅ ✅）→ 会员邮箱只作兜底 ✅ ✅
         （反过来会让会员在自己账号下查别人的单 → 邮箱对不上 ✅ ❗）*/
      const em = new URLSearchParams(location.search).get("email") || (S.user() && S.user().email) || "";
      root.innerHTML = `<div class="thanks"><h1>Looking up your order…</h1><p class="muted">One moment.</p></div>`;
      PL.api.lookupOrder(num, em).then(res => {
        if (res && res.ok && res.order) {
          const o = res.order;
          /* 服务器返回的是**扁平字段** ✅ ✅（address_line1 ✅ ✅），页面渲染要的是嵌套结构 ✅ ✅
             —— 不映射的话重绘会炸 ✅ ❗（Cannot read properties of undefined ✅ ✅）*/
          S.rememberOrder({
            number: o.order_no, createdAt: o.created_at_local || o.created_at,
            email: o.customer_email, name: o.customer_name,
            items: (o.items || []).map(it => ({
              title: it.product_name || it.title, qty: it.quantity, price: it.unit_price,
              color: it.spec_color || "", size: it.spec_size || "" })),
            totals: { subtotal: o.subtotal || 0, discount: o.discount_amount || 0,
                      shipping: o.shipping_fee || 0, tax: o.tax_amount || 0,
                      total: o.total_amount || 0 },
            address: { line1: o.address_line1 || "", line2: o.address_line2 || "",
                       city: o.city || "", state: o.state_region || "",
                       zip: o.postcode || "", country: o.country || "" },
            eta: o.eta || "", shippingMethod: o.shipping_method || "standard",
            status: o.order_status || ""
          });
          PL.pages["thank-you"]();      /* 重新渲染 ✅ ✅ */
        } else {
          root.innerHTML = `<div class="thanks"><h1>No order found.</h1><p class="muted">If you have just checked out, your order will appear here. Otherwise start a new basket.</p><a class="btn btn--ink" href="shop.html">Shop all pieces</a></div>`;
        }
      }).catch(() => {
        root.innerHTML = `<div class="thanks"><h1>No order found.</h1><p class="muted">If you have just checked out, your order will appear here. Otherwise start a new basket.</p><a class="btn btn--ink" href="shop.html">Shop all pieces</a></div>`;
      });
      return;
    }
    if (!order) order = S.lastOrder();     /* 没带单号时才回落最近一单 ✅ ✅ */
    if (!order) {
      root.innerHTML = `<div class="thanks"><h1>No order found.</h1><p class="muted">If you have just checked out, your order will appear here. Otherwise start a new basket.</p><a class="btn btn--ink" href="shop.html">Shop all pieces</a></div>`;
      return;
    }
    const steps = [
      { t: "Order confirmed", s: "Payment received · " + new Date(order.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) },
      { t: "In production / picking", s: "Ships from the studio within 1–2 business days" },
      { t: "In transit", s: "Tracking link sent by email" },
      { t: "Delivered", s: "Estimated " + order.eta + " after dispatch" }
    ];
    root.innerHTML = `
      <div class="thanks">
        <div class="thanks__badge">${PL.icon("check")}</div>
        <div>
          <p class="eyebrow">Order ${esc(order.number)}</p>
          <h1 style="margin-top:8px">Thank you, ${esc((order.name || "").split(" ")[0])}.</h1>
          <p class="muted" style="margin-top:12px;max-width:52ch">A confirmation is on its way to ${esc(order.email)}. We will email a tracking link the moment it leaves the studio.</p>
          <p class="fine" id="sync-status" style="margin-top:10px"></p>
        </div>

        <div class="order-card">
          ${order.items.map(l => `<div class="order-card__row"><span>${esc(l.title)} · ${esc([l.color, l.size].filter(Boolean).join(" · "))} × ${l.qty}</span><strong>${money(l.price * l.qty)}</strong></div>`).join("")}
          <div style="border-top:1px solid var(--line);margin:4px 0"></div>
          <div class="order-card__row"><span>Subtotal</span><span>${money(order.totals.subtotal)}</span></div>
          ${order.totals.discount ? `<div class="order-card__row"><span>Discount</span><span>−${money(order.totals.discount)}</span></div>` : ""}
          <div class="order-card__row"><span>Shipping</span><span>${order.totals.shipping ? money(order.totals.shipping) : "Free"}</span></div>
          <div class="order-card__row"><span>Tax</span><span>${money(order.totals.tax)}</span></div>
          <div class="order-card__row" style="font-size:15px"><strong>Total</strong><strong>${money(order.totals.total)}</strong></div>
        </div>

        <div class="order-card">
          <p class="eyebrow">Delivering to</p>
          <p class="fine">${esc(order.name)}<br>${esc(order.address.line1)}${order.address.line2 ? "<br>" + esc(order.address.line2) : ""}<br>${esc(order.address.city)}, ${esc(order.address.state)} ${esc(order.address.zip)}<br>${esc(order.address.country)}</p>
          <p class="fine">${PL.shippingMethods.find(m => m.id === order.shippingMethod).label} · ${esc(order.eta)}</p>
          ${order.payment ? `<p class="fine">Paid with ${esc(order.payment)}${order.paypal && order.paypal.captureId ? " · sandbox capture" : ""}</p>` : ""}
        </div>

        <div class="track-timeline">
          ${steps.map((s, i) => `<div class="tl ${i === 0 ? "is-on" : ""}"><div class="tl__rail"><span class="tl__dot"></span><span class="tl__line"></span></div><div class="tl__body"><strong>${s.t}</strong><span>${s.s}</span></div></div>`).join("")}
        </div>

        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <a class="btn btn--ink" href="shop.html">Continue shopping ${PL.icon("arrow")}</a>
          <a class="btn btn--ghost" href="track.html?order=${encodeURIComponent(order.number)}">Track this order</a>
        </div>
      </div>`;
    watchOrderSync(order);
  };

  /* ==================================================================== TRACK */
  PL.pages.track = function () {
    const root = $("#track-root");
    if (!root) return;
    const pre = new URLSearchParams(location.search).get("order") || "";
    /* 会员登录（或从账户页点进来）→ 邮箱自动带出并**不再要求填写** ✅
       （未登录的访客仍然要订单号 + 邮箱两个字段 ✅）*/
    const acct = S.user();
    const preEmail = new URLSearchParams(location.search).get("email") || (acct && acct.email) || "";
    const signedIn = !!(acct && acct.email) || !!new URLSearchParams(location.search).get("email");

    root.innerHTML = `
      <div class="page-head">
        <div class="container">
          <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Track your order</span></div>
          <h1>Where is my mat?</h1>
          <p class="lede">Enter your order number and the email you used. Numbers start with PL-.</p>
        </div>
      </div>
      <div class="container" style="padding-block:44px 90px;max-width:760px">
        <form class="contact-form" id="track-form">
          ${signedIn ? `<p class="fine" style="margin:0 0 12px">Signed in as <strong>${esc(preEmail)}</strong> — we'll look up your orders with that address.</p>` : ""}
          <div class="field-row">
            <label class="field"><span><span class="req">*</span>Order number</span><input name="num" placeholder="PL-261106-4821" value="${esc(pre)}" required></label>
            ${signedIn
              ? `<input type="hidden" name="email" value="${esc(preEmail)}">`
              : `<label class="field"><span><span class="req">*</span>Email</span><input type="email" name="email" placeholder="you@example.com" value="${esc(preEmail)}" required></label>`}
          </div>
          <p class="fine" style="margin:-4px 0 14px"><span class="req">*</span> Required — everything else is optional.</p>
          <button class="btn btn--ink" type="submit">Track order ${PL.icon("arrow")}</button>
        </form>
        <div id="track-result" style="margin-top:32px"></div>
        <p class="fine" style="margin-top:26px">Demo store: orders placed in this browser can be looked up here. Real tracking links arrive by email.</p>
      </div>`;

    $("#track-form").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      const num = f.elements.num.value.trim();
      const email = f.elements.email.value.trim();
      const box = $("#track-result");

      /* 先查后台订单数据集合，查不到再回落到本机记录 */
      let order = null;
      if (window.PL && PL.api && PL.api.lookupOrder) {
        const res = await PL.api.lookupOrder(num, email);
        if (res && res.ok && res.order) {
          const o = res.order;
          order = {
            number: o.order_no,
            createdAt: o.created_at,
            shippingMethod: o.shipping_method || "standard",
            eta: o.eta || "",
            status: o.order_status || "confirmed",
            trackingNo: o.tracking_no || "",
            city: o.city || "",
            country: o.country || "",
            total: o.total_amount,
            fromServer: true
          };
        }
      }
      if (!order) order = S.orderByNumber(num);   /* 服务器没有 → 回落到本机记录 */
      if (!order) {
        /* 服务器没有、本地也没有 → 真的查不到 */
        box.innerHTML = `<div class="order-card"><strong>No order found.</strong><p class="fine">Check the number — it looks like PL-YYMMDD-0000 — and use the same email you ordered with.</p></div>`;
        return;
      }
      if (!order.fromServer) {
        /* 本地有、服务器没有 ✅ ✅：可能是"还没提交成功"✅ ✅，也可能只是**残留** ✅ ✅
           （旧订单 / 测试单 ✅ ✅）—— 24 小时内才当"正在提交" ✅ ✅，
           更早的如实说查不到 ✅ ✅（免得一直显示"重试中"✅ ✅ 误导人 ✅ ✅）。 */
        const createdAt = Date.parse(order.createdAt || order.created || 0) || 0;
        const ageH = createdAt ? (Date.now() - createdAt) / 3600000 : 999;
        if (ageH > 24) {
          box.innerHTML = `<div class="order-card"><strong>No order found.</strong>
            <p class="fine">We could not find this order on our servers. If you just placed it, give it a minute and try again —
            or email us and we will check straight away.</p></div>`;
          return;
        }
        box.innerHTML = `<div class="order-card">
          <div class="order-card__row"><strong>${esc(order.number)}</strong><span class="fine">still being submitted</span></div>
          <p class="fine" style="margin-top:10px">This order is saved on this device but hasn't reached our servers yet. We're retrying now — a confirmation email will follow as soon as it lands.</p>
          <p class="fine" id="track-sync" style="margin-top:8px">Retrying…</p>
        </div>`;
        const el = $("#track-sync");
        const local = order;
        const retry = async (n) => {
          try {
            const r = await PL.api.lookupOrder(local.number, email);
            if (r && r.ok && r.order) {
              box.innerHTML = `<div class="order-card"><strong>Order received ✅</strong><p class="fine">${esc(local.number)} is now in our order system. The confirmation email is on its way to ${esc(email)}.</p></div>`;
              return;
            }
          } catch (e) { /* 继续等 */ }
          if (n <= 0) {
            el.innerHTML = `Still trying. <button type="button" id="track-resend" class="link-quiet" style="text-decoration:underline">Try again</button>`;
            const b = el.querySelector("#track-resend");
            if (b) b.addEventListener("click", () => retry(6));
            return;
          }
          el.innerHTML = `Retrying… (${n})`;
          try { await PL.api.resendOrder(local); } catch (e) { /* 队列会继续补发 */ }
          setTimeout(() => retry(n - 1), 6000);
        };
        retry(6);
        return;
      }
      const stages = [
        { t: "Order confirmed", d: new Date(order.createdAt).toLocaleString("en-US", { month: "short", day: "numeric" }), done: true },
        { t: "Packed at the studio", d: "Usually within 1–2 business days", done: order.status !== "confirmed" },
        { t: "In transit", d: order.trackingNo ? "Tracking " + order.trackingNo : "Tracking number is emailed the moment it ships", done: order.status === "shipped" || order.status === "delivered" },
        { t: "Delivered", d: "Estimated " + (order.eta || "5–8 business days") + " after dispatch", done: order.status === "delivered" }
      ];
      box.innerHTML = `<div class="order-card">
        <div class="order-card__row"><strong>${esc(order.number)}</strong><span class="fine">${esc(order.shippingMethod === "express" ? "Express tracked" : order.shippingMethod === "studio" ? "Studio pickup" : "Standard tracked")}</span></div>
        <div class="track-timeline">
          ${stages.map(s => `<div class="tl ${s.done ? "is-on" : ""}"><div class="tl__rail"><span class="tl__dot"></span><span class="tl__line"></span></div><div class="tl__body"><strong>${s.t}</strong><span>${s.d}</span></div></div>`).join("")}
        </div>
        <p class="fine">Delivering to ${esc(order.city ? order.city + ", " + (order.country || "") : "the address on file")}.</p>
      </div>`;
    });
  };

  /* ================================================================== CONTACT */
  PL.pages.contact = function () {
    const form = $("#contact-form");
    if (!form) return;
    form.addEventListener("submit", e => {
      e.preventDefault();
      form.reset();
      PL.ui.toast("Message sent — we reply within one business day.");
      const note = $("#contact-note");
      if (note) note.textContent = "Thanks — your message is with the studio. Expect a reply within one business day.";
    });
  };

  /* ====================================================================== FAQ */
  PL.pages.faq = function () {
    const root = $("#faq-root");
    if (!root) return;
    const cats = ["All", ...new Set(PL.faqs.map(f => f.cat))];
    root.innerHTML = `
      <div class="page-head">
        <div class="container">
          <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Help</span></div>
          <h1>Help, honestly answered.</h1>
          <p class="lede">Shipping, materials, care, custom orders and returns. If it is not here, email ${B.email} — a person replies.</p>
        </div>
      </div>
      <div class="container faq-page">
        <aside class="faq-cats" id="faq-cats">
          ${cats.map((c, i) => `<button class="${i === 0 ? "is-on" : ""}" data-cat="${c}">${c}</button>`).join("")}
        </aside>
        <div>
          <div class="acc" id="faq-list"></div>
          <div class="section--tight" style="padding-top:40px">
            <p class="eyebrow">Still stuck</p>
            <h2 style="font-size:26px;margin:8px 0 14px">Ask a person.</h2>
            <p class="muted" style="max-width:44ch;margin-bottom:16px">We answer email Monday to Friday, usually within a few hours.</p>
            <a class="btn btn--ink" href="contact.html">Contact the studio ${PL.icon("arrow")}</a>
          </div>
        </div>
      </div>`;

    function render(cat) {
      const items = cat === "All" ? PL.faqs : PL.faqs.filter(f => f.cat === cat);
      $("#faq-list").innerHTML = accHTML(items);
    }
    render("All");
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-cat]");
      if (!b) return;
      $$("[data-cat]").forEach(x => x.classList.toggle("is-on", x === b));
      render(b.dataset.cat);
    });
  };

  /* ================================================================== ACCOUNT */
  PL.pages.account = function () {
    const root = $("#account-root");
    if (!root) return;

    /* 拉服务端的会员信息与订单 ✅ ✅（真会员 ✅ ✅）*/
    (async () => {
      try {
        const info = await S.memberInfo();
        if (info && info.ok) {
          S.serverOrders = info.orders || [];
          const u = S.user();
          if (u) { u.nickname = info.nickname || u.nickname; u.memberSince = info.member_since || ""; }
          render();
        }
      } catch (e) { /* 拿不到就先用本地的 ✅ ✅ */ }
    })();

    function render() {
      const user = S.user();
      if (user) {
        /* 只显示"这个账户"名下的订单（按邮箱匹配），不是浏览器里的全部订单 */
        const mail = String(user.email || "").toLowerCase();
        const orders = S.state.orders.filter(o => String(o.email || "").toLowerCase() === mail);
        /* 服务端还有订单（换了浏览器 ✅ ✅ / 本地没有 ✅ ✅）→ 一并显示 ✅ ✅ */
        const serverOrders = (S.serverOrders || []).map(o => ({
          number: o.order_no, items: [{ title: "", qty: 1, price: o.total_amount || 0 }],
          totals: { total: o.total_amount || 0 }, status: o.order_status || "",
          tracking_no: o.tracking_no || "", eta: "", server: true
        })).filter(o => !orders.some(x => x.number === o.number));
        root.innerHTML = `
          <div class="page-head"><div class="container">
            <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Account</span></div>
            <h1>Hello, ${esc(user.nickname || user.name)}.</h1>
            <p class="lede">${esc(user.nickname ? user.nickname + " · " : "")}${esc(user.email)} · <button class="link-quiet" id="logout">Log out</button></p>
          </div></div>
          <div class="container" style="padding-block:40px 90px;display:grid;grid-template-columns:1fr 1fr;gap:40px" id="acct-cols">
            <div>
              <p class="eyebrow">Orders</p>
              <div class="acc" data-multi="1" style="margin-top:12px">
                ${(orders.length + serverOrders.length) ? orders.concat(serverOrders).map(o => `
                  <div class="acc__item">
                    <button class="acc__q">${esc(o.number)} · ${o.items.length} item${o.items.length > 1 ? "s" : ""} · ${money(o.totals.total)}<span class="sign"></span></button>
                    <div class="acc__a"><div>
                      ${o.items.map(l => `${esc(l.title)} × ${l.qty}`).join("<br>")}<br><br>
                      <a class="link-arrow" href="track.html?order=${encodeURIComponent(o.number)}&email=${encodeURIComponent(user.email || "")}">Track order ${PL.icon("arrow")}</a>
                      <br><button type="button" class="link-quiet" data-resend="${esc(o.number)}" style="text-decoration:underline;font-size:12px">Re-send to the console</button>
                    </div></div>
                  </div>`).join("") : `<p class="fine">check the new products，your order will be here！</p>`}
              </div>
            </div>
            <div>
              <p class="eyebrow">Details</p>
              <div class="order-card" style="margin-top:12px">
                <div class="order-card__row"><span>Nickname</span><span>${esc(user.nickname || "—")}</span></div>
                ${user.pet && (user.pet.name || user.pet.age || user.pet.gender) ? `
                <div class="order-card__row"><span>Pet</span><span>${esc([user.pet.name, user.pet.age || "", user.pet.gender].filter(Boolean).join(" · ") || "—")}</span></div>` : ""}
                <div class="order-card__row"><span>Email</span><span>${esc(user.email)}</span></div>
                <div class="order-card__row"><span>Currency</span><span>${S.currency}</span></div>
                <div class="order-card__row"><span>Address</span><span>Not saved</span></div>
              </div>
              <p class="eyebrow" style="margin-top:26px">Saved for later</p>
              <p class="fine">Your recently viewed pieces:</p>
              <div class="grid grid--2" style="margin-top:12px">
                ${S.recent().map(id => PL.products.find(p => p.id === id)).filter(Boolean).slice(0, 2).map(PL.ui.productCard).join("") || '<p class="fine">Nothing yet.</p>'}
              </div>
            </div>
          </div>`;
        $("#logout").addEventListener("click", () => { S.logout(); render(); });
      root.addEventListener("click", async e => {
        const b = e.target.closest("[data-resend]");
        if (!b) return;
        const no = b.dataset.resend;
        const ord = (S.state.orders || []).find(x => x.number === no);
        if (!ord) return;
        b.textContent = "Sending…";
        const r = await PL.api.resendOrder(ord);
        b.textContent = r && r.ok ? "Sent ✅" : "Queued — we will re-send automatically";
      });
        return;
      }

      root.innerHTML = `
        <div class="auth">
          <div class="auth__art"><img src="assets/img/herringbone-2.svg" alt="Wool throw"></div>
          <div class="auth__box">
            <div class="auth__form">
              <p class="eyebrow">Account</p>
              <h1>Welcome back.</h1>
              <div class="tabs"><button class="is-on" data-tab="login">Log in</button><button data-tab="register">Create account</button></div>
              <form id="auth-form" class="contact-form">
                <label class="field"><span>Email</span><input type="email" name="email" required placeholder="you@example.com"></label>
                <label class="field" id="nick-field" hidden><span>Nickname</span><input name="nickname" placeholder="What should we call you?" maxlength="40"></label>
                <div id="pet-fields" hidden style="display:flex;flex-direction:column;gap:14px">
                  <label class="field"><span>Pet's name</span><input name="pet_name" placeholder="e.g. Marmalade" maxlength="40"></label>
                  <div class="field-row">
                    <label class="field"><span>Pet's age</span><select name="pet_age">
                      <option value="">Select</option>
                      ${petAgeOptions()}
                    </select></label>
                    <label class="field"><span>Pet's gender</span><select name="pet_gender">
                      <option value="">Select</option>
                      <option>Male cat</option><option>Female cat</option>
                      <option>Male dog</option><option>Female dog</option>
                      <option>Other</option>
                    </select></label>
                  </div>
                </div>
                <label class="field" id="pw-field"><span>Password</span><input type="password" name="password" required placeholder="••••••••"></label>
                <button class="btn btn--ink btn--full" type="submit" id="auth-submit">Log in ${PL.icon("arrow")}</button>
              </form>
              <p class="fine">Your account keeps your orders, your pet's details and your discount codes in one place.</p>
              <p class="fine" style="margin-top:6px"><a href="track.html" style="text-decoration:underline">Track an order without an account</a></p>
            </div>
          </div>
        </div>`;
      let mode = "login";
      root.addEventListener("click", e => {
        const t = e.target.closest("[data-tab]");
        if (t) {
          mode = t.dataset.tab;
          $$("[data-tab]").forEach(x => x.classList.toggle("is-on", x === t));
          $("#auth-submit").innerHTML = (mode === "login" ? "Log in" : "Create account") + " " + PL.icon("arrow");
          $("#pw-field").style.display = "";
          const nick = $("#nick-field");
          if (nick) { nick.hidden = mode !== "register"; if (mode === "register") { const i = nick.querySelector("input"); if (i) setTimeout(() => i.focus(), 30); } }
          const pet = $("#pet-fields");
          if (pet) { pet.hidden = mode !== "register"; pet.style.display = mode === "register" ? "flex" : "none"; }
        }
      });
      $("#auth-form").addEventListener("submit", async e => {
        e.preventDefault();
        const em = e.target.elements.email.value.trim();
        const nickEl = e.target.elements.nickname;
        const nickname = nickEl ? nickEl.value.trim() : "";
        if (mode === "register" && !nickname) {
          nickEl.focus();
          PL.ui.toast("Please tell us a nickname so we know what to call you.");
          return;
        }
        const fm = e.target.elements;
        const pet = {
          name: (fm.pet_name && fm.pet_name.value || "").trim(),
          age: (fm.pet_age && fm.pet_age.value || "").trim(),
          gender: (fm.pet_gender && fm.pet_gender.value || "").trim()
        };
        /* 真会员 ✅ ✅：口令交给服务端校验 ✅ ✅（以前是"什么都行"的假登录 ✅ ❗）*/
        const pwd = fm.password ? String(fm.password.value || "") : "";
        const btn = $("#auth-submit");
        if (btn) { btn.disabled = true; btn.textContent = "Please wait…"; }
        try {
          await S.loginReal(em, pwd, nickname, pet, mode === "register");
          PL.ui.toast(mode === "register" ? "Welcome, " + nickname + "!" : "Signed in — welcome back ✅");
          render();
        } catch (err) {
          PL.ui.toast((err && err.message) || "Could not sign you in ✅");
          if (btn) { btn.disabled = false; btn.innerHTML = (mode === "register" ? "Create account" : "Log in") + " " + PL.icon("arrow"); }
        }
        return;
        /* 关键 ✅ ✅：等这条"注册留资"真的发出去再收尾 ✅ ✅
           —— 之前是发完就不管 ✅ ❗❗，iPhone 用户注册完立刻切走（微信里注册完就回消息 ✅ ✅）
           → 请求被掐 ✅ ❗❗ → 留资彻底丢 ✅ ❗❗（同型号两人连续丢 ✅ ✅）。
           现在最多等 4 秒 ✅ ✅；等不到也有队列 ✅ ✅ + beacon 兜底 ✅ ✅ + 服务端会话兜底 ✅ ✅。*/
        try {
          if (PL.api && PL.api.reportLead) {
            await Promise.race([
              PL.api.reportLead(em, nickname || "", "account", nickname, pet),
              new Promise(res => setTimeout(res, 4000))
            ]);
          }
        } catch (e) { /* ignore：队列与 beacon 会兜住 ✅ ✅ */ }
      });
    }
    render();
  };

  /* ================================================================= POLICIES */
  PL.pages.policies = function () {
    const root = $("#policy-root");
    if (!root) return;
    const docs = {
      shipping: {
        title: "Shipping policy",
        body: `<p>We ship worldwide from San Francisco and Porto. In-stock pieces leave the studio within 1–2 business days. Made-to-order pieces enter production after you approve your proof and ship within 10 business days.</p>
          <h2>Rates</h2>
          <ul>
            <li>Standard tracked — $6, or free over $75. 5–8 business days.</li>
            <li>Express tracked — $18. 2–3 business days.</li>
            <li>Studio pickup — free, ready in 2 hours at 1180 Bryant Street, San Francisco.</li>
          </ul>
          <h2>Duties and taxes</h2>
          <p>Duties and import taxes are included at checkout for the EU, UK, Canada and Australia. Elsewhere, any import charges are payable by the recipient. We declare full value on every parcel — no exceptions.</p>
          <h2>Tracking</h2>
          <p>A tracking link is emailed when your parcel is scanned at dispatch. If tracking has not moved for five business days, email ${B.email} and we will open a carrier claim.</p>
          <h2>Lost or damaged</h2>
          <p>Parcels are insured. Send a photo of the packaging and the piece within 14 days of delivery and we will replace or refund it.</p>`
      },
      returns: {
        title: "Returns & refunds",
        body: `<p>Every scratcher comes with a 30-night scratch test. If your cat will not use it, we refund the piece — return shipping is on us in the US and EU.</p>
          <h2>Change of mind</h2>
          <ul><li>Scratchers: 30 days, used or unused.</li><li>Blankets: 30 days, unused and unwashed, original packaging.</li><li>Made to order: 30 days; if the size is wrong on our side we also refund production.</li></ul>
          <h2>How to start</h2>
          <p>Email ${B.email} with your order number and a photo. We reply with a prepaid label within one business day.</p>
          <h2>Refund timing</h2>
          <p>Refunds are issued to the original payment method within 3 business days of the parcel being scanned back to us. Banks may take a further 5–10 days to post it.</p>
          <h2>Damaged or missing</h2>
          <p>Tell us within 14 days with photos — an unboxing video helps but is not required. We replace or refund, whichever you prefer.</p>
          <h2>Statutory rights</h2>
          <p>Nothing here limits your statutory consumer rights in your country of residence.</p>`
      },
      privacy: {
        title: "Privacy policy",
        body: `<p>We collect the minimum needed to send you a parcel: name, address, email, order contents and payment confirmation. We never see or store full card numbers — payments are tokenised by our processor.</p>
          <h2>What we keep</h2>
          <ul><li>Order records for seven years (tax requirement).</li><li>Email address, if you join the studio letter, until you unsubscribe.</li><li>Anonymous page analytics, no cross-site tracking.</li></ul>
          <h2>What we never do</h2>
          <p>We do not sell data, run third-party ad pixels, or email you more than once a month.</p>
          <h2>Your rights</h2>
          <p>Email ${B.email} to access, correct or delete your data. We reply within 30 days. EU and UK residents may also complain to their local supervisory authority.</p>
          <h2>Cookies</h2>
          <p>This demo store uses localStorage for your basket and currency only. No advertising cookies.</p>`
      },
      terms: {
        title: "Terms of service",
        body: `<p>By ordering from PawLoom you agree to these terms. They are written to be read.</p>
          <h2>Orders</h2>
          <p>An order is accepted when payment clears and we send confirmation. If we cannot fulfil a piece — a dye run fails, a mill short-ships — we will tell you within 48 hours and refund in full.</p>
          <h2>Pricing</h2>
          <p>Prices are in US dollars and include applicable duties where stated. We may change prices; the price at the time of order stands.</p>
          <h2>Made to order</h2>
          <p>Production begins only after you approve the digital proof. Approving a proof confirms dimensions, colour and personalisation. Colour match is to the nearest achievable tone, not an exact match.</p>
          <h2>Safety</h2>
          <p>Scratchers are pet furniture, not toys. Supervise kittens with loose fringe and replace any piece with exposed core or broken binding.</p>
          <h2>Liability</h2>
          <p>Our liability is limited to the value of the order, except where law says otherwise. Nothing here excludes liability for death, personal injury or fraud.</p>
          <h2>Contact</h2>
          <p>${B.name} Studio, ${B.address}. ${B.email}</p>`
      },
      accessibility: {
        title: "Accessibility",
        body: `<p>We aim for WCAG 2.2 AA across the storefront: keyboard-operable navigation, visible focus states, 4.5:1 text contrast, reduced-motion support, and forms with real labels.</p>
          <h2>Known gaps</h2>
          <p>The live custom preview is decorative and does not convey colour by itself — every option is also labelled in text. Product imagery is illustrative in this demo build.</p>
          <h2>Tell us</h2>
          <p>If something blocks you, email ${B.email} with the page and what happened. We fix access issues ahead of other work.</p>`
      },
      trade: {
        title: "Trade program",
        body: `<p>25% off for interior designers, veterinary clinics, cafés and studios — from six pieces, mix and match.</p>
          <h2>What you get</h2>
          <ul><li>25% off retail, no minimum reorder.</li><li>Custom sizes at trade pricing.</li><li>One invoice per month on approval.</li><li>Sample box of weaves and colours, $24 refunded on first order.</li></ul>
          <h2>Apply</h2>
          <p>Email ${B.email} with your business name, website and resale certificate. Approvals take two business days.</p>`
      }
    };
    const key = new URLSearchParams(location.search).get("doc") || "shipping";
    const doc = docs[key] || docs.shipping;
    document.title = doc.title + " — PawLoom";
    root.innerHTML = `
      <div class="page-head"><div class="container">
        <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>${doc.title}</span></div>
        <h1>${doc.title}</h1>
      </div></div>
      <div class="container">
        <div class="policy-nav" style="margin-top:26px">
          ${Object.keys(docs).map(k => `<a href="policies.html?doc=${k}" class="${k === key ? "is-on" : ""}">${docs[k].title}</a>`).join("")}
        </div>
        <article class="policy">${doc.body}<p class="fine" style="margin-top:22px">Last updated 6 November 2026 · ${B.name} Studio</p></article>
      </div>`;
  };

  /* ===================================================================== 404 */
  PL.pages.notfound = function () {
    const root = $("#nf-root");
    if (!root) return;
    root.innerHTML = `
      <div class="container" style="padding-block:90px 120px;text-align:center">
        <p class="eyebrow">404</p>
        <h1 style="margin:12px 0 16px">This page wandered off.</h1>
        <p class="muted" style="max-width:44ch;margin:0 auto 26px">Like a cat, it will come back when it feels like it. Meanwhile, the good stuff is this way.</p>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
          <a class="btn btn--ink" href="shop.html">Shop all pieces ${PL.icon("arrow")}</a>
          <a class="btn btn--ghost" href="index.html">Back home</a>
        </div>
      </div>`;
  };

  /* =================================================================== SEARCH */
  PL.pages.search = function () {
    const root = $("#search-page-root");
    if (!root) return;
    const q = new URLSearchParams(location.search).get("q") || "";
    root.innerHTML = `
      <div class="page-head"><div class="container">
        <div class="crumbs"><a href="index.html">Home</a><span>/</span><span>Search</span></div>
        <h1>Search</h1>
        <p class="lede">Results for “${esc(q)}”</p>
      </div></div>
      <div class="container" style="padding-block:32px 90px">
        <div class="grid grid--4" id="search-grid"></div>
      </div>`;
    const hits = PL.products.filter(p => (p.title + p.subtitle + p.blurb + p.material).toLowerCase().includes(q.toLowerCase()));
    $("#search-grid").innerHTML = hits.length ? hits.map(PL.ui.productCard).join("") : `<p class="muted">No matches. Try “sisal”, “wool” or <a href="custom.html" style="text-decoration:underline">make it to order</a>.</p>`;
  };
})();
