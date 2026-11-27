# config.py
import os
import json
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

class Config:
    SECRET_KEY = os.getenv('SECRET_KEY', 'dev')

    # The tracking list is stored in a signed session cookie, so the secret key
    # is what stops a visitor from forging one. Left at the default, that key is
    # public knowledge. Warn loudly rather than refusing to boot, so an existing
    # deployment does not go dark on its next restart.
    if SECRET_KEY == 'dev':
        print('[config] WARNING: SECRET_KEY is unset, so session cookies are '
              'signed with a publicly known default. Set SECRET_KEY before '
              'serving real traffic - see server/.env.example.')

    # Session cookie configuration for production
    # In production (HTTPS), cookies must be Secure
    SESSION_COOKIE_SECURE = os.getenv('SESSION_COOKIE_SECURE', 'False').lower() == 'true'
    # If Secure=True (production), use 'None' for cross-origin support
    # If Secure=False (development), use 'Lax' for same-site requests
    # Note: SameSite='None' REQUIRES Secure=True
    if SESSION_COOKIE_SECURE:
        SESSION_COOKIE_SAMESITE = 'None'
    else:
        SESSION_COOKIE_SAMESITE = os.getenv('SESSION_COOKIE_SAMESITE', 'Lax')
    SESSION_COOKIE_HTTPONLY = True
    
    firebase_json = os.getenv('FIREBASE_CONFIG')
    if firebase_json:
        FIREBASE_CRED = json.loads(firebase_json)
    else:
        # Fallback to file path for local dev
        # Get the directory where this config file is located
        config_dir = os.path.dirname(os.path.abspath(__file__))
        # Go up one level from server/ to project root, then look for firebase.json
        project_root = os.path.dirname(config_dir)
        firebase_json_path = os.path.join(project_root, 'firebase.json')
        
        if not os.path.exists(firebase_json_path):
            raise FileNotFoundError(
                f"Firebase credentials file not found at {firebase_json_path}\n"
                "Please either:\n"
                "1. Place your Firebase Admin SDK credentials file at the project root as 'firebase.json', OR\n"
                "2. Set the FIREBASE_CONFIG environment variable with the JSON content as a string.\n"
                "You can download the credentials file from Firebase Console > Project Settings > Service Accounts."
            )
        
        with open(firebase_json_path) as f:
            FIREBASE_CRED = json.load(f)
