/* ==========================================================================
   PawLoom — single source of truth for brand, products, pricing, policies.
   Edit prices, stock, copy here. Nothing else needs to change.
   ========================================================================== */
window.PL = window.PL || {};

PL.brand = {
  name: "PawLoom",
  tagline: "Softly made. Fiercely scratched.",
  email: "hello@pawloom.com",
  phone: "+1 (415) 555-0134",
  address: "Studio 4, 1180 Bryant Street, San Francisco, CA 94103",
  freeShipping: 75,          // USD
  taxRate: 0.0825,
  currency: "USD",
  rates: { USD: 1, EUR: 0.92, GBP: 0.79, CAD: 1.36, AUD: 1.51 },
  symbols: { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$" },
  social: { instagram: "@pawloom.com", pinterest: "@pawloom.com" },
  /* PayPal — sandbox by default. Replace clientId with your own sandbox app id
     (developer.paypal.com → Apps & Credentials), set mode:"live" and switch the
     capture call to a server endpoint before taking real money. */
  paypal: { clientId: "", currency: "USD", mode: "sandbox" }
};

/* 结账页的备用收款通道 ✅ ✅
   为什么要留：PayPal 的 SDK 走 paypal.com ✅ —— 墙内客户**根本加载不出来** ✅ ❗
   （浏览器里连一条 paypal.com 的请求都不会发出去 ✅ ✅）→ 收银台不能只有 PayPal ✅ ✅。
   这里只留一条中性的兜底：换个方式付款，或邮件索取付款链接 ✅ ✅
   —— 对任何市场都成立 ✅ ✅（不做微信/支付宝这种区域性方案 ✅ ✅）。 */
/* 支付方式开关 ✅ ✅
   card.enabled = false → 结账页**不显示卡表单** ✅ ✅：
   原来的卡通道是"测试模式" ✅ ✅（只校验卡号长度 ✅ ✅）→ 会做出
   "显示已付款、实际没收到钱"的假单 ✅ ❗❗ → 真实店铺不能留 ✅ ✅。
   以后接了真实卡通道（Stripe ✅ ✅）再打开 ✅ ✅。 */
PL.payments = { card: { enabled: false } };

PL.checkoutFallback = {
  enabled: true,
  heading: "PayPal not loading?",
  body: "PayPal needs a direct connection to paypal.com, and some networks or extensions block it. If that is you, pay another way or write to us and we will send you a payment link.",
  email: "hello@pawloom.com",
  note: "We reply within a few hours and keep your basket exactly as you left it."
};
PL.discounts = {
  WELCOME10: { type: "percent", value: 10, label: "10% off your first order" },
  PAWLOOM15: { type: "percent", value: 15, label: "15% off everything" },
  FREESHIP:  { type: "shipping", value: 0, label: "Free shipping" },
  BUNDLE20:  { type: "percent", value: 20, label: "20% off orders over $150", min: 150 }
};

PL.shippingMethods = [
  { id: "standard", label: "Standard tracked", eta: "5–8 business days", price: 6 },
  { id: "express", label: "Express tracked", eta: "2–3 business days", price: 18 },
  { id: "studio", label: "Studio pickup", eta: "Ready in 2 hours · San Francisco", price: 0 }
];

PL.countries = [
  "United States", "Canada", "United Kingdom", "Ireland", "Germany", "France",
  "Netherlands", "Belgium", "Spain", "Italy", "Portugal", "Sweden", "Norway",
  "Denmark", "Poland", "Switzerland", "Austria", "Czechia", "Australia",
  "New Zealand", "Japan", "South Korea", "Singapore", "Hong Kong SAR",
  "Taiwan", "United Arab Emirates"
];

PL.collections = [
  { id: "scratchers", title: "Scratchers", blurb: "Sisal, bouclé and corrugated surfaces that save your sofa.", image: "assets/img/everyday-mat.svg" },
  { id: "blankets", title: "Blankets", blurb: "Wool, cotton and waffle weaves for laps and long naps.", image: "assets/img/marshmallow.svg" },
  { id: "custom", title: "Made to order", blurb: "Your size, your weave, your colour — produced in 10 days.", image: "assets/img/custom-mat.svg" }
];

/* prices in USD ---------------------------------------------------------- */
PL.products = [
  {
    id: "monstera-mat",
    tile: "#DCE3D6",
    tileBar: "#C7D2BE",
    title: "The Monstera Sisal Mat",
    subtitle: "Hand-woven sisal in a monstera pattern",
    category: "scratchers",
    price: 39.9,
    badge: "Studio find",
    rating: 4.9, reviewCount: 86,
    stock: 18,
    images: ["assets/img/monstera-mat.jpg", "assets/img/monstera-mat-2.jpg"],
    colors: [
      { name: "Leaf", hex: "#8fa07a" },
      { name: "Sage", hex: "#a9cfc0" },
      { name: "Oat", hex: "#e8d8c9" }
    ],
    sizes: [
      { label: "Small", note: "45 × 35 cm", delta: -6 },
      { label: "Medium", note: "60 × 45 cm", delta: 0 },
      { label: "Large", note: "75 × 55 cm", delta: 12 }
    ],
    material: "Hand-woven sisal on a cotton-backed felt core",
    specs: { durability: 5, softness: 2, thickness: 3, mess: 1 },
    blurb: "A monstera pattern, woven by hand in sisal. Each mat is cut and stitched to its own shape, so no two are identical.",
    details: [
      "Leaf silhouette hand-cut and edge-bound with cotton tape",
      "Dense sisal weave — built for scratching, not snagging",
      "Nonslip recycled-felt backing",
      "Every leaf varies slightly; yours will be the only one"
    ],
    story: "One of our studio cats insisted on sleeping on the windowsill, so we wove her a leaf.",
    reviews: [
      { name: "Dani O.", rating: 5, title: "He sleeps on it, not next to it", body: "The leaf shape is the whole trick — my cat claims it as a bed, and the sisal underneath still does the scratching.", date: "2026-10-12", verified: true },
      { name: "Priya M.", rating: 5, title: "Handmade, and it shows", body: "You can see the weave direction changes around the lobes. Nothing off the shelf looks like this.", date: "2026-09-20", verified: true },
      { name: "Marcus T.", rating: 4, title: "Beautiful, smaller than it looks", body: "Gorgeous shape but check the size carefully — the large is still a mat, not a rug.", date: "2026-08-30", verified: true }
    ]
  },
  {
    id: "scallop-mat",
    tile: "#D9D8E6",
    tileBar: "#C4C2D8",
    title: "The Scallop Mat",
    subtitle: "Two shells, hand-woven in indigo",
    category: "scratchers",
    price: 39.9,
    badge: "Small batch",
    rating: 4.8, reviewCount: 64,
    stock: 12,
    images: ["assets/img/shell-mat.jpg", "assets/img/shell-mat-2.jpg"],
    colors: [
      { name: "Indigo", hex: "#6f6ea3" },
      { name: "Sage", hex: "#a9cfc0" },
      { name: "Oat", hex: "#e8d8c9" }
    ],
    sizes: [
      { label: "Small", note: "45 × 30 cm", delta: -6 },
      { label: "Medium", note: "60 × 40 cm", delta: 0 },
      { label: "Large", note: "75 × 50 cm", delta: 12 }
    ],
    material: "Hand-woven sisal with indigo-dyed cotton border",
    specs: { durability: 4, softness: 3, thickness: 3, mess: 1 },
    blurb: "Two scallop shells woven on indigo ground, with a hand-drawn scroll border around the edge. A small batch — we weave them one at a time.",
    details: [
      "Indigo-dyed cotton scroll border, drawn by hand",
      "Two shell motifs woven into the face of the mat",
      "Nonslip recycled-felt backing",
      "Small batch — colours and weave vary slightly piece to piece"
    ],
    story: "Brought back from a walk on the Oregon coast, and translated into something a cat can actually use.",
    reviews: [
      { name: "Hana S.", rating: 5, title: "The scroll border is the detail", body: "The little curled border around the edge took weeks to get right. It reads as a framed piece of the sea.", date: "2026-10-05", verified: true },
      { name: "Owen B.", rating: 5, title: "Two shells, two cats", body: "They each claimed a shell within an hour. The indigo ground hides fur surprisingly well.", date: "2026-09-11", verified: true },
      { name: "Clara V.", rating: 4, title: "Handmade, so small variations", body: "Mine is a touch narrower than the photo suggests — which I actually like.", date: "2026-08-08", verified: true }
    ]
  },
  {
    id: "travel-fold",
    tile: "#F0C9C0",
    tileBar: "#E6BAB0",
    title: "Travel Fold",
    subtitle: "Folds flat, goes anywhere",
    category: "scratchers",
    price: 0.1,          /* 0.1 USD — live payment test price */
    compareAt: 48,       /* 划线价：显示促销，促销后仍为 0.1 */
    rating: 4.9, reviewCount: 77,
    stock: 88,
    images: ["assets/img/travel-fold.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Clay", hex: "#e0afa4" }
    ],
    sizes: [{ label: "One size", note: "40 × 30 cm", delta: 0 }],
    material: "Woven sisal on a folding felt core",
    specs: { durability: 3, softness: 3, thickness: 2, mess: 1 },
    blurb: "Rolls into a tote for weekends away. Unfolds into a rigid little mat that keeps hotel furniture intact.",
    details: [
      "Three-panel folding core",
      "Cotton carry strap",
      "Wipeable backing",
      "Weighs 480 g"
    ],
    story: "Made after a customer asked us to ship a scratcher to a rental in Lisbon. It needed to fit in hand luggage, so it folds.",
    reviews: [
      { name: "Iris W.", rating: 5, title: "Lives in my suitcase", body: "Two hotel stays, no shredded curtains. Worth every penny.", date: "2026-09-26", verified: true }
    ]
  },
  {
    id: "everyday-mat",
    tile: "#EDE2D6",
    tileBar: "#E3D4C4",
    title: "The Everyday Mat",
    subtitle: "Recycled sisal, double-sided",
    category: "scratchers",
    price: 48, compareAt: 58,
    badge: "Bestseller",
    rating: 4.8, reviewCount: 214,
    stock: 64,
    images: ["assets/img/everyday-mat.svg", "assets/img/everyday-mat-2.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Clay", hex: "#e0afa4" },
      { name: "Sage", hex: "#a9cfc0" },
      { name: "Charcoal", hex: "#93827a" }
    ],
    sizes: [
      { label: "Small", note: "50 × 35 cm", delta: -8 },
      { label: "Medium", note: "60 × 40 cm", delta: 0 },
      { label: "Large", note: "80 × 50 cm", delta: 14 }
    ],
    material: "Recycled sisal weave on a cotton-backed felt core",
    specs: { durability: 5, softness: 2, thickness: 3, mess: 1 },
    blurb: "The mat that started it all. Tight sisal weave on both faces, stitched edge tape, and a nonslip felt back that stays put on hardwood.",
    details: [
      "Double-sided sisal weave — flip it when one face wears",
      "Nonslip recycled-felt backing, no adhesive needed",
      "Edge bound with cotton tape and a double stitch",
      "Vacuum or brush to refresh; spot clean only"
    ],
    story: "We made the first Everyday Mat for a studio cat called Miso who refused every scratcher we bought. Sixteen weaves later, this one stayed. It is still cut and bound by hand in our San Francisco studio, in runs of forty.",
    reviews: [
      { name: "Nadia R.", rating: 5, title: "Finally, the sofa is safe", body: "Three cats, one mat, zero interest in my couch since March. The sisal is dense but not rough on paws.", date: "2026-09-18", verified: true },
      { name: "Tom H.", rating: 5, title: "Looks like a rug, works like a scratcher", body: "Bought the large in oat for the living room. Nobody guesses it is cat furniture.", date: "2026-08-02", verified: true },
      { name: "Priya M.", rating: 4, title: "Great, wish it were wider", body: "My big boy hangs off the medium. Ordering the large next time.", date: "2026-07-21", verified: true }
    ]
  },
  {
    id: "cloud-loop",
    tile: "#E7AFA4",
    tileBar: "#DDA297",
    title: "Cloud Loop Scratcher",
    subtitle: "Bouclé round, low profile",
    category: "scratchers",
    price: 62,
    badge: "New",
    rating: 4.9, reviewCount: 96,
    stock: 28,
    images: ["assets/img/cloud-loop.svg", "assets/img/cloud-loop-2.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Moss", hex: "#8fbcae" },
      { name: "Ink", hex: "#4d443f" }
    ],
    sizes: [
      { label: "Round 44", note: "Ø 44 cm", delta: -12 },
      { label: "Round 52", note: "Ø 52 cm", delta: 0 }
    ],
    material: "Bouclé loop pile over a compressed sisal core",
    specs: { durability: 4, softness: 4, thickness: 4, mess: 1 },
    blurb: "A soft-looking circle that hides a hard-working sisal core. Sits low, tucks under a chair, and gives cats somewhere to stretch out after the scratching is done.",
    details: [
      "Bouclé loop pile, tightly needled so claws catch",
      "Compressed sisal core holds its shape",
      "Felt base protects floors",
      "Rotate monthly for even wear"
    ],
    story: "The Cloud Loop came from a customer question: can a scratcher look like something you would actually put in a living room? We wrapped a sisal core in the same bouclé we use for our cat-nap blankets.",
    reviews: [
      { name: "Ellis K.", rating: 5, title: "Beautiful object", body: "Guests sit on it before they realise. Cat loves the deep pile.", date: "2026-09-04", verified: true },
      { name: "Marta L.", rating: 5, title: "Held up for six months", body: "Daily use by two cats, still tight. Vacuuming brings it right back.", date: "2026-06-12", verified: true }
    ]
  },
  {
    id: "ripple-wave",
    tile: "#D3E7E1",
    tileBar: "#C4DBD4",
    title: "Ripple Wave Mat",
    subtitle: "Corrugated core, wool face",
    category: "scratchers",
    price: 54,
    rating: 4.7, reviewCount: 141,
    stock: 41,
    images: ["assets/img/ripple-wave.svg", "assets/img/ripple-wave-2.svg"],
    colors: [
      { name: "Moss", hex: "#8fbcae" },
      { name: "Oat", hex: "#e8d8c9" }
    ],
    sizes: [
      { label: "Medium", note: "70 × 45 cm", delta: 0 },
      { label: "Large", note: "90 × 55 cm", delta: 16 }
    ],
    material: "Corrugated recycled board under a wool-blend face",
    specs: { durability: 3, softness: 3, thickness: 5, mess: 4 },
    blurb: "Deep waves give claws somewhere to dig. The corrugated core is replaceable, so the wool face outlives the scratching surface.",
    details: [
      "Replaceable corrugated core — order refills any time",
      "Wool-blend face, stitched not glued",
      "Captures loose paper dust in the channel",
      "Flip and rotate to extend core life"
    ],
    story: "Corrugated board is the most satisfying thing a cat can shred, and the least attractive thing to leave in a hallway. We hid it under a wool face and made it swappable.",
    reviews: [
      { name: "Bea C.", rating: 5, title: "The wave is the trick", body: "My cat digs into the ridges in a way she never did on flat cardboard.", date: "2026-08-30", verified: true },
      { name: "Jon P.", rating: 4, title: "Sheds a little", body: "Some paper bits collect around it. Worth it for how much they use it.", date: "2026-05-19", verified: true }
    ]
  },
  {
    id: "wall-panel",
    tile: "#EFD5CC",
    tileBar: "#E5C6BC",
    title: "Wall Panel",
    subtitle: "Wall-mounted sisal, oak frame",
    category: "scratchers",
    price: 72,
    rating: 4.8, reviewCount: 58,
    stock: 19,
    images: ["assets/img/wall-panel.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Charcoal", hex: "#93827a" }
    ],
    sizes: [
      { label: "Slim", note: "35 × 70 cm", delta: -10 },
      { label: "Tall", note: "45 × 80 cm", delta: 0 }
    ],
    material: "Woven sisal on an FSC oak frame",
    specs: { durability: 5, softness: 2, thickness: 2, mess: 1 },
    blurb: "Vertical scratching, off the floor. Two French cleats and four screws, and the panel takes the abuse instead of your doorframe.",
    details: [
      "Solid FSC oak frame, hand-wrapped sisal",
      "French cleat mount included, holds 30 kg",
      "Sits 3 cm off the wall for a full stretch",
      "Indoor use; wipe with a damp cloth"
    ],
    story: "Cats stretch when they scratch. A flat mat asks them to crouch; a wall panel lets them reach. Ours is framed like a print because that is where it ends up living.",
    reviews: [
      { name: "Ruth A.", rating: 5, title: "Saved the doorframe", body: "Mounted at shoulder height in a hallway. Instant conversion.", date: "2026-07-08", verified: true }
    ]
  },
  {
    id: "corner-arc",
    tile: "#E5C3B9",
    tileBar: "#DBB7AC",
    title: "Corner Arc",
    subtitle: "Slim corner scratcher",
    category: "scratchers",
    price: 58,
    rating: 4.6, reviewCount: 33,
    stock: 0,
    images: ["assets/img/corner-arc.svg"],
    colors: [{ name: "Oat", hex: "#e8d8c9" }],
    sizes: [{ label: "One size", note: "30 × 70 cm", delta: 0 }],
    material: "Sisal on a moulded recycled frame",
    specs: { durability: 4, softness: 3, thickness: 2, mess: 1 },
    blurb: "Fits into a corner without eating floor space. Two faces of sisal and a curved back that hugs the wall.",
    details: [
      "Corner-fit moulded frame",
      "Sisal on two faces",
      "Adhesive-free tension mount",
      "Slim enough for narrow hallways"
    ],
    story: "Designed for a 38 m² apartment where every centimetre counted. The curve is there so the panel meets both walls without a gap.",
    reviews: [
      { name: "Sofia N.", rating: 5, title: "Perfect for a small flat", body: "Tucked into the hallway corner, invisible until you need it.", date: "2026-04-11", verified: true }
    ]
  },
  {
    id: "studio-mat",
    tile: "#EBD0C6",
    tileBar: "#E1C1B6",
    title: "Studio Mat",
    subtitle: "Three colourways, one weave",
    category: "scratchers",
    price: 42,
    rating: 4.7, reviewCount: 188,
    stock: 52,
    images: ["assets/img/studio-clay.svg", "assets/img/studio-sage.svg", "assets/img/studio-charcoal.svg"],
    colors: [
      { name: "Clay", hex: "#e0afa4" },
      { name: "Sage", hex: "#a9cfc0" },
      { name: "Charcoal", hex: "#93827a" }
    ],
    sizes: [{ label: "One size", note: "60 × 40 cm", delta: 0 }],
    material: "Dyed sisal weave, cotton bound edge",
    specs: { durability: 4, softness: 2, thickness: 3, mess: 1 },
    blurb: "The Everyday Mat in three dyed colourways, made in small batches so the tones stay deep.",
    details: [
      "Small-batch dyed sisal",
      "Cotton bound edge",
      "Nonslip felt backing",
      "Colour may shift slightly between batches"
    ],
    story: "A dye run for a photo shoot became a permanent product. Three tones, one weave, no restock guarantees — we dye when the studio has time.",
    reviews: [
      { name: "Cam D.", rating: 5, title: "The sage is gorgeous", body: "Deeper in person than on screen, in a good way.", date: "2026-08-15", verified: true }
    ]
  },
  {
    id: "palm-throw",
    tile: "#E8D2D6",
    tileBar: "#D4B4BC",
    title: "The Palm Throw",
    subtitle: "Faux cashmere, ruby with a woven motif",
    category: "blankets",
    price: 168,
    badge: "Made to order",
    rating: 4.9, reviewCount: 41,
    stock: 6,
    images: ["assets/img/made-to-order-throw.jpg", "assets/img/palm-throw-beach.jpg"],
    colors: [
      { name: "Ruby", hex: "#8C3A4A" },
      { name: "Clay", hex: "#874A40" },
      { name: "Indigo", hex: "#6f6ea3" }
    ],
    sizes: [
      { label: "Narrow", note: "40 × 140 cm", delta: -18 },
      { label: "Classic", note: "40 × 160 cm", delta: 0 },
      { label: "Long", note: "40 × 180 cm", delta: 22 }
    ],
    material: "Faux cashmere with a woven palm motif",
    details: [
      "40 × 160 cm · faux cashmere",
      "Woven palm motif, hand-finished edge",
      "Machine wash cold, dry flat, no tumble heat"
    ],
    specs: { durability: 4, softness: 5, thickness: 3, mess: 1 },
    blurb: "A made-to-order throw in faux cashmere, shaped like a surfboard runner and woven with a palm motif. Choose the size, the colour and the motif — we send a proof within 48 hours and cut nothing until you say yes.",
    reviews: [
      { name: "Rin A.", rating: 5, title: "The shape is exactly right", body: "Bought it for the beach house and it looks like it was made for it.", date: "2026-10-02", verified: true }
    ]
  },
  {
    id: "marshmallow",
    tile: "#E9B4AB",
    tileBar: "#DFA79D",
    title: "Marshmallow Throw",
    subtitle: "Brushed cotton, both sides",
    category: "blankets",
    price: 86, compareAt: 98,
    badge: "Bestseller",
    rating: 4.9, reviewCount: 312,
    stock: 37,
    images: ["assets/img/marshmallow.svg", "assets/img/marshmallow-2.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Rose Clay", hex: "#e0afa4" },
      { name: "Sage", hex: "#a9cfc0" }
    ],
    sizes: [
      { label: "Throw", note: "130 × 170 cm", delta: 0 },
      { label: "Large", note: "180 × 220 cm", delta: 34 }
    ],
    material: "100% brushed organic cotton, 380 gsm",
    specs: { durability: 4, softness: 5, thickness: 4, mess: 1 },
    blurb: "Brushed on both faces so it feels broken-in from the first wash. Heavy enough to stay put on a sofa, light enough to sleep under.",
    details: [
      "380 gsm brushed organic cotton",
      "Both faces brushed for softness",
      "Hand-tied fringe, 8 cm",
      "Machine wash cold, tumble low"
    ],
    story: "We wanted a blanket that felt like the inside of a well-loved hoodie. Two brushing passes later, this is it. Woven in a family mill in Portugal that has run the same looms since 1962.",
    reviews: [
      { name: "Hana S.", rating: 5, title: "Stolen by the cat", body: "I bought it for the sofa. It is now a cat bed with a person attached.", date: "2026-09-29", verified: true },
      { name: "Marcus O.", rating: 5, title: "Weight is perfect", body: "Not a weighted blanket, but it drapes and stays. Washed twice, no pilling.", date: "2026-07-14", verified: true },
      { name: "Lena F.", rating: 4, title: "Sheds a bit at first", body: "First wash had some lint. Fine after that, and very soft.", date: "2026-06-30", verified: true }
    ]
  },
  {
    id: "herringbone",
    tile: "#D8E9E3",
    tileBar: "#C8DDD6",
    title: "Herringbone Wool Throw",
    subtitle: "Recycled wool, woven in small runs",
    category: "blankets",
    price: 128,
    badge: "Low stock",
    rating: 4.8, reviewCount: 89,
    stock: 9,
    images: ["assets/img/herringbone.svg", "assets/img/herringbone-2.svg"],
    colors: [
      { name: "Moss", hex: "#8fbcae" },
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Ink", hex: "#4d443f" }
    ],
    sizes: [{ label: "Throw", note: "140 × 190 cm", delta: 0 }],
    material: "70% recycled wool, 30% recycled cotton",
    specs: { durability: 5, softness: 4, thickness: 4, mess: 1 },
    blurb: "A proper herringbone in recycled wool. Warm without weight, with the kind of texture that makes a room look finished.",
    details: [
      "70% recycled wool / 30% recycled cotton",
      "Woven herringbone, 1.4 kg",
      "Hand-knotted fringe",
      "Dry clean or hand wash cold"
    ],
    story: "The yarn is spun from mill offcuts in Biella — the same waste stream that would otherwise be shredded for insulation. It is the warmest thing we make.",
    reviews: [
      { name: "Greta V.", rating: 5, title: "Heirloom quality", body: "The weave is dense and even. Feels like something from a much more expensive shop.", date: "2026-08-22", verified: true }
    ]
  },
  {
    id: "ribbed-knit",
    tile: "#EDBBB1",
    tileBar: "#E3ADA2",
    title: "Ribbed Knit Blanket",
    subtitle: "Organic cotton, chunky rib",
    category: "blankets",
    price: 98,
    rating: 4.6, reviewCount: 64,
    stock: 23,
    images: ["assets/img/ribbed-knit.svg"],
    colors: [
      { name: "Clay", hex: "#e0afa4" },
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Ink", hex: "#4d443f" }
    ],
    sizes: [{ label: "Throw", note: "120 × 160 cm", delta: 0 }],
    material: "100% organic cotton, 7-gauge rib",
    specs: { durability: 4, softness: 5, thickness: 5, mess: 1 },
    blurb: "A chunky rib that traps warmth and looks good thrown over the back of anything. Heavier than it looks.",
    details: [
      "7-gauge organic cotton rib",
      "Hand-finished edges",
      "1.1 kg",
      "Machine wash cold, dry flat"
    ],
    story: "Knitted on vintage 7-gauge machines in a small workshop outside Porto. Each blanket takes about ninety minutes to run.",
    reviews: [
      { name: "Owen T.", rating: 4, title: "Cosy and heavy", body: "The rib is deep and squishy. Slightly shorter than I expected.", date: "2026-05-02", verified: true }
    ]
  },
  {
    id: "waffle-summer",
    tile: "#F1E0D2",
    tileBar: "#E7D0BE",
    title: "Waffle Summer Throw",
    subtitle: "Cotton waffle, breathable",
    category: "blankets",
    price: 74,
    rating: 4.7, reviewCount: 121,
    stock: 45,
    images: ["assets/img/waffle-summer.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Sage", hex: "#a9cfc0" },
      { name: "Terracotta", hex: "#e0afa4" }
    ],
    sizes: [{ label: "Throw", note: "130 × 170 cm", delta: 0 }],
    material: "100% cotton waffle weave, 260 gsm",
    specs: { durability: 4, softness: 4, thickness: 3, mess: 1 },
    blurb: "Open waffle structure that breathes in summer and layers in winter. Gets softer every wash.",
    details: [
      "260 gsm cotton waffle",
      "Breathable open weave",
      "Mitred corners, no fringe",
      "Machine wash warm"
    ],
    story: "Our warm-weather answer to the Marshmallow. Same mill, half the weight, twice the airflow.",
    reviews: [
      { name: "Dana P.", rating: 5, title: "Summer essential", body: "Light enough for July, still feels like a blanket.", date: "2026-07-30", verified: true }
    ]
  },
  {
    id: "cat-nap",
    tile: "#E9ECDF",
    tileBar: "#DDE1D0",
    title: "Cat Nap Blanket",
    subtitle: "Bouclé pet blanket",
    category: "blankets",
    price: 42,
    rating: 4.8, reviewCount: 156,
    stock: 61,
    images: ["assets/img/cat-nap.svg", "assets/img/cat-nap-2.svg"],
    colors: [
      { name: "Oat", hex: "#e8d8c9" },
      { name: "Moss", hex: "#8fbcae" },
      { name: "Ink", hex: "#4d443f" }
    ],
    sizes: [
      { label: "Small", note: "70 × 50 cm", delta: 0 },
      { label: "Large", note: "100 × 70 cm", delta: 14 }
    ],
    material: "Bouclé cotton pile, 420 gsm",
    specs: { durability: 4, softness: 5, thickness: 4, mess: 1 },
    blurb: "A washable bouclé square that goes in every cat bed, carrier and car seat. Machine washable, which matters.",
    details: [
      "420 gsm bouclé cotton",
      "Fits standard carriers and beds",
      "Machine wash hot, tumble low",
      "Oeko-Tex certified dye"
    ],
    story: "The first thing we ever made, for a cat who would only sleep on a particular jumper. It is still the blanket we sell the most of.",
    reviews: [
      { name: "June B.", rating: 5, title: "Buy two", body: "One in the carrier, one in the bed. Washes beautifully.", date: "2026-09-11", verified: true }
    ]
  }
];

