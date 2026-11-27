# Security

## What this service is, and what follows from that

A public, read-only research tool. Two unauthenticated `GET` endpoints over
de-identified data that is already published, plus a static single-page app.

There are no accounts, no sessions, no writes, no uploads, no payments and no
personal data. That rules out most of the familiar web vulnerability classes
outright — there is no session to hijack, no privilege to escalate, no record
to tamper with, no CSRF because nothing changes state. What is left is a
shorter and more specific list:

| Risk | Where it is addressed |
|------|----------------------|
| Crafted notation making the parser misbehave | `server/variant.py` — input bounded before anything allocates |
| An exception leaking internals in a traceback | `server/security.py` — catch-all handler, JSON only |
| Browser mis-handling a response, or the page being framed | Security headers on both tiers |
| A flood exhausting a small instance | Per-address rate limit, gunicorn request limits |
| A dependency with a known flaw | Everything pinned; audits below |
| A credential in the repository | Never committed; see *Secrets* |

## Input handling

The scoring endpoint is the only place arbitrary input meets non-trivial logic,
so it got the most attention.

The parser was measured against pathological inputs — long runs of letters,
alternating letters and digits, strings shaped to bait the range patterns into
backtracking, deep chains of variants in cis, nested parentheses, enormous
coordinates. The worst case was **0.3 ms**; there is no catastrophic
backtracking in these patterns. Probing for that was the point, rather than
assuming it.

It did surface three real defects, all now fixed and covered by tests:

- A run of more than 4300 digits reached `int()`, which refuses to convert it
  and raised `ValueError` — not a `VariantParseError`, so it escaped the
  endpoint's handler as a **500 with a full Werkzeug traceback page**.
- `p.Arg99999Cys` scored happily. Wolframin is 890 amino acids long. Only
  single-base coding substitutions were range-checked, because those go through
  `substitute()`, which returns `None` past the end of the CDS; protein notation
  and every coding range reached the classifier unchecked.
- `c.1_999999999999del` likewise scored, reporting residues `1-333333333333`.

The limits now applied, in order:

| Limit | Value | Why |
|-------|-------|-----|
| `MAX_NOTATION_LENGTH` | 200 | Longest registry allele is 26 characters |
| `MAX_ALLELE_LENGTH` | 600 | `parse_allele` splits before `parse` sees a piece, so the chain needs its own bound |
| `MAX_CIS_VARIANTS` | 6 | Real complex alleles carry two |
| Residue range | 1–890 | Checked centrally in `Variant.__init__`, so every parse path is covered rather than each branch separately |
| `--limit-request-line` | 2048 | Refused by gunicorn before application code runs |
| `MAX_CONTENT_LENGTH` | 16 kB | Nothing here should arrive with a body at all |

The endpoint also checks length itself before parsing. That is deliberate
duplication: the limit should be visible at the edge where untrusted input
arrives, not only deep inside the parser.

## Headers

**API** (`server/security.py`) — the API serves JSON to one known front end and
is never rendered as a document, so its policy denies everything:
`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action
'none'`, plus `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
no-referrer`, a `Permissions-Policy` turning off camera, microphone and
location, and the cross-origin isolation headers.

HSTS is sent **only over HTTPS**. Sending it from a plain-HTTP development
server would pin `localhost` to HTTPS in that browser's cache and make the dev
server unreachable — a footgun worth avoiding deliberately.

No `Server` header is set from the application. Gunicorn writes its own at the
WSGI layer and overwrites anything Flask sets, so doing it here only produced a
duplicate header on the development server. Gunicorn 23 already sends a bare
`Server: gunicorn` with no version.

