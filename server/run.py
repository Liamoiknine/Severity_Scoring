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

    # Needed for X-Forwarded-Proto: TLS terminates at the edge, so without this
    # request.is_secure reads False behind HTTPS and the HSTS header would
    # never be sent.
    #
    # It also rewrites remote_addr, but nothing depends on that any more. The
    # rightmost X-Forwarded-For entry is correct behind exactly one proxy and
    # this deployment has two, so that value is an internal load balancer that
    # changes between requests. security.client_key() reads the caller's
    # address itself; the note there records how that was found out.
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
