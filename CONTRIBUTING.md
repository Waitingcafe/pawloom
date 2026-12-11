# Contributing

Thanks for considering a contribution. This is a small, dependency-light project — the
bar for a change is: **it works, and it doesn't break the thing it sits next to.**

## Setup

```bash
git clone <your fork>
cd pawloom
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 server.py
```

Only one third-party dependency: `openpyxl` (Excel export). The frontend has **no build
step and no npm install** — edit the files and reload the browser.

## Ground rules

1. **No build step.** If your change needs a bundler, it probably belongs in a different
   project. The site is plain HTML/CSS/JS served as-is.
2. **No new runtime dependencies** without discussion. `openpyxl` is the only one, and it is
   only needed for the Excel export.
3. **Keep `assets/js/data.js` the single source of truth** for products, pricing and copy.
   Adding a product should not require touching any other file.
4. **Never commit credentials.** Tokens, SMTP passwords and PayPal secrets live in the
   environment (`.env`, git-ignored) or in `data/` (git-ignored). See `.env.example`.
5. **Relative URLs only.** The site must keep working from a subdirectory on any static host.

## Running the regression suite

There is an end-to-end regression script that drives real Chrome through the whole flow:
home → product → checkout → payment gate → order capture → thank-you → account → admin.

```bash
node tools/regression/regress.js
```

It needs a local Chrome at `/Applications/GPT Chrome.app` and a running server on `:8931`.
Set `PL_SHARECODE` and `PL_ADMIN_TOKEN` in the environment first — the script reads them
from there and warns if they're missing.

## Style

- Match the surrounding code. The codebase is mostly plain JavaScript with no framework and
  Python in stdlib style — no type annotations everywhere, no clever abstractions.
- Comment *why*, not *what*. The existing code has comments explaining the reasoning behind
  non-obvious decisions; that's the house style.
- Keep HTML accessible: labelled form fields, `aria` labels on icon buttons, live-region
  toasts, visible focus rings, `prefers-reduced-motion` support.

## Before you open a PR

- [ ] The change works in a real browser, at 320 px wide as well as desktop.
- [ ] `node tools/regression/regress.js` passes (if your change touches the checkout flow).
- [ ] No credentials, no personal data, no customer emails in the diff.
- [ ] If you added a file, update the file listing in `README.md`.

## Reporting bugs

Open an issue with: what you did, what you expected, what happened, and your browser +
OS. A screenshot helps.
