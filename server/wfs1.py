"""WFS1 reference data: the coding sequence, the genetic code, and the
transmembrane domain map.

Everything here is static reference information about the gene. It holds no
opinion about severity -- see variant.py for classification and scoring.py for
the score table.
"""
import os

# --- Coding sequence -------------------------------------------------------

_CDS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                         'reference', 'wfs1_cds.fa')


def _load_cds(path=_CDS_PATH):
    with open(path) as fh:
        seq = ''.join(line.strip() for line in fh
                      if line.strip() and not line.startswith(('>', ';')))
    if not seq.startswith('ATG'):
        raise ValueError(f'{path}: CDS does not begin with a start codon')
    if len(seq) % 3:
        raise ValueError(f'{path}: CDS length {len(seq)} is not a multiple of 3')
    return seq


#: NM_006005.3 CDS. Index 0 is HGVS c.1 (first base of the ATG).
CDS = _load_cds()

#: Number of amino acids in wolframin, excluding the terminating stop codon.
PROTEIN_LENGTH = len(CDS) // 3 - 1


# --- Genetic code ----------------------------------------------------------

def _build_codon_table():
    bases = 'TCAG'
    residues = ('FFLLSSSSYY**CC*W' 'LLLLPPPPHHQQRRRR'
                'IIIMTTTTNNKKSSRR' 'VVVVAAAADDEEGGGG')
    return {b1 + b2 + b3: residues[i * 16 + j * 4 + k]
            for i, b1 in enumerate(bases)
            for j, b2 in enumerate(bases)
            for k, b3 in enumerate(bases)}


CODON_TABLE = _build_codon_table()

#: Three-letter to one-letter amino acid codes, plus the stop synonyms the
#: registry uses interchangeably (Ter, Stop, X).
AA_THREE_TO_ONE = {
    'Ala': 'A', 'Arg': 'R', 'Asn': 'N', 'Asp': 'D', 'Cys': 'C',
    'Gln': 'Q', 'Glu': 'E', 'Gly': 'G', 'His': 'H', 'Ile': 'I',
    'Leu': 'L', 'Lys': 'K', 'Met': 'M', 'Phe': 'F', 'Pro': 'P',
    'Ser': 'S', 'Thr': 'T', 'Trp': 'W', 'Tyr': 'Y', 'Val': 'V',
    'Sec': 'U', 'Pyl': 'O',
    'Ter': '*', 'Stp': '*',
}

AA_ONE_TO_THREE = {v: k for k, v in AA_THREE_TO_ONE.items() if v not in 'UO'}

#: Spellings the registry and the literature use for a stop codon.
STOP_ALIASES = {'ter', 'stop', 'x', '*'}


def three_to_one(code):
    """Normalize an amino acid code to one letter.

    Accepts three-letter ('Leu'), one-letter ('L'), and the stop synonyms the
    registry mixes freely ('Ter', 'Stop', 'X', '*'). Raises ValueError if the
    code is not a residue.
    """
    key = (code or '').strip()
    if key.lower() in STOP_ALIASES:
        return '*'
    if len(key) == 1:
        upper = key.upper()
        if upper in AA_ONE_TO_THREE:
            return upper
        raise ValueError(f'unknown amino acid code {code!r}')
    one = AA_THREE_TO_ONE.get(key.title())
    if one is None:
        raise ValueError(f'unknown amino acid code {code!r}')
    return one


def one_to_three(one):
    """'L' -> 'Leu'; '*' -> 'Ter'."""
    return AA_ONE_TO_THREE.get(one, one)


# --- Sequence queries ------------------------------------------------------

def codon_at(aa_pos):
    """The three bases coding for 1-based amino acid `aa_pos`."""
    if aa_pos < 1 or aa_pos > len(CDS) // 3:
        return None
    return CDS[(aa_pos - 1) * 3: aa_pos * 3]


def residue_at(aa_pos):
    """The 1-based amino acid at `aa_pos`, or None if out of range."""
    codon = codon_at(aa_pos)
    return CODON_TABLE.get(codon) if codon else None


