"""Tests for the transport-level hardening.

The rate limiter is hand-written rather than pulled from a library, so it earns
its own tests: a counter that never evicts leaks memory, one that evicts too
eagerly lets a flood through, and an off-by-one at the boundary is invisible
until someone is wrongly turned away.
"""
import os
import sys

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))

from security import RateLimiter, SECURITY_HEADERS, apply_headers  # noqa: E402


class TestRateLimiter:

    def test_allows_up_to_the_limit_then_refuses(self):
        limiter = RateLimiter(limit=3, window_seconds=60)
        assert [limiter.check('a', now=0)[0] for _ in range(3)] == [True] * 3
        allowed, retry_after = limiter.check('a', now=0)
        assert allowed is False
        assert retry_after > 0

    def test_counts_each_client_separately(self):
        limiter = RateLimiter(limit=1, window_seconds=60)
        assert limiter.check('a', now=0)[0] is True
        assert limiter.check('a', now=0)[0] is False
        # A second client must not inherit the first one's exhausted budget.
        assert limiter.check('b', now=0)[0] is True

    def test_the_window_slides(self):
        limiter = RateLimiter(limit=2, window_seconds=10)
        assert limiter.check('a', now=0)[0] is True
        assert limiter.check('a', now=1)[0] is True
        assert limiter.check('a', now=2)[0] is False
        # Once the first two hits have aged out, the budget is free again.
        assert limiter.check('a', now=11.5)[0] is True

    def test_retry_after_is_never_zero(self):
        # A Retry-After of 0 invites an immediate retry, which is refused
        # again; the caller needs a number it can actually wait on.
        limiter = RateLimiter(limit=1, window_seconds=30)
        limiter.check('a', now=0)
        _, retry_after = limiter.check('a', now=29.99)
        assert retry_after >= 1

    def test_lapsed_clients_are_evicted_rather_than_accumulating(self):
        limiter = RateLimiter(limit=5, window_seconds=1)
        for index in range(3000):
            limiter.check(f'client-{index}', now=index)
        # Without eviction this table would hold every address ever seen.
        assert len(limiter._hits) < 3000

    def test_an_evicted_client_starts_fresh_rather_than_blocked(self):
        limiter = RateLimiter(limit=1, window_seconds=1)
        assert limiter.check('a', now=0)[0] is True
        for index in range(3000):
            limiter.check(f'filler-{index}', now=index)
        assert limiter.check('a', now=5000)[0] is True


class TestSecurityHeaders:

    @pytest.fixture
    def app(self):
        from flask import Flask
        import security
        application = Flask(__name__)
        security.register(application, RateLimiter(limit=1000, window_seconds=60))

        @application.route('/ok')
        def ok():
            return {'fine': True}

        @application.route('/boom')
        def boom():
            raise RuntimeError('a secret-bearing internal detail')

        return application

    def test_every_response_carries_the_headers(self, app):
        response = app.test_client().get('/ok')
        for header in SECURITY_HEADERS:
            assert header in response.headers, header
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
        assert response.headers['X-Frame-Options'] == 'DENY'
        assert "frame-ancestors 'none'" in response.headers['Content-Security-Policy']

    def test_the_app_does_not_set_its_own_server_header(self, app):
        # Deliberate: gunicorn overwrites it at the WSGI layer, so setting it
        # here only produced a duplicate header on the development server.
        # Gunicorn's own value carries no version.
        response = app.test_client().get('/ok')
        assert 'Server' not in response.headers

    def test_hsts_is_withheld_over_plain_http(self, app):
        # Sending it from a development server would pin localhost to HTTPS in
        # the developer's browser and make the dev server unreachable.
        response = app.test_client().get('/ok')
        assert 'Strict-Transport-Security' not in response.headers

    def test_hsts_is_sent_over_https(self, app):
        response = app.test_client().get('/ok', base_url='https://example.test')
        assert 'max-age=' in response.headers['Strict-Transport-Security']

    def test_an_unhandled_error_leaks_nothing(self, app):
        app.config['PROPAGATE_EXCEPTIONS'] = False
        response = app.test_client().get('/boom')
        assert response.status_code == 500
        body = response.get_data(as_text=True)
        assert 'secret-bearing' not in body
        assert 'Traceback' not in body
        assert response.is_json

    def test_a_missing_endpoint_answers_json_not_html(self, app):
        response = app.test_client().get('/nope')
        assert response.status_code == 404
        assert response.is_json
        assert '<html' not in response.get_data(as_text=True).lower()

    def test_a_wrong_method_answers_json(self, app):
        response = app.test_client().post('/ok')
        assert response.status_code == 405
        assert response.is_json


class TestRateLimitedApp:

    @pytest.fixture
    def app(self):
        from flask import Flask
        import security
        application = Flask(__name__)
        security.register(application, RateLimiter(limit=2, window_seconds=60))

        @application.route('/ok')
        def ok():
            return {'fine': True}

        return application

    def test_a_flood_is_turned_away_with_retry_after(self, app):
        client = app.test_client()
        assert client.get('/ok').status_code == 200
        assert client.get('/ok').status_code == 200
        refused = client.get('/ok')
        assert refused.status_code == 429
        assert refused.is_json
        assert int(refused.headers['Retry-After']) >= 1

    def test_a_refusal_still_carries_the_security_headers(self, app):
        client = app.test_client()
        for _ in range(3):
            response = client.get('/ok')
        assert response.status_code == 429
        assert response.headers['X-Content-Type-Options'] == 'nosniff'