/* custom order pricing (USD) -------------------------------------------- */
PL.custom = {
  bases: [
    { id: "mat", title: "Custom mat", price: 68, image: "assets/img/custom-mat.svg" },
    { id: "blanket", title: "Custom blanket", price: 108, image: "assets/img/custom-blanket.svg" }
  ],
  sizes: {
    mat: [
      { id: "s", label: "Small", note: "50 × 35 cm", delta: 0 },
      { id: "m", label: "Medium", note: "60 × 40 cm", delta: 12 },
      { id: "l", label: "Large", note: "80 × 50 cm", delta: 28 },
      { id: "xl", label: "Extra large", note: "100 × 60 cm", delta: 46 }
    ],
    blanket: [
      { id: "s", label: "Small", note: "100 × 130 cm", delta: 0 },
      { id: "m", label: "Medium", note: "130 × 170 cm", delta: 20 },
      { id: "l", label: "Large", note: "160 × 200 cm", delta: 44 }
    ]
  },
  weaves: [
    { id: "sisal", label: "Sisal weave", note: "Dense, crisp, high durability", delta: 0 },
    { id: "boucle", label: "Bouclé", note: "Soft loop pile", delta: 14 },
    { id: "waffle", label: "Waffle", note: "Breathable, light", delta: 10 },
    { id: "herringbone", label: "Herringbone", note: "Warm wool blend", delta: 18 }
  ],
  colors: [
    { id: "oat", label: "Oat", hex: "#e8d8c9" },
    { id: "clay", label: "Clay", hex: "#e0afa4" },
    { id: "sage", label: "Sage", hex: "#a9cfc0" },
    { id: "ink", label: "Ink", hex: "#93827a" },
    { id: "match", label: "Colour match", note: "Send us a photo, +$22", hex: "#e3cdb9", delta: 22 }
  ],
  patterns: [
    { id: "plain", label: "Plain", delta: 0 },
    { id: "stripe", label: "Stripe", delta: 8 },
    { id: "windowpane", label: "Windowpane", delta: 8 },
    { id: "paw", label: "Paw repeat", delta: 12 }
  ],
  extras: [
    { id: "monogram", label: "Embroidered name", note: "Up to 12 characters", delta: 12 },
    { id: "giftwrap", label: "Gift wrap & card", note: "Recycled kraft, cotton ribbon", delta: 6 },
    { id: "rush", label: "Rush production", note: "Ships in 4 days instead of 10", delta: 18 }
  ]
};

