# PawLoom — brand storefront (cat scratchers & blankets)

A complete, static, front-end storefront: browsing, filtering, product pages, a made-to-order
configurator, cart, discount codes, a three-step checkout, order confirmation and tracking.

**No build step, no dependencies.** Open it with any static server.

> **MIT licensed.** Fork it, rebrand it, ship your own store. The PawLoom name, logo and
> copy are placeholders — replace them with your own brand before going live.

---

## What's in the box

| Part | Stack | What it gives you |
|---|---|---|
| **Frontend** | Vanilla HTML / CSS / JS | 15 pages, no build step, no npm install |
| **Backend** | Python 3 stdlib + openpyxl | Order API, SQLite archive, admin console, Excel export |
| **Artwork** | `gen_art.py` | Product imagery as generated SVG — no photos needed |

The frontend is genuinely standalone: copy the `.html` files and `assets/` onto any static host
and it works. The backend is optional — add it when you need real order capture.

---

## Run it

### Frontend only

```bash
python3 -m http.server 8931
# open http://localhost:8931
```

For production, upload the folder to any static host (Netlify, Vercel, Cloudflare Pages, S3,
GitHub Pages). All URLs are relative, so it also works from a subdirectory.

### Frontend + backend (real orders)

```bash
pip install -r requirements.txt
cp .env.example .env        # then fill it in
python3 server.py           # site + API on :8931
```

The backend serves the site **and** the order API from one process — no separate API host.

| Endpoint | Purpose |
|---|---|
| `GET /api/ping` | Health check (frontend uses it to decide whether to report orders) |
| `POST /api/orders` | Order capture — idempotent by order number, rate-limited per IP |
| `GET /api/orders/<no>?email=…` | Order lookup — email must match, prevents cross-customer reads |
| `GET /api/admin/orders?token=…` | Admin order list |
| `GET /api/admin/export.xlsx?token=…` | Excel export (multi-sheet: financials / customer & logistics) |
| `POST /api/admin/orders/<no>` | Update status / tracking / cost / internal notes (event-logged) |
| `GET /admin?token=…` | Admin console (404 without a valid token) |

The admin token is generated on first run and written to `data/admin-token.txt` (mode 600),
or set it yourself with `PL_ADMIN_TOKEN`. See **[BACKEND.md](BACKEND.md)** for the full API and
schema reference.

> ⚠️ **Before exposing the backend to a network:** `server.py` serves static files from the
> project root, and `data/` holds the admin token. Bind it to `127.0.0.1` (the default) or
> put it behind a reverse proxy that blocks `data/`, `private/` and `.git/`. See
> **[docs/SECURITY.md](docs/SECURITY.md)**.

---

## Pages

| File | What it does |
|---|---|
| `index.html` | Home: hero, rotating announcement bar, marquee, bestsellers, category tiles, made-to-order band, materials story, reviews, FAQ |
| `shop.html` | Collection with category / price / colour / stock filters, 6 sort orders, active filter chips, quick add |
| `product.html?id=` | Gallery with thumbnails, size & colour variants, quantity, add to basket, buy now, spec bars, accordions, review summary + write-a-review, recently viewed, related pieces, sticky add-to-cart bar, share |
| `custom.html` | Made-to-order studio: base, size, weave, colour, pattern, monogram, gift wrap, rush, upload, notes; live price + live preview |
| `cart.html` | Line editing, free-shipping progress, discount codes, upsells, gift note, totals |
| `checkout.html` | Express wallets (demo), contact, delivery address, shipping methods, payment fields with formatting, discount code, order note, terms — then hands off to the confirmation page |
| `thank-you.html` | Order number, itemised totals, delivery address, status timeline |
| `track.html` | Order lookup with a status timeline |
| `account.html` | Login / register (demo), order history, recently viewed |
| `faq.html` | 12 questions, filterable by category |
| `contact.html` | Contact form + studio details |
| `policies.html?doc=` | Shipping, returns, privacy, terms, accessibility, trade program |
| `about.html` | Materials, six-step process, scratch test |
| `search.html?q=` | Search results page (the header search is an overlay with instant results) |
| `404.html` | Not-found page |

