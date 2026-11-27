import os

from flask import Flask
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix

import security
from config import Config
from firebase_client import init_firebase
from routes import api_bp

#: Generous for a person using the app -- one registry fetch plus a score per
#: click -- and low enough that a flood cannot keep a small instance busy.
RATE_LIMIT = int(os.getenv('RATE_LIMIT_REQUESTS', '120'))
RATE_WINDOW_SECONDS = int(os.getenv('RATE_LIMIT_WINDOW', '60'))

#: Both endpoints are GETs with short query strings. Nothing here should ever
#: arrive with a body, so the ceiling is small.
MAX_CONTENT_LENGTH = 16 * 1024


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH

    # Render terminates TLS and forwards, so without this every request appears
    # to come from the proxy: request.remote_addr would be one address for the
    # whole internet and request.is_secure would read False behind HTTPS. One
    # proxy hop is trusted, and exactly one -- trusting more would let a client
    # forge the address the rate limiter counts.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    # Comma-separated list, e.g. "http://localhost:3000,https://example.com".
    origins_env = os.getenv('CORS_ORIGINS', 'http://localhost:3000')
    origins = [origin.strip() for origin in origins_env.split(',') if origin.strip()]
    if '*' in origins:
        raise RuntimeError(
            "CORS_ORIGINS must list explicit origins rather than '*'.")
    print(f'[cors] allowed origins: {origins}')

    # No credentials: the API is two read-only GET endpoints over public data,
    # and nothing is kept in a session.
    CORS(app, origins=origins, methods=['GET'], allow_headers=['Content-Type'])

    security.register(app, security.RateLimiter(RATE_LIMIT, RATE_WINDOW_SECONDS))

    init_firebase(app)
    app.register_blueprint(api_bp, url_prefix='/api')
    return app


if __name__ == '__main__':
    # Debug has to be asked for explicitly. Werkzeug's debugger runs arbitrary
    # code from the browser, so it must never be on by default.
    app = create_app()
    app.run(host='127.0.0.1', port=3456, debug=security.debug_enabled())
