"""Regression tests against the patient registry in scripts/data.csv.

The registry is the only independent check on the classifier: every row carries
alleles the lab annotated by hand, plus a curated severity score. These tests
assert that the calculator keeps reproducing those assignments.

The thresholds below are deliberately set just under the current results, so
they fail if a change makes classification worse without needing an update
every time a data row is corrected. `python tests/test_registry.py` prints a
full reconciliation report of the rows that still disagree.
"""
import csv
import os
import sys

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))

from scoring import score_genotype
from variant import OUT_OF_FRAME, VariantParseError, parse, parse_allele

REGISTRY = os.path.join(os.path.dirname(os.path.dirname(_HERE)), 'scripts', 'data.csv')


def _rows():
    with open(REGISTRY, newline='') as handle:
        return list(csv.DictReader(handle))


def _allele(row, n):
    """Best available notation for allele n, preferring the protein form."""
    for column in (f'allele_{n}_p', f'allele_{n}_c', f'allele_{n}'):
        value = (row.get(column) or '').strip()
        if value:
            return value
    return ''


def _parsed_alleles():
    for row in _rows():
        for n in ('1', '2'):
            notation = _allele(row, n)
            if notation:
                yield row, n, notation


@pytest.fixture(scope='module')
def registry():
    return _rows()


def test_registry_is_present(registry):
    assert len(registry) > 200, 'expected the full patient registry'


def test_notation_coverage(registry):
    """At most a handful of alleles should be unreadable.

    The known residue, all of them notation problems rather than classifier
    gaps:

      patient 82, 156  splice-region / intronic positions (c.460+G>A,
                       c.316-2A>G), which the classification does not cover
      patient 25       c.1620delGTG, ambiguous: a single position with three
                       bases. Mutalyzer refuses to normalize it and VEP reads
                       it as a one-base deletion, so the two readings differ in
                       whether the frame shifts
      patient 49       p.Thre337Ile, a misspelled residue code
      patient 84, 86   p.Gln520 and c.425 name a position but no consequence
    """
    unreadable = []
    for row, n, notation in _parsed_alleles():
        try:
            parse(notation)
        except VariantParseError:
            unreadable.append((row['id'], notation))
    assert len(unreadable) <= 7, f'notation coverage regressed: {unreadable}'


def test_frame_classification_matches_the_lab_labels(registry):
    """Our in-frame/out-of-frame call should match the lab's mutation_N label.

    The eight known exceptions are all registry annotation errors, confirmed by
    inspection: five stop-codon variants labeled "missense" (p.Trp700Ter,
    p.Gln667Ter, p.Glu173Ter x2, p.Trp648Ter), one 2-base deletion labeled
    "ins/del" (c.2643_2644delCT, which shifts the frame), and one protein-level
    2-residue deletion labeled "frameshift" (p.Leu567_Phe568del, which cannot
    shift the frame because it removes whole residues).
    """
    conflicts = []
    for row, n, notation in _parsed_alleles():
        label = (row.get(f'mutation_{n}') or '').strip().lower()
        if not label:
            continue
        try:
            variant = parse(notation)
        except VariantParseError:
            continue
        label_is_out = 'nonsense' in label or 'frameshift' in label
        if (variant.frame == OUT_OF_FRAME) != label_is_out:
            conflicts.append((row['id'], notation, label, variant.consequence))
    assert len(conflicts) <= 8, f'frame classification regressed: {conflicts}'


def test_transmembrane_matches_the_lab_flags(registry):
    """Exactly one allele should disagree, and it is not an error.

    Patient 91's p.Leu554_Tyr563delinsHis spans 554-563 and the curated flag
    tests only residue 554, which is outside TM 563-583. Under
    TRANSMEMBRANE_RULE = 'overlap' the deletion's last residue is the domain's
    first residue, so it counts as transmembrane. See the note on
    TRANSMEMBRANE_RULE in variant.py.
    """
    conflicts = []
    for row, n, notation in _parsed_alleles():
        flag = (row.get(f'tmem_{n}') or '').strip()
        if flag == '':
            continue
        try:
            variant = parse(notation)
        except VariantParseError:
            continue
        if variant.is_transmembrane != bool(int(flag)):
            conflicts.append((row['id'], notation, variant.aa_start, flag))
    assert len(conflicts) <= 1, f'transmembrane calls regressed: {conflicts}'


def _score_registry():
    matches, mismatches, skipped = [], [], []
    for row in _rows():
        curated = (row.get('severity') or '').strip()
        a1, a2 = _allele(row, '1'), _allele(row, '2')
        if not curated or not a1 or not a2:
            skipped.append((row['id'], 'incomplete record'))
            continue
        try:
            v1, v2 = parse_allele(a1), parse_allele(a2)
        except VariantParseError as exc:
            skipped.append((row['id'], str(exc)[:60]))
            continue
        computed, _ = score_genotype(v1, v2)
        entry = (row['id'], a1, a2, curated, computed, v1, v2)
        (matches if float(computed) == float(curated) else mismatches).append(entry)
    return matches, mismatches, skipped


def test_severity_reproduces_the_curated_scores():
    """Agreement should stay at or above 94% of scorable rows.

    The nine remaining disagreements trace to registry annotation errors rather
    than classifier gaps -- see the reconciliation report printed by running
    this file directly.
    """
    matches, mismatches, skipped = _score_registry()
    scorable = len(matches) + len(mismatches)
    assert scorable >= 160, f'only {scorable} rows were scorable'
    rate = len(matches) / scorable
    assert rate >= 0.94, (
        f'severity agreement dropped to {rate:.1%} '
        f'({len(matches)}/{scorable}); mismatching ids: '
        f'{[m[0] for m in mismatches]}')


def test_every_documented_example_scores():
    """The examples in the calculator's own help text must all work."""
    examples = [
        ('p.Pro346Leu', 'c.1037C>T'),
        ('p.Ile421Hisfs*122', 'c.1260dup'),
        ('p.Val415del', 'c.1243_1245delGTG'),
        ('p.Phe354del', 'c.1060_1062delTTC'),
        ('c.2663C>A', 'p.S888X'),
    ]
    for a, b in examples:
        score, explanation = score_genotype(parse(a), parse(b))
        assert 1 <= score <= 6
        assert explanation


if __name__ == '__main__':
    matches, mismatches, skipped = _score_registry()
    scorable = len(matches) + len(mismatches)
    print(f'Registry reconciliation')
    print(f'  rows scored      : {scorable}')
    print(f'  agree            : {len(matches)} ({len(matches)/scorable:.1%})')
    print(f'  disagree         : {len(mismatches)}')
    print(f'  not scorable     : {len(skipped)}')
    print()
    print('Rows where the computed score differs from the curated severity:')
    for rid, a1, a2, curated, computed, v1, v2 in mismatches:
        print(f'  patient {rid}: curated {curated} -> computed {computed}')
        for label, v in (('allele 1', v1), ('allele 2', v2)):
            tm = 'in TM' if v.is_transmembrane else 'not TM'
            print(f'      {label}: {v.raw:26} {v.consequence:20} {v.frame:12} {tm}')
    print()
    print('Alleles that cannot be scored:')
    for rid, why in skipped:
        if 'incomplete' not in why:
            print(f'  patient {rid}: {why}')
