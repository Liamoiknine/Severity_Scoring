"""Transport-level hardening for the API.

Scope first, because it decides what is worth doing. This service exposes two
unauthenticated GET endpoints over data that is already public and
de-identified. It holds no session, writes nothing, and takes no uploads. There
is no account to take over and no record to tamper with, so the realistic
threats are narrow:

  * a crafted notation making the parser misbehave, which is handled in
    variant.py by bounding input before it reaches anything that allocates;
  * an unhandled exception leaking internals in a traceback;
  * the browser being told to treat a response as something it is not, or the
    page being framed by somebody else;
  * a flood exhausting a small instance.

What follows addresses the last three. Nothing here is a substitute for the
platform's own TLS termination and network-level protection.
"""
import os
import threading
import time
from collections import deque

from flask import jsonify, request


# --- Response headers ------------------------------------------------------

#: The API serves JSON to a single known front end and is never rendered as a
#: document, so its policy can be far stricter than a page's: deny everything.
API_CSP = (
    "default-src 'none'; "
    "frame-ancestors 'none'; "
    "base-uri 'none'; "
    "form-action 'none'"
)

SECURITY_HEADERS = {
    # Stop the browser second-guessing Content-Type. Without it a JSON body
    # that happens to begin with markup can be sniffed as HTML and executed.
    'X-Content-Type-Options': 'nosniff',
    # Clickjacking. frame-ancestors in the CSP is the modern control; this is
    # the older header, kept for browsers that only honour it.
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': API_CSP,
    # Do not leak the requesting page's URL to anyone.
    'Referrer-Policy': 'no-referrer',
    # Nothing here needs a camera, a microphone or a location.
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-site',
}

#: Told to the browser only over HTTPS, and only in production: sending it from
#: a plain-HTTP development server would pin localhost to HTTPS in that
#: browser's cache and make the dev server unreachable.
HSTS = 'max-age=31536000; includeSubDomains'


def apply_headers(response):
    for header, value in SECURITY_HEADERS.items():
        response.headers.setdefault(header, value)
    if request.is_secure:
        response.headers.setdefault('Strict-Transport-Security', HSTS)
    return response


# A note on the Server header, since its absence here is deliberate: setting it
# from Flask does not work where it matters. Gunicorn writes its own at the WSGI
# layer and overwrites whatever the application set, so the only effect was a
# duplicate header on the Werkzeug development server. Gunicorn 23 sends a
# bare "Server: gunicorn" with no version, which is what the override was for.


# --- Rate limiting ---------------------------------------------------------

class RateLimiter:
    """A fixed-window request counter, per client address.

    Deliberately in-process and dependency-free: the service runs as a single
    gunicorn worker, so there is no second process whose counts would need
    sharing, and a Redis dependency would be a larger thing to operate than the
    problem warrants. If this ever scales out, this is the piece to replace.

    Addresses are evicted once their window has lapsed, so the table cannot
    grow without bound from a stream of distinct clients.
    """

    def __init__(self, limit, window_seconds):
        self.limit = limit
        self.window = window_seconds
        self._hits = {}
        self._lock = threading.Lock()

    def _evict(self, now):
        stale = [key for key, times in self._hits.items()
                 if not times or now - times[-1] > self.window]
        for key in stale:
            del self._hits[key]

    def check(self, key, now=None):
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic() if now is None else now
        with self._lock:
            # Evicting on a sample of calls rather than every one keeps the
            # common path cheap while still bounding the table.
            if len(self._hits) > 2048:
                self._evict(now)
            times = self._hits.setdefault(key, deque())
            while times and now - times[0] > self.window:
                times.popleft()
            if len(times) >= self.limit:
                return False, max(1, int(self.window - (now - times[0])) + 1)
            times.append(now)
            return True, 0


def client_key():
    """The address to count against.

    request.remote_addr is correct only because ProxyFix has already rewritten
    it from the proxy's X-Forwarded-For. Reading that header directly here
    would take whatever the client claimed and let anyone forge their way past
    the limit by varying it.
    """
    return request.remote_addr or 'unknown'


# --- Error handling --------------------------------------------------------

def json_error(message, status):
    response = jsonify({'success': False, 'score': None, 'error': message})
    response.status_code = status
    return response


def register(app, limiter):
    """Attach headers, limits and error handlers to an app."""

    @app.before_request
    def _rate_limit():
        # Preflight carries no body and costs nothing; counting it would spend
        # a client's budget on requests the browser made on its own.
        if request.method == 'OPTIONS':
            return None
        allowed, retry_after = limiter.check(client_key())
        if allowed:
            return None
        response = json_error(
            'Too many requests. Please wait a moment and try again.', 429)
        response.headers['Retry-After'] = str(retry_after)
        return response

    @app.after_request
    def _headers(response):
        return apply_headers(response)

    @app.errorhandler(404)
    def _not_found(_error):
        return json_error('No such endpoint.', 404)

    @app.errorhandler(405)
    def _not_allowed(_error):
        return json_error('That method is not allowed on this endpoint.', 405)

    @app.errorhandler(413)
    def _too_large(_error):
        return json_error('That request was too large.', 413)

    @app.errorhandler(Exception)
    def _unhandled(error):
        """Never let an exception reach the client as a traceback.

        Flask's default 500 page is already generic once debug is off, but an
        explicit handler means a new code path cannot reintroduce a leak, and
        it keeps the response JSON so the client can read it like any other
        error. The detail goes to the log, where it belongs.
        """
        # Let Flask's own HTTP exceptions (abort(404) and friends) through to
        # the handlers above rather than flattening them all into a 500.
        from werkzeug.exceptions import HTTPException
        if isinstance(error, HTTPException):
            return error
        app.logger.exception('Unhandled error on %s', request.path)
        return json_error('Something went wrong handling that request.', 500)

    return app


def debug_enabled():
    """Debug is off unless explicitly asked for, and never from a bare run.

    Werkzeug's debugger executes arbitrary code from the browser. It is a
    development convenience that must not be reachable from anywhere else.
    """
    return os.getenv('FLASK_DEBUG', '').lower() in ('1', 'true', 'yes')