Global chrome (header, mega menu, cart drawer, search overlay, mobile nav, welcome popup,
toasts, footer) is injected by `assets/js/ui.js` on every page.

---

## Where to change products and prices

**Everything commercial lives in `assets/js/data.js`.** Nothing else needs editing.

```js
PL.products = [
  {
    id: "everyday-mat",          // used in product.html?id=...
    title: "The Everyday Mat",
    subtitle: "Recycled sisal, double-sided",
    category: "scratchers",      // "scratchers" | "blankets"
    price: 48,                   // USD, before variant deltas
    compareAt: 58,               // optional strike-through price
    badge: "Bestseller",         // optional card badge
    rating: 4.8, reviewCount: 214,
    stock: 64,                   // 0 = sold out (waitlist + disabled buttons)
    images: ["assets/img/everyday-mat.svg", "..."],   // 1st = card, 2nd = hover
    colors: [{ name: "Oat", hex: "#b9a78b" }],
    sizes:  [{ label: "Medium", note: "60 × 40 cm", delta: 0 }],  // delta in USD
    specs:  { durability: 5, softness: 2, thickness: 3, mess: 1 }, // 0–5 bars
    details: ["..."], blurb: "...", story: "...",
    reviews: [{ name, rating, title, body, date, verified }]
  }
]
```

Also in the same file:

- `PL.brand` — name, email, free-shipping threshold, tax rate, currency + FX rates
- `PL.discounts` — codes (`WELCOME10`, `PAWLOOM15`, `FREESHIP`, `BUNDLE20`)
- `PL.shippingMethods` — labels, ETAs, prices
- `PL.countries` — checkout destination list
- `PL.custom` — made-to-order base prices, size / weave / colour / pattern / extras deltas
- `PL.faqs`, `PL.reviews` — copy

Add a product = append an object; it appears in the shop, search, related products and
the home grid automatically (the home grid lists explicit ids at the top of
`PL.pages.home` in `assets/js/pages.js`).

---

## Design system

`assets/css/site.css` — tokens at the top:

```
--bone #f0d3cc   paper #fffdfc   ink #3a3230   muted #665450
--line #e4c8c0   clay #874a40    sage #43705f  sand #f6e4de
--pink #e0afa4   mint #b7d8ce    beige #ede2d6
--serif: Fraunces   --sans: Instrument Sans
```

Editorial layout: hairline rules, numbered section eyebrows, serif display, restrained
palette, grain overlay, 4:5 product framing, pill buttons and stitched-detail cards.
Responsive at 1180 / 980 / 720 px. Supports `prefers-reduced-motion`.

Product artwork is generated SVG (see `gen_art.py`, `gen_editorial.py`) — flat-lay studio
illustrations in a consistent palette. Replace `assets/img/*.svg` with photography when you
have it; the layout expects a 4:5 portrait crop.

---

## Cart, checkout and orders

- Cart, currency, discount, account and orders persist in `localStorage` (`pl_state_v1`).
- **No payment is processed.** The checkout validates fields, formats the card number,
  applies discounts, computes shipping and tax, creates an order number and clears the cart.
  The card fields are demo-only; nothing is sent anywhere.
- To go live: replace the submit handler in `PL.pages.checkout` (`assets/js/pages.js`) with a
  call to your payment provider — Stripe Checkout / Payment Links is the smallest change —
  and post the order to your backend. For a Shopify migration, the data model in
  `data.js` maps 1:1 to products, variants and metafields.

Wired-up behaviour you can demo end to end: quick add → drawer → cart → `WELCOME10` →
checkout → order confirmation → tracking lookup → account order history.

---

## Accessibility

- Keyboard-operable menus, drawers and accordions; visible focus rings.
- Labelled form fields, `aria` labels on icon buttons, live-region toasts.
- 4.5:1 body text contrast; reduced-motion support; no horizontal scroll at 320 px.
- Demo gap: the live custom preview is decorative — every option is also stated in text.

---

## Files

