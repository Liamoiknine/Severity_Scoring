import os

from flask import Flask
from flask_cors import CORS

from config import Config
from firebase_client import init_firebase
from routes import api_bp


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    # Comma-separated list, e.g. "http://localhost:3000,https://example.com".
    origins_env = os.getenv('CORS_ORIGINS', 'http://localhost:3000')
    origins = [origin.strip() for origin in origins_env.split(',') if origin.strip()]
    print(f'[cors] allowed origins: {origins}')

    # No credentials: the API is two read-only GET endpoints over data that is
    # already public, and nothing is kept in a session any more.
    CORS(app, origins=origins, methods=['GET'], allow_headers=['Content-Type'])

    init_firebase(app)
    app.register_blueprint(api_bp, url_prefix='/api')
    return app


if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=3456, debug=True)
