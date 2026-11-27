# config.py
import json
import os

from dotenv import load_dotenv

load_dotenv()


class Config:
    """Application configuration.

    There is no SECRET_KEY or session-cookie setup here any more. Those existed
    for the tracked-patient list, which kept its state in a signed cookie; that
    list is now ordinary client-side selection, so the server holds no session
    state and signs nothing. It also retires a real hazard: the key defaulted
    to a publicly known value, and anything it signed could be forged.
    """

    firebase_json = os.getenv('FIREBASE_CONFIG')
    if firebase_json:
        FIREBASE_CRED = json.loads(firebase_json)
    else:
        # Local development: fall back to firebase.json at the project root.
        config_dir = os.path.dirname(os.path.abspath(__file__))
        project_root = os.path.dirname(config_dir)
        firebase_json_path = os.path.join(project_root, 'firebase.json')

        if not os.path.exists(firebase_json_path):
            raise FileNotFoundError(
                f'Firebase credentials not found at {firebase_json_path}\n'
                'Either place the Firebase Admin SDK credentials file at the '
                "project root as 'firebase.json', or set FIREBASE_CONFIG to "
                'its JSON content.\n'
                'Download it from Firebase Console > Project Settings > '
                'Service Accounts.'
            )

        with open(firebase_json_path) as handle:
            FIREBASE_CRED = json.load(handle)