```
index.html  shop.html  product.html  custom.html  cart.html  checkout.html
thank-you.html  track.html  account.html  faq.html  contact.html  about.html
policies.html  search.html  404.html  admin.html
assets/css/site.css   assets/css/theme.css
assets/js/data.js     ← products, pricing, copy, brand
assets/js/store.js    ← cart, currency, discounts, orders
assets/js/ui.js       ← header, footer, drawer, search, popups
assets/js/pages.js    ← page controllers
assets/js/api.js      ← order reporting to the backend
assets/js/mockup.js   ← canvas artwork → product mockup
assets/js/paypal.js   ← PayPal Smart Buttons (sandbox)
assets/img/*.svg      ← generated artwork
server.py             ← backend: static + order API + SQLite + Excel export
mirror.py             ← optional: pull orders back from a hosted instance
private/admin.html    ← admin console (token-protected, not served statically)
gen_art.py  gen_editorial.py
tools/                ← keep-alive, regression tests, rebrand helper
```

The `data/` directory is created at runtime and is **not** in the repo — it holds the order
database, the admin token and logs. See `.gitignore`.

Demo store — prices, reviews, stock and order data are illustrative.

---

## Design system v2 — palette, type, shape

Interface and colour were reworked to suit North American home-goods taste: warm paper
ground, ink structure, one clay accent, product-derived colour kept out of the chrome.
Tokens live at the top of `assets/css/site.css`. Nothing about the catalogue changed —
still 12 SKUs, still PawLoom.

**Palette — 70 / 20 / 10**

| Role | Token | Hex | Use |
|---|---|---|---|
| base | `--bone` | `#f5efe4` | page ground |
| base | `--linen` / `--sand` | `#e9ddcb` | photo beds, empty states |
| structure | `--ink` | `#1e2a31` | type, hairlines |
| structure | `--muted` | `#55616a` | secondary text |
| structure | `--harbor` | `#33566f` | links, focus ring |
| accent | `--clay` | `#b04e2e` | primary CTA |
| accent | `--dune` | `#d9a03f` | stickers / badges |
| accent | `--sage` | `#4f6b5d` | success, in-stock |
| accent | `--cherry` | `#a63a4b` | sale price, errors |

**Rules**

1. Product photography sits on `--bone` or `--linen` only — never on a saturated field.
2. Two brand colours per view: ink + clay, or ink + harbor. Any third colour comes from the product.
3. Prices are ink; cherry is reserved for a markdown.
4. Harbor only carries clickable semantics.
5. Stickers (`.badge`) rotate −2.5°; no straight-cornered badges.
6. No gradients, no glassmorphism, no coloured shadows. Hierarchy comes from white space and 1px rules.

**Type**

- Display: Fraunces 600 (headlines, h1–h3, italic accents)
- UI: Instrument Sans 400/500/600
- Numbers, labels, SKUs, prices: IBM Plex Mono

**Shape**

- Buttons, inputs, steppers: 6px · cards, image frames, panels: 10px · chips stay pills.

---

## Colour system (single theme)

One palette ships: **藕粉暖墙 / Dusty Rose**, in `assets/css/theme.css`.

| role | hex | use |
|---|---|---|
| ground | `#EFCFC7 → #F9EAE5` | page gradient |
| surface | `#FFFDFC` | cards, drawers, panels |
| ink | `#3A3230` | type, primary buttons |
| rose | `#E0AFA4` | emphasis, tiles, newsletter |
| deep rose | `#874A40` | links, italic accents, hover |
| teal | `#43705F` / `#B7D8CE` | success, in-stock, progress |
| beige | `#EDE2D6` | product tiles, badges |

Contrast: ink 8.9:1 on the rose ground, muted 5.1:1, white on deep rose 6.7:1 — body text AA.
There is no theme switcher and no `?theme=` parameter any more: the site is one fixed skin.

---

## Uploaded artwork → product mockup

The studio accepts a JPG/PNG (PDF is passed to the studio for a manual proof) and renders
the design on the product **in the browser** — no server, nothing uploaded anywhere.

