# routes/api.py
#
# Two endpoints.
#
# The client fetches the registry once -- it is about 10 kB gzipped -- and does
# all filtering, grouping and summarizing in the browser. That removed the
# endpoints that existed to filter and aggregate server-side, along with the
# ones backing the old tracked-patient list, which kept its state in a signed
# session cookie.
#
# What is left is the registry itself and the one thing only the server can do:
# apply the published classification.

from flask import jsonify, request

from . import api_bp
from firebase_client import get_patients
from variant import (MAX_ALLELE_LENGTH, parse_allele as parse_variant,
                     VariantParseError)
from scoring import score_genotype, DESCRIPTIONS as SCORE_DESCRIPTIONS


@api_bp.route('/patients')
def read_patients():
    """The whole registry, unfiltered.

    Filtering used to happen here, driven by query parameters. It now happens
    in the browser against this same payload, so a filter change costs nothing
    and works while the server is asleep.
    """
    try:
        return jsonify(get_patients())
    except Exception as exc:                          # noqa: BLE001
        return jsonify({'error': f'Could not read the registry: {exc}'}), 500


@api_bp.route('/score')
def get_score():
    """Score a genotype from two allele notations.

    Parsing and classification live in variant.py; the six score definitions
    live in scoring.py, transcribed from the published paper. This route only
    translates between HTTP and those modules.

    A rejected input answers 400 with the same body shape as a success, so the
    client can render the reason instead of treating it as a failed request.
    """
    m1 = request.args.get('m1')
    m2 = request.args.get('m2')

    if not m1 or not m2:
        return jsonify({
            'success': False,
            'score': None,
            'error': ('The severity classification is defined for two alleles. '
                      'Please enter a variant for both.'),
        }), 400

    # variant.py bounds its own input, but checking here too means an oversized
    # value is turned away before any parsing happens, and the limit is visible
    # at the edge where untrusted input arrives rather than only deep inside.
    for label, raw in (('Allele 1', m1), ('Allele 2', m2)):
        if len(raw) > MAX_ALLELE_LENGTH:
            return jsonify({
                'success': False,
                'score': None,
                'error': (f'{label} is {len(raw)} characters long; the longest '
                          f'accepted is {MAX_ALLELE_LENGTH}.'),
            }), 400

    alleles = {}
    for label, raw in (('Allele 1', m1), ('Allele 2', m2)):
        try:
            alleles[label] = parse_variant(raw)
        except VariantParseError as exc:
            return jsonify({
                'success': False,
                'score': None,
                'error': f"Could not interpret '{label}': {exc}",
            }), 400

    variant_1, variant_2 = alleles['Allele 1'], alleles['Allele 2']
    score, explanation = score_genotype(variant_1, variant_2)

    return jsonify({
        'success': True,
        'score': score,
        'explanation': explanation,
        'criteria': SCORE_DESCRIPTIONS[score],
        'alleles': {
            label: value.to_dict() for label, value in alleles.items()
        },
        'warnings': [f'{label}: {w}'
                     for label, v in alleles.items() for w in v.warnings],
    })
