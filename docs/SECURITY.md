# Security notes

Read this before putting the backend on a network. The backend is designed to run on
`127.0.0.1` behind a reverse proxy — it is not hardened to face the internet directly.

## The static file server serves the whole project root

`server.py` serves static files from the project directory. It blocks `private/` explicitly,
but **everything else in the project root is reachable**, including:

| Path | Risk |
|---|---|
| `data/admin-token.txt` | The admin token, in plaintext — full admin access |
| `data/view-token.txt` | The read-only token |
| `data/orders.db` | Every order: names, addresses, emails, phone numbers |
| `data/*.log` | Request logs, which may contain customer data |
| `server.py` | Your backend source |
| `.git/` | The entire repository history, including anything you committed |

**Never bind the backend to `0.0.0.0` on a machine that is reachable from the internet
without a proxy in front of it.** The default in `server.py` is `0.0.0.0`; set `HOST=127.0.0.1`
in `.env` unless you have a proxy that filters paths.

## Recommended: reverse proxy with path filtering

The simplest safe setup is a proxy that only forwards the paths the site actually needs.

### nginx

```nginx
location / {
    proxy_pass http://127.0.0.1:8931;

    # Block everything that must never be reachable
    location ~ ^/(data|private|\.git)/ { deny all; return 404; }
    location ~ \.(db|sqlite3|log|env|token\.txt)$ { deny all; return 404; }
}
```

### Caddy

```
@blocked path /data/* /private/* /.git/*
respond @blocked 404
reverse_proxy 127.0.0.1:8931
```

## If you must patch the server instead

The minimal change is to refuse to serve these prefixes. In `server.py`, in the static-file
branch, extend the existing guard:

```python
if rel.startswith("private/"):
    self._send(404, b"Not found", "text/plain; charset=utf-8")
    return
```

to:

```python
if rel.startswith("private/") or rel.startswith("data/") or rel.startswith(".git/"):
    self._send(404, b"Not found", "text/plain; charset=utf-8")
    return
```

## Tokens

- The admin token is generated with `secrets.token_urlsafe(24)` on first run and written to
  `data/admin-token.txt` with mode `600`.
- Set your own with `PL_ADMIN_TOKEN` in the environment — useful when running under a
  process manager.
- Tokens are compared with `secrets.compare_digest` (constant-time), so they are not
  vulnerable to timing attacks.
- The read-only token (`PL_VIEW_TOKEN`) grants `read` scope only.

## Passwords

Member passwords are **never stored in plaintext**. `server.py` uses
`pbkdf2_hmac("sha256", …)` with a per-user random salt (`secrets.token_hex(16)`) and
`iterations = 260000`.

## Order lookup authorisation

`GET /api/orders/<order_no>` requires the **email to match** the order. Order numbers alone
are not enough — this prevents one customer from reading another customer's order by
guessing a sequential ID.

Order writes are rate-limited per IP (20 per minute) and are idempotent by order number, so
a retry from a flaky mobile network cannot create a duplicate order.

## Payment data

The card fields in the checkout are **demo-only** and never leave the browser — there is no
server endpoint that accepts card numbers. Real payments go through PayPal.

For production payments, move PayPal order create/capture to the server
(`/api/paypal/orders`, `/api/paypal/orders/:id/capture`) and keep the secret in
`PL_PAYPAL_SECRET` — never in `data.js`, which is served to every visitor.

## Reporting a vulnerability

Please open a private security advisory on the repository rather than a public issue.
