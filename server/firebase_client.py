"""Firestore access.

The registry is small and never changes while the process is running, so it is
read once at startup and held in memory. Every request for it is then served
from that copy.

One consequence worth knowing: correcting a record in Firestore does not reach
a running server. The process has to be restarted to pick it up.
"""
import firebase_admin
from firebase_admin import credentials, firestore

db = None
_patients_cache = None


def init_firebase(app):
    """Connect to Firestore and read the whole patient collection once."""
    cred = credentials.Certificate(app.config['FIREBASE_CRED'])
    firebase_admin.initialize_app(cred)
    global db, _patients_cache
    db = firestore.client()
    docs = db.collection('patients').get()
    _patients_cache = [doc.to_dict() for doc in docs if doc.exists]
    print(f'[init] Preloaded {len(_patients_cache)} patient records into cache')


def get_patients():
    """Every patient record, as stored.

    The helpers that used to sit alongside this -- per-feature extraction,
    grouping, allele lookups and the allele-combination list -- existed to
    serve endpoints that filtered and aggregated on the server. The client now
    does that work against this same payload, so they went with those
    endpoints.
    """
    return _patients_cache if _patients_cache is not None else []