class TestClientKey:
    """Which address a request is counted against.

    These exist because the first version of this shipped broken. It used
    request.remote_addr, which ProxyFix had rewritten from the rightmost
    X-Forwarded-For entry -- correct behind one proxy, wrong behind the two
    this deployment actually has. The rightmost entry was an internal load
    balancer that differed from request to request, so one client got a fresh
    key each time and the limit never engaged: 150 requests in a burst drew
    150 successes in production where the same burst locally drew seventeen
    refusals.

    Local tests passed throughout, because locally there is no proxy at all.
    """

    @pytest.fixture
    def app(self):
        from flask import Flask
        import security
        application = Flask(__name__)

        @application.route('/key')
        def key():
            return {'key': security.client_key()}

        return application

    def _key(self, app, headers=None):
        return app.test_client().get('/key', headers=headers or {}).get_json()['key']

    def test_prefers_the_header_the_edge_overwrites(self, app):
        key = self._key(app, {
            'CF-Connecting-IP': '203.0.113.7',
            'X-Forwarded-For': '198.51.100.1, 10.0.0.9',
        })
        assert key == '203.0.113.7'

    def test_falls_back_to_the_first_forwarded_entry(self, app):
        # The first entry names the original caller. The last names the proxy
        # nearest the server, which is what the broken version was reading.
        key = self._key(app, {'X-Forwarded-For': '198.51.100.1, 10.0.0.9'})
        assert key == '198.51.100.1'

    def test_an_internal_hop_never_becomes_the_key(self, app):
        key = self._key(app, {'X-Forwarded-For': '198.51.100.1, 10.28.69.147'})
        assert not key.startswith('10.')

    def test_one_caller_behind_rotating_proxies_keeps_one_key(self, app):
        # The exact production failure: the caller is constant, the internal
        # hop is not. The key must follow the caller.
        keys = {
            self._key(app, {'X-Forwarded-For': f'198.51.100.1, 10.27.{n}.5'})
            for n in (103, 234, 69)
        }
        assert len(keys) == 1

    def test_separate_callers_still_get_separate_keys(self, app):
        first = self._key(app, {'X-Forwarded-For': '198.51.100.1, 10.0.0.9'})
        second = self._key(app, {'X-Forwarded-For': '203.0.113.9, 10.0.0.9'})
        assert first != second

    def test_whitespace_around_entries_is_tolerated(self, app):
        assert self._key(app, {'X-Forwarded-For': '  198.51.100.1  ,10.0.0.9'}) \
            == '198.51.100.1'

    def test_an_empty_header_is_ignored_rather_than_used_as_a_key(self, app):
        # An empty value must not become a single shared bucket for everyone.
        key = self._key(app, {'CF-Connecting-IP': '   ',
                              'X-Forwarded-For': '198.51.100.1'})
        assert key == '198.51.100.1'

    def test_direct_requests_fall_back_to_the_socket_address(self, app):
        assert self._key(app) == '127.0.0.1'


class TestRateLimiterMemoryBound:
    """The table must stay bounded against the traffic it exists to resist.

    Evicting lapsed addresses bounds ordinary traffic and nothing else. A
    client minting a fresh key per request -- X-Forwarded-For is
    client-settable, so that is cheap -- produces keys that are never stale, so
    the sweep found nothing to remove. Measured before the cap: twenty thousand
    forged keys inside one window held the lot, about 15 MB, extrapolating past
    what this instance has. The limiter added to stop a flood exhausting the
    instance could be used to exhaust it faster.
    """

    def test_forged_keys_inside_one_window_cannot_grow_the_table(self):
        limiter = RateLimiter(limit=5, window_seconds=60, max_tracked=500)
        for index in range(20000):
            limiter.check(f'forged-{index}', now=0.0)
        assert len(limiter._hits) <= 500

    def test_lapsed_addresses_are_still_swept_well_before_the_cap(self):
        # The cap is the backstop. Ordinary traffic should never reach it.
        limiter = RateLimiter(limit=5, window_seconds=1, max_tracked=10000)
        for index in range(3000):
            limiter.check(f'client-{index}', now=index)
        assert len(limiter._hits) < 3000

    def test_the_most_recent_caller_survives_a_drop(self):
        # Dropping is least-recently-seen first, so the address that just
        # arrived is not the one discarded.
        limiter = RateLimiter(limit=5, window_seconds=60, max_tracked=10)
        for index in range(100):
            limiter.check(f'forged-{index}', now=0.0)
        assert 'forged-99' in limiter._hits
        assert 'forged-0' not in limiter._hits

    def test_an_active_caller_keeps_its_count_across_a_sweep(self):
        # Touching an address moves it to the recent end, so a caller making
        # steady requests is not dropped by churn around it.
        limiter = RateLimiter(limit=3, window_seconds=60, max_tracked=10)
        for round_ in range(20):
            limiter.check('steady', now=0.0)
            for index in range(5):
                limiter.check(f'forged-{round_}-{index}', now=0.0)
        allowed, _ = limiter.check('steady', now=0.0)
        assert allowed is False, 'a steady caller should still be counted'