PL.faqs = [
  { q: "How long does shipping take?", a: "In-stock pieces leave the studio in 1–2 business days. Standard tracked delivery is 5–8 business days; express is 2–3. Made-to-order pieces add 10 business days of production before dispatch. Every order gets a tracking link.", cat: "Shipping" },
  { q: "Do you ship outside the United States?", a: "Yes — we ship to 26 countries. Duties and taxes are calculated at checkout for the EU, UK, Canada and Australia, and shown before you pay. If your country is not listed, email hello@pawloom.com and we will quote a rate.", cat: "Shipping" },
  { q: "What is your free shipping threshold?", a: "Orders over $75 ship free with standard tracked delivery. The cart shows how much is left before you qualify.", cat: "Shipping" },
  { q: "Can I return a scratcher my cat ignored?", a: "Yes. Our 30-night scratch test covers it: if your cat will not use it, tell us within 30 days and we will refund the piece or swap the weave. Return shipping is on us in the US and EU. Blankets must be unused and unwashed for change-of-mind returns.", cat: "Returns" },
  { q: "How do I clean a sisal mat?", a: "Vacuum with a brush head, or knock it against a wall outside. Spot clean with a damp cloth and mild soap. Never soak sisal — it warps. Corrugated cores in the Ripple Wave are replaceable and can be composted.", cat: "Care" },
  { q: "How do I wash a wool blanket?", a: "Hand wash cold or dry clean. Use a wool detergent, never wring, and dry flat away from direct heat. Cotton and bouclé blankets are machine washable — cold for brushed cotton, warm for waffle.", cat: "Care" },
  { q: "How does made-to-order work?", a: "Choose a base, size, weave, colour and pattern in the studio configurator. We email a digital proof within 48 hours. Nothing is cut until you approve it. Production takes 10 business days, then shipping.", cat: "Custom" },
  { q: "Can you match a colour from a photo?", a: "Yes — pick Colour match and upload a photo at checkout or email it to us. We dye to the closest achievable tone and send a photo of the sample before cutting. Colour matching adds $22 and 3 days.", cat: "Custom" },
  { q: "Is the sisal safe for kittens?", a: "Sisal is a natural fibre and safe to chew in small amounts. Our dyes are Oeko-Tex certified and formaldehyde-free. Supervise kittens with any loose fringe, and trim it if it starts to unravel.", cat: "Product" },
  { q: "Do you offer trade or wholesale pricing?", a: "We do — 25% off for interior designers, veterinary clinics and cafés, from 6 pieces. Email hello@pawloom.com with your business details.", cat: "Product" },
  { q: "Can I change my order after placing it?", a: "Until it enters production, yes. In-stock orders can be changed within 2 hours of payment. Made-to-order pieces can be changed until you approve the proof.", cat: "Orders" },
  { q: "Which payment methods do you accept?", a: "Visa, Mastercard, Amex, Apple Pay, Google Pay, PayPal and Shop Pay. Everything is processed over TLS 1.3 and we never store card numbers.", cat: "Orders" }
];

PL.reviews = [
  { quote: "Miso destroyed every scratcher we bought. The Everyday Mat is the only one that survived — and it still looks like a rug, not cat furniture.", name: "Nadia R.", city: "Portland, OR", stars: 5, product: "The Everyday Mat" },
  { quote: "The Marshmallow Throw is the softest thing in the house, and there is a lot of competition from the cat.", name: "Hana S.", city: "Brooklyn, NY", stars: 5, product: "Marshmallow Throw" },
  { quote: "Ordered a custom 90 cm mat in clay for a window seat. The proof arrived in two days and the fit is exact.", name: "Priya M.", city: "Austin, TX", stars: 5, product: "Custom order" }
];