def coding_to_aa_position(c_pos):
    """HGVS c.N -> 1-based codon number. c.1-3 are codon 1."""
    return (c_pos - 1) // 3 + 1


def substitute(c_pos, ref, alt):
    """Apply a single-base coding substitution.

    Returns a dict describing the consequence, or None if `c_pos` is outside
    the CDS. `ref_matches` is False when the reference base named in the
    notation disagrees with NM_006005.3 -- the caller should surface that as a
    warning rather than refusing to score, since it usually means a typo in
    the notation rather than a different variant.
    """
    idx = c_pos - 1
    if idx < 0 or idx >= len(CDS):
        return None

    aa_pos = coding_to_aa_position(c_pos)
    codon_start = (aa_pos - 1) * 3
    original = CDS[codon_start:codon_start + 3]

    mutated = list(original)
    mutated[idx - codon_start] = alt.upper()
    mutated = ''.join(mutated)

    return {
        'aa_position': aa_pos,
        'ref_base': CDS[idx],
        'ref_matches': ref is None or CDS[idx].upper() == ref.upper(),
        'original_codon': original,
        'mutated_codon': mutated,
        'original_aa': CODON_TABLE.get(original),
        'new_aa': CODON_TABLE.get(mutated),
    }


def replace_range(c_start, c_end, inserted=''):
    """The CDS with coding positions [c_start, c_end] replaced by `inserted`.

    Returns None if the range falls outside the sequence.
    """
    start, end = c_start - 1, c_end
    if start < 0 or end > len(CDS) or start > end:
        return None
    return CDS[:start] + (inserted or '').upper() + CDS[end:]


def first_stop_codon(sequence):
    """1-based codon number of the first stop codon, or None if there is none."""
    for index in range(0, len(sequence) - 2, 3):
        if CODON_TABLE.get(sequence[index:index + 3]) == '*':
            return index // 3 + 1
    return None


def premature_stop_position(c_start, c_end, inserted=''):
    """Codon of a premature stop introduced by an in-frame change, else None.

    An in-frame deletion or delins keeps the reading frame, but the residues it
    leaves behind can still spell a stop codon -- c.1348_1350delinsTAG inserts
    a literal TAG. Length arithmetic alone cannot see that, so the edited
    sequence has to be translated.
    """
    mutated = replace_range(c_start, c_end, inserted)
    if mutated is None:
        return None
    stop = first_stop_codon(mutated)
    if stop is None:
        return None
    # Compare against the terminus of the EDITED sequence, not the original.
    # Removing three bases shifts the natural stop codon from 891 to 890, which
    # is the normal terminus of the shorter protein rather than a new one.
    if stop < len(mutated) // 3:
        return stop
    return None


# --- Transmembrane domains -------------------------------------------------

#: Wolframin transmembrane domains as 1-based inclusive amino acid ranges,
#: per the Urano Lab severity classification.
TRANSMEMBRANE_DOMAINS = (
    (314, 334), (340, 360), (402, 422), (427, 447),
    (465, 485), (496, 516), (529, 549), (563, 583),
    (589, 609), (632, 652), (870, 890),
)


def is_in_transmembrane(position):
    """True if a single amino acid position falls inside a TM domain."""
    if position is None:
        return False
    return any(start <= position <= end for start, end in TRANSMEMBRANE_DOMAINS)


def overlaps_transmembrane(start, end=None):
    """True if the residue range [start, end] intersects any TM domain.

    A variant spanning several residues counts as transmembrane if any part of
    it lies in a domain, which is how a clinician reads "located within a
    transmembrane domain" for a multi-residue deletion.
    """
    if start is None:
        return False
    if end is None:
        end = start
    lo, hi = min(start, end), max(start, end)
    return any(lo <= d_end and hi >= d_start
               for d_start, d_end in TRANSMEMBRANE_DOMAINS)


def transmembrane_domain_of(start, end=None):
    """The first TM domain the range touches, as (start, end), or None."""
    if start is None:
        return None
    if end is None:
        end = start
    lo, hi = min(start, end), max(start, end)
    for domain in TRANSMEMBRANE_DOMAINS:
        if lo <= domain[1] and hi >= domain[0]:
            return domain
    return None
