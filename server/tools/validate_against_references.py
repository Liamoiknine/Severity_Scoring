#!/usr/bin/env python3
"""Check the classifier against external authorities for WFS1.

Run this after changing variant.py, or when a registry annotation looks wrong
and you want an independent opinion:

    cd server && python tools/validate_against_references.py

It needs network access and is deliberately NOT part of the test suite — the
tests must pass offline and must not depend on a third party being up.

Authorities used, all free and unauthenticated:

  Ensembl VEP     rest.ensembl.org      molecular consequence per variant.
                                        The direct check on our in-frame vs
                                        out-of-frame call.
  UniProt         rest.uniprot.org      wolframin (O76024) feature table,
                                        including the transmembrane helices our
                                        domain map is built from.
  Mutalyzer       mutalyzer.nl          HGVS syntax validation and
                                        normalization. Use this when notation
                                        looks malformed.
  ClinVar         ncbi.nlm.nih.gov      submitted clinical interpretations and
                                        molecular consequence for a variant.
                                        Best for adjudicating a single disputed
                                        registry entry by hand.

The reference transcript throughout is NM_006005.3 (protein NP_005996.2).
"""
import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import wfs1
from variant import IN_FRAME, OUT_OF_FRAME, VariantParseError, parse

TRANSCRIPT = 'NM_006005.3'
UNIPROT_ACCESSION = 'O76024'
REGISTRY = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    'scripts', 'data.csv')

# VEP consequence terms mapped onto the two frame classes the severity system
# recognizes. Terms outside these sets are reported as unmapped rather than
# guessed at.
VEP_OUT_OF_FRAME = {
    'stop_gained', 'frameshift_variant', 'start_lost', 'stop_lost',
    'splice_acceptor_variant', 'splice_donor_variant',
}
VEP_IN_FRAME = {
    'missense_variant', 'inframe_deletion', 'inframe_insertion',
    'synonymous_variant', 'stop_retained_variant', 'coding_sequence_variant',
    'protein_altering_variant',
}


def _get_json(url, data=None, timeout=120):
    request = urllib.request.Request(
        url, data=data, method='POST' if data else 'GET',
        headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


# --- UniProt: does our transmembrane map still match the annotation? --------

def check_transmembrane_domains():
    print('UniProt', UNIPROT_ACCESSION, '- transmembrane helices')
    payload = _get_json(
        f'https://rest.uniprot.org/uniprotkb/{UNIPROT_ACCESSION}.json'
        '?fields=ft_transmem,sequence')

    length = len(payload.get('sequence', {}).get('value', ''))
    theirs = tuple(
        (feature['location']['start']['value'], feature['location']['end']['value'])
        for feature in payload.get('features', [])
        if feature['type'] == 'Transmembrane')
    ours = wfs1.TRANSMEMBRANE_DOMAINS

    print(f'  protein length   ours {wfs1.PROTEIN_LENGTH}   UniProt {length}')
    print(f'  domains          ours {len(ours)}   UniProt {len(theirs)}')
    if theirs == ours:
        print('  MATCH - every domain boundary agrees')
        return True
    print('  MISMATCH')
    for domain in sorted(set(ours) | set(theirs)):
        marks = []
        if domain not in ours:
            marks.append('missing from wfs1.py')
        if domain not in theirs:
            marks.append('not in UniProt')
        if marks:
            print(f'    {domain[0]}-{domain[1]}: {", ".join(marks)}')
    return False


# --- Ensembl VEP: does our frame classification match theirs? --------------

def registry_coding_notations():
    """Distinct coding notations from the registry, minus intronic positions."""
    notations = {}
    with open(REGISTRY, newline='') as handle:
        for row in csv.DictReader(handle):
            for n in ('1', '2'):
                coding = (row.get(f'allele_{n}_c') or '').strip().rstrip(',')
                coding = coding.replace(' ', '')
                if not coding.startswith('c.'):
                    continue
                if re.search(r'[+-]\d', coding):
                    continue        # intronic: VEP needs genomic coordinates
                notations.setdefault(f'{TRANSCRIPT}:{coding}', []).append(row['id'])
    return notations


def check_frame_classification(batch_size=40, pause=1.0):
    notations = registry_coding_notations()
    print(f'\nEnsembl VEP - molecular consequence for {len(notations)} registry variants')

    consequences = {}
    keys = list(notations)
    for start in range(0, len(keys), batch_size):
        batch = keys[start:start + batch_size]
        try:
            results = _get_json(
                'https://rest.ensembl.org/vep/human/hgvs?content-type=application/json',
                data=json.dumps({'hgvs_notations': batch}).encode())
            for record in results:
                consequences[record.get('input')] = record.get('most_severe_consequence')
        except Exception as exc:                      # noqa: BLE001 - report and continue
            print(f'  batch starting {start}: {type(exc).__name__}: {exc}')
        time.sleep(pause)

    agree = disagree = unmapped = unparsed = 0
    conflicts = []
    for notation, consequence in consequences.items():
        hgvs = notation.split(':', 1)[1]
        try:
            variant = parse(hgvs)
        except VariantParseError:
            unparsed += 1
            continue
        if consequence in VEP_OUT_OF_FRAME:
            expected = OUT_OF_FRAME
        elif consequence in VEP_IN_FRAME:
            expected = IN_FRAME
        else:
            unmapped += 1
            continue
        if variant.frame == expected:
            agree += 1
        else:
            disagree += 1
            conflicts.append((hgvs, consequence, variant.consequence, variant.frame,
                              notations[notation]))

    print(f'  retrieved        {len(consequences)}')
    print(f'  agree            {agree}')
    print(f'  DISAGREE         {disagree}')
    print(f'  VEP term unmapped {unmapped}   we decline to parse {unparsed}')
    for hgvs, theirs, ours, frame, patients in conflicts:
        print(f'    {hgvs:26} VEP={theirs:22} ours={ours} ({frame})'
              f'  patients {",".join(patients)}')
    return disagree == 0


# --- Mutalyzer: is a specific notation valid HGVS? -------------------------

def normalize(notation):
    """Print Mutalyzer's reading of one notation. Use on disputed entries."""
    full = notation if ':' in notation else f'{TRANSCRIPT}:{notation}'
    print(f'\nMutalyzer - {full}')
    try:
        payload = _get_json(f'https://mutalyzer.nl/api/normalize/{full}')
    except Exception as exc:                          # noqa: BLE001
        print(f'  request failed: {type(exc).__name__}: {exc}')
        return
    print(f'  normalized : {payload.get("normalized_description")}')
    print(f'  protein    : {(payload.get("protein") or {}).get("description")}')
    for kind in ('errors', 'infos'):
        for message in (payload.get(kind) or [])[:4]:
            print(f'  {kind[:-1]:6}: {message.get("code")} '
                  f'{str(message.get("details"))[:160]}')


def clinvar_url(notation):
    """A ClinVar search URL for adjudicating one variant by hand."""
    return ('https://www.ncbi.nlm.nih.gov/clinvar/?term='
            f'WFS1%5Bgene%5D+AND+{urllib.parse.quote(notation)}')


if __name__ == '__main__':
    if len(sys.argv) > 1:
        for argument in sys.argv[1:]:
            normalize(argument)
            print(f'  ClinVar    : {clinvar_url(argument)}')
        raise SystemExit(0)

    ok = check_transmembrane_domains()
    ok = check_frame_classification() and ok
    print('\nAll external checks agree.' if ok else
          '\nSome checks disagree - see above.')
    raise SystemExit(0 if ok else 1)