**Frontend** (`client/vercel.json`) — a real Content-Security-Policy, which the
site had none of:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data:; font-src 'self';
connect-src 'self' https://severity-scoring.onrender.com;
frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';
frame-ancestors 'none'; upgrade-insecure-requests
```

**The `connect-src` origin is hard-coded and nothing checks it.** The client
reads its API base from `REACT_APP_API_URL` in the hosting environment; this
policy names the same origin literally. If either moves without the other, the
browser blocks every request and the only symptom is a failed fetch with
nothing in it to explain why. Three things have to agree: `REACT_APP_API_URL`,
this `connect-src`, and the server's `CORS_ORIGINS`.

`script-src 'self'` with no `'unsafe-inline'` is possible because the build
emits **zero inline scripts** — verified against `build/index.html`, not
assumed. `'unsafe-inline'` is needed for `style-src` only because React
`style={{…}}` and d3's `.style()` write inline style attributes; that permits
style injection, not script execution.

This policy was tested by serving the real production build behind these exact
headers and exercising both pages: the registry rendered 213 rows and 258 chart
marks, and the calculator scored a genotype and loaded its cohort comparison,
with **no console output at all**. A policy that breaks the app is worse than
no policy, so it was verified rather than declared.

## Rate limiting

A fixed-window counter per client address, 120 requests per 60 seconds,
configurable through `RATE_LIMIT_REQUESTS` and `RATE_LIMIT_WINDOW`. Generous
for real use — a session is one registry fetch plus a score per click.

It is in-process and dependency-free because the service runs as a single
gunicorn worker, so there is no second process whose counts would need sharing,
and operating Redis would be a larger thing than the problem warrants. **If this
is ever scaled past one worker, this is the piece to replace**, because the
counts would become per-worker.

Addresses are evicted once their window lapses, so a stream of distinct clients
cannot grow the table without bound. Being hand-written, it has its own tests
(`server/tests/test_security.py`) covering the boundary, per-client isolation,
the sliding window, eviction, and that an evicted client starts fresh rather
than blocked.

**The address resolution was wrong when first deployed, and it is worth saying
how that was caught.** The first version keyed on `request.remote_addr` after
`ProxyFix(x_for=1)`, which takes the rightmost `X-Forwarded-For` entry. That is
correct behind exactly one proxy. This deployment has two — Cloudflare, then an
internal load balancer — so the rightmost entry was the balancer, and the
balancer differs between requests. One client got a fresh key each time, so a
flood spread across buckets and the limit never engaged.

Local tests passed throughout, because locally there is no proxy at all. It was
found by firing a burst at the deployed service: **150 requests drew 150
successes**, where the same burst locally drew seventeen refusals. The access
log then showed one client logged as `10.28.69.147`, `10.27.103.156` and
`10.27.234.215` in consecutive requests.

`client_key()` now prefers `CF-Connecting-IP`, which the edge overwrites and a
client cannot forge, and otherwise takes the **first** `X-Forwarded-For` entry,
which names the original caller. That entry is client-settable, so someone
determined can still vary it — but this is flood control, not authentication,
and the property that matters is that ordinary callers get a stable key of
their own rather than sharing one. `ProxyFix` stays for `X-Forwarded-Proto`,
since HSTS depends on `request.is_secure`.

The lesson generalizes: anything that depends on proxy topology cannot be
validated on a laptop, and has to be exercised against the real deployment.

## Dependencies

Python: **no known vulnerabilities** (`pip-audit`). Getting there meant fixing
real ones — the deployed stack had 12 advisories across four packages,
including three in `flask-cors`, which is directly security-relevant here:

| Package | Was | Now |
|---------|-----|-----|
| Flask | 2.3.2 | 3.1.3 |
| Werkzeug | *unpinned* | 3.1.9 |
| flask-cors | 5.0.1 | 6.0.0 |
| python-dotenv | 1.0.0 | 1.2.2 |
| pytest | 8.3.4 | 9.0.3 |

Werkzeug being unpinned was its own problem: it is transitive, so `pip install`
picked up a 3.x that the pinned Flask 2.3.2 predated. The build was not
reproducible and could break on any Werkzeug release. Everything is now pinned
exactly.

JavaScript: `npm audit` reports many advisories, and **almost all of them are
build tooling that never reaches a browser**. Rather than assert that, it was
checked: the production source map lists every module webpack included, and
exactly **20 npm packages ship** — react, react-dom, react-router, scheduler,
`@remix-run/router`, and the d3 modules. Every one is clean except:

- `@remix-run/router` had a **high**-severity XSS-via-open-redirect advisory.
  Fixed by moving to `react-router-dom` 6.30.6, which pulls router 1.23.4.
- `react-router` retains two **moderate** advisories that need a breaking v7
  upgrade. Both are unreachable here: one needs an attacker-controlled `to`
  value (every `Link` and `Navigate` target in this app is a constant or a
  server-supplied score 1–6), the other needs SSR hydration (this is a
  client-only SPA, verified by the absence of `hydrate`/`renderToString`).
  **Left deliberately**, documented rather than ignored. Revisit if the app ever
  takes a route target from user input.

`react-icons` was a declared dependency that nothing imported, and a stale
`firebase` package was sitting in `node_modules` without being in
`package.json`. Both removed — unused dependencies are attack surface that buys
nothing.

To re-check:

```bash
cd server && .venv/bin/pip-audit
```

```bash
cd client && npm audit
```

## Secrets

The Firebase service-account key has **never been committed** — verified across
all of history, not just the current tree. It is gitignored, mode 600 locally,
and supplied as `FIREBASE_CONFIG` in production. No private key appears in any
tracked file, and the built bundle contains no credential.

`SECRET_KEY` is gone. It signed the session cookie behind the old tracked-patient
list, it defaulted to the publicly known string `dev`, and anything it signed
could therefore be forged. The feature it supported is now ordinary client-side
state, so the server keeps no session and signs nothing.

`CORS_ORIGINS` must be an explicit list; the app refuses to start if it contains
`*`.

## The container

Runs as an unprivileged user (uid 10001). The default is root, which turns any
application flaw into full control of the container. Base image pinned to a
specific minor and kept current so it carries its own patches. Gunicorn bounds
request line, header count and header size, and a 30-second timeout stops one
client holding the worker indefinitely.

## Known and accepted

- **Two moderate `react-router` advisories**, unreachable as argued above.
- **Rate limiting is per-worker.** Correct at one worker, which is the current
  deployment. Revisit before scaling out.
- **The Firebase service account** is a long-lived credential with whatever
  permissions it was granted. The server only ever reads one collection, so it
  would be worth confirming in the Firebase console that the account is
  read-only and scoped to that collection. That is a console change, not a code
  change, and has not been done.
- **No authentication**, by design: the data is published and de-identified.
- **Source maps** are no longer emitted for production builds. The repository is
  public, so this was never a confidentiality matter — it just removes a
  convenience for anyone probing the bundle.

## Reporting

Security issues: l.j.oiknine@wustl.edu.
