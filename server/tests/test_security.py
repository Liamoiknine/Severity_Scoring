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
