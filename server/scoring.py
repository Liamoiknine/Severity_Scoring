"""The Wolfram Syndrome severity score, 1-6.

Transcribed directly from the Urano Lab classification write-up. Severity is
defined by age of onset of the core manifestations, and predicted from two
genotypic features (Lee et al., 2023):

  * whether each allele is in-frame (missense, ins/del) or out-of-frame
    (frameshift/nonsense), and
  * whether an in-frame variant lies inside a transmembrane domain.

    Score 1: both alleles in-frame; neither variant in a TM domain.
    Score 2: both alleles in-frame; one variant in a TM domain.
    Score 3: both alleles in-frame; both variants in TM domains.
    Score 4: one in-frame + one out-of-frame; the in-frame variant is NOT in a
             TM domain.
    Score 5: one in-frame + one out-of-frame; the in-frame variant IS in a
             TM domain.
    Score 6: both alleles out-of-frame.

Note the asymmetry in 4 vs 5: only the *in-frame* allele's location matters.
The out-of-frame allele's position is not part of the classification, because a
truncating variant disrupts the protein regardless of where it sits.
"""

DESCRIPTIONS = {
    1: 'Both variants are in-frame and neither lies in a transmembrane domain.',
    2: 'Both variants are in-frame and one lies in a transmembrane domain.',
    3: 'Both variants are in-frame and both lie in transmembrane domains.',
    4: ('One variant is out-of-frame; the in-frame variant does not lie in a '
        'transmembrane domain.'),
    5: ('One variant is out-of-frame; the in-frame variant lies in a '
        'transmembrane domain.'),
    6: 'Both variants are out-of-frame.',
}


def score_genotype(variant_1, variant_2):
    """Score two parsed Variants. Returns (score, explanation)."""
    in_frame = [v for v in (variant_1, variant_2) if v.is_in_frame]
    out_of_frame = [v for v in (variant_1, variant_2) if not v.is_in_frame]

    if len(in_frame) == 2:
        transmembrane = [v for v in in_frame if v.is_transmembrane]
        score = {0: 1, 1: 2, 2: 3}[len(transmembrane)]
        explanation = (
            f'Both alleles are in-frame and {_count_phrase(len(transmembrane))} '
            'in a transmembrane domain.')
    elif len(out_of_frame) == 2:
        score = 6
        explanation = 'Both alleles are out-of-frame (frameshift or nonsense).'
    else:
        remaining = in_frame[0]
        score = 5 if remaining.is_transmembrane else 4
        domain = remaining.transmembrane_domain
        where = (f'inside transmembrane domain {domain[0]}-{domain[1]}'
                 if domain else 'outside every transmembrane domain')
        explanation = (
            'One allele is out-of-frame and one is in-frame; the in-frame '
            f'variant sits {where}.')

    return score, explanation


def _count_phrase(n):
    return {0: 'neither lies', 1: 'one lies', 2: 'both lie'}[n]