1. `assets/js/mockup.js` draws the file to a canvas (max 1600 px long edge).
2. Background removal: the border ring gives the dominant background colour, then a flood
   fill from every edge pixel within tolerance is made transparent, with a one-pixel feather
   so the cutout does not look pasted. Files that already have transparency skip this.
3. `PL.mockup.compose()` draws the product (mat or blanket, chosen colour/weave/pattern),
   multiplies the cutout into the weave at 96 %, adds the stitch line, sheen and the
   PAWLOOM label plate, then exports a 4:5 JPEG (900 × 1125).
4. Two views are generated — **Flat** and **Detail** (a closer crop) — shown in the preview
   stage and in the thumbnail strip under it.
5. The 420 × 525 thumbnail travels with the basket line, so the customer's own mockup shows
   up in the drawer, the basket and checkout.

`Cutout strength` (12–90) re-runs the removal when a background is not flat enough;
`Re-cut` does the same on demand, `Remove design` clears it.

## PayPal (sandbox)

The checkout ships with PayPal Smart Buttons in sandbox mode.

- Config lives in `assets/js/data.js` → `PL.brand.paypal = { clientId, currency, mode }`.
  `clientId` ships **empty** in this repo — put your own in, or paste it in the browser at
  `checkout.html?ppsetup=1` (stored in that browser only, never in source). PayPal's shared
  demo id `sb` also renders the buttons, but **sign-in requires a real sandbox app**, so
  nothing can be captured with it.
- Client-side flow: `assets/js/paypal.js` uses `actions.order.create()` /
  `actions.order.capture()` — fine for testing, **not** for production.
- Before going live: create an app at developer.paypal.com → Apps & Credentials (Sandbox),
  put its Client ID in `data.js`, and move create/capture to a server endpoint
  (`/api/paypal/orders`, `/api/paypal/orders/:id/capture`) using the app's secret.
  Then switch `mode: "live"` and use the live Client ID.
- A completed payment writes an order with `payment: "PayPal · <capture id>"` and shows
  "Paid with PayPal · sandbox capture" on the confirmation page.
- The card fields below remain a local test path — no card data leaves the browser.

To finish a sandbox payment you need your sandbox Client ID and a sandbox Personal (buyer)
account from the same developer account:

1. Sign in at developer.paypal.com with your normal PayPal login — a developer account is
   created automatically, no new signup.
2. Apps & Credentials → Sandbox → Create App → copy the **Client ID** (public, safe to share).
3. Sandbox → Accounts lists an auto-created Personal and Business test account; open
   Personal → View/Edit to read its email and password.
4. Paste the Client ID at `checkout.html?ppsetup=1` (stored in this browser only) or send it
   over to be put in `data.js`, then click PayPal and log in with that test buyer.

Never use a live PayPal login for sandbox testing, and never paste a real password anywhere.

---

## 📘 经验与运维手册

**[docs/PAWLOOM-PLAYBOOK.md](docs/PAWLOOM-PLAYBOOK.md)** —— 这个项目的**踩坑清单**（SQL 占位符、路由方法归属、sharecode 丢失、主题样式藏图、字段缺失白屏、邮件限流…）与**运维手册**（发布、发信通道、PayPal、回归测试）✅。

改代码前先读它，改完跑一遍回归：

```bash
node tools/regression/regress.js      # 全链路回归（真实 Chrome）
```

---

## License

[MIT](LICENSE) © 2026 Waitingcafe.

Free to use commercially, fork it, rebrand it, ship your own store. The PawLoom name,
logo, product copy and reviews are placeholders — replace them with your own brand.

## Contributing

See **[CONTRIBUTING.md](CONTRIBUTING.md)**. Short version: no build step, no new runtime
dependencies, keep `assets/js/data.js` as the single source of truth for products and
pricing, and run `node tools/regression/regress.js` before opening a PR.

## Security

`server.py` serves static files from the project root, which includes `data/` — and
`data/admin-token.txt` is the admin token. **Do not expose the backend to the internet
without a reverse proxy that blocks `data/`, `private/` and `.git/`.** Full details and
ready-to-use nginx/Caddy configs: **[docs/SECURITY.md](docs/SECURITY.md)**.
