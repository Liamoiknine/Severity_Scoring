"""Parse a WFS1 variant in HGVS-style notation and classify it the way the
Urano Lab severity system requires.

The severity system needs exactly two facts about each allele:

  1. Is the variant in-frame (missense, in-frame ins/del) or out-of-frame
     (frameshift, nonsense)?
  2. Does it lie within a transmembrane domain of wolframin?

Everything in this module exists to answer those two questions from whatever
notation a user or the registry happens to supply. Notation in the wild is
inconsistent -- the registry alone spells frameshifts as `fs*29`, `fsx25`,
`fsTer68`, `fs*?`, and bare `fs` -- so the parser accepts the variants it has
actually been shown rather than strict HGVS only.

Coding-notation variants are resolved against the real NM_006005.3 sequence
(see wfs1.py), which is what makes it possible to tell that c.1112G>A is a
nonsense variant and that c.1549delC shifts the reading frame.
"""
import re
import unicodedata

from wfs1 import (
    coding_to_aa_position,
    is_in_transmembrane,
    premature_stop_position,
    one_to_three,
    overlaps_transmembrane,
    PROTEIN_LENGTH,
    residue_at,
    STOP_ALIASES,
    substitute,
    three_to_one,
    transmembrane_domain_of,
)

# --- Vocabulary ------------------------------------------------------------

IN_FRAME = 'in-frame'
OUT_OF_FRAME = 'out-of-frame'

#: How a variant spanning several residues is tested against the transmembrane
#: domains.
#:
#:   'overlap' - count the variant as transmembrane if ANY affected residue
#:               falls in a domain. Interval intersection is the standard
#:               convention for deciding whether a variant affects a protein
#:               feature, and the functional literature finds that in-frame
#:               deletions inside transmembrane helices cause severe or complete
#:               loss of function even when only one residue is removed. A
#:               deletion that begins outside a domain and extends into it is
#:               still disrupting that helix.
#:   'start'    - test only the variant's first affected residue. This is what
#:               the original implementation did, and it reproduces the
#:               registry's curated assignments exactly.
#:
#: The two rules disagree on exactly one registry patient (#91,
#: p.Leu554_Tyr563delinsHis, whose last residue is the first residue of
#: TM 563-583): 'overlap' scores it 5, 'start' scores it 4 to match the
#: curated value. Single-residue positions are unaffected either way.
TRANSMEMBRANE_RULE = 'overlap'

#: Consequence -> frame class, per the severity write-up: "in-frame (missense,
#: ins/del)" vs "out-of-frame (frameshift/nonsense)".
FRAME_OF = {
    'missense': IN_FRAME,
    'synonymous': IN_FRAME,
    'inframe_deletion': IN_FRAME,
    'inframe_insertion': IN_FRAME,
    'inframe_duplication': IN_FRAME,
    'inframe_indel': IN_FRAME,
    'nonsense': OUT_OF_FRAME,
    'frameshift': OUT_OF_FRAME,
    'start_loss': OUT_OF_FRAME,
    'stop_loss': OUT_OF_FRAME,
}

#: Human-readable consequence names for the UI.
LABEL_OF = {
    'missense': 'missense',
    'synonymous': 'synonymous (silent)',
    'inframe_deletion': 'in-frame deletion',
    'inframe_insertion': 'in-frame insertion',
    'inframe_duplication': 'in-frame duplication',
    'inframe_indel': 'in-frame insertion/deletion',
    'nonsense': 'nonsense',
    'frameshift': 'frameshift',
    'start_loss': 'start-codon loss',
    'stop_loss': 'stop-codon loss',
}


class VariantParseError(ValueError):
    """Raised when notation cannot be interpreted at all."""


class Variant:
    """A parsed, classified variant."""

    def __init__(self, raw, notation, consequence, aa_start, aa_end=None,
                 reasons=None, warnings=None):
        self.raw = raw
        self.notation = notation                  # 'protein' | 'coding'
        self.consequence = consequence            # key into FRAME_OF
        self.aa_start = aa_start
        self.aa_end = aa_end if aa_end is not None else aa_start
        self.reasons = reasons or []
        self.warnings = warnings or []
        self._check_within_protein()

    def _check_within_protein(self):
        """Refuse a residue that wolframin does not have.

        Only single-base coding substitutions used to be range-checked, because
        those go through substitute(), which returns None past the end of the
        CDS. Everything else -- protein notation, and every coding range --
        reached here unchecked, so p.Arg99999Cys and c.1_999999999999del were
        both scored and answered with a straight face. A position outside the
        protein is not a variant this classification can describe, so it is
        rejected rather than guessed at.
        """
        for position in (self.aa_start, self.aa_end):
            if position is None:
                continue
            if not isinstance(position, int) or position < 1:
                raise VariantParseError(
                    f'residue {position} is not a position in wolframin '
                    f'(1-{PROTEIN_LENGTH})')
            if position > PROTEIN_LENGTH:
                raise VariantParseError(
                    f'residue {position} lies past the end of wolframin, '
                    f'which is {PROTEIN_LENGTH} amino acids long')
        if (self.aa_start is not None and self.aa_end is not None
                and self.aa_end < self.aa_start):
            raise VariantParseError(
                f'range {self.aa_start}-{self.aa_end} ends before it begins')

    @property
    def frame(self):
        return FRAME_OF[self.consequence]

    @property
    def is_in_frame(self):
        return self.frame == IN_FRAME

    @property
    def is_transmembrane(self):
        if TRANSMEMBRANE_RULE == 'overlap':
            return overlaps_transmembrane(self.aa_start, self.aa_end)
        return is_in_transmembrane(self.aa_start)

    @property
    def transmembrane_domain(self):
        if TRANSMEMBRANE_RULE == 'overlap':
            return transmembrane_domain_of(self.aa_start, self.aa_end)
        return transmembrane_domain_of(self.aa_start)

    def to_dict(self):
        domain = self.transmembrane_domain
        span = (str(self.aa_start) if self.aa_start == self.aa_end
                else f'{self.aa_start}-{self.aa_end}')
        return {
            'input': self.raw,
            'notation': self.notation,
            'consequence': LABEL_OF.get(self.consequence, self.consequence),
            'frame': self.frame,
            'amino_acid_position': span,
            'is_transmembrane': self.is_transmembrane,
            'transmembrane_domain': (f'{domain[0]}-{domain[1]}' if domain else None),
            'reasons': list(self.reasons),
            'warnings': list(self.warnings),
        }

    def __repr__(self):
        return (f'<Variant {self.raw!r} {self.consequence} {self.frame} '
                f'aa={self.aa_start}-{self.aa_end} tm={self.is_transmembrane}>')


# --- Normalization ---------------------------------------------------------

#: Characters that carry no meaning in a notation but ride along with a paste:
#: zero-width spaces and joiners from web pages, and the byte-order mark that
#: leads a cell copied out of a spreadsheet.
_INVISIBLE = dict.fromkeys(map(ord, '​‌‍⁠﻿'))

#: Characters a word processor or PDF substitutes for the ASCII ones HGVS uses.
#: Typing c.1672C>T into Word and pasting it back yields the arrow; copying a
#: range out of a PDF yields en dashes. Neither is the user's mistake.
_SUBSTITUTIONS = {
    '–': '-', '—': '-', '−': '-',        # en, em, minus
    '→': '>', '⟶': '>', '⇒': '>', '»': '>',   # arrows
    '‘': "'", '’': "'", '“': '"', '”': '"',   # smart quotes
    ' ': ' ', ' ': ' ', ' ': ' ',        # non-breaking spaces
}

#: Wrapping a value in quotes or brackets is what a spreadsheet, a CSV or a
#: chat client does to it, not something a person means.
_WRAPPERS = '"\'`<>[]{}'


def _normalize_text(text):
    """Strip what a paste adds, without altering what the notation says."""
    # NFKC folds compatibility forms, so fullwidth digits pasted from some
    # East Asian input methods become the ASCII ones the patterns expect.
    cleaned = unicodedata.normalize('NFKC', text)
    cleaned = cleaned.translate(_INVISIBLE)
    for source, target in _SUBSTITUTIONS.items():
        cleaned = cleaned.replace(source, target)
    cleaned = cleaned.strip().strip(_WRAPPERS).strip()

    # Trailing sentence punctuation, from a notation quoted mid-sentence, and
    # a stray cis separator left behind while editing. The separator has to go
    # here rather than only in parse_allele, because the client trims the field
    # before sending: "p.Arg558Cys & " arrives as "p.Arg558Cys &", and
    # _CIS_SEPARATOR wants whitespace on both sides of the ampersand.
    cleaned = cleaned.rstrip('.,;:-&+ ').strip()

    # Leading '-' and '+' are stripped from NEITHER end, because at the front
    # of a position they are the notation: c.-20 is upstream of the start
    # codon and c.631+2 is intronic. Stripping them turned '-20A>G' into
    # '20A>G', which the prefix guess then read as coding and scored as a
    # missense at residue 7 -- a confident answer to a different question,
    # which is far worse than a rejection.
    return cleaned.lstrip('&,;: ').strip()


def _reject_if_not_ascii(segment):
    """Catch letters that look Latin but are not.

    A Greek Alpha or a Cyrillic es inside p.Arg558Cys renders identically to
    the Latin letter, so the notation looks perfect and fails anyway. Without
    this the message is "unrecognized notation" against text that appears
    entirely correct, which is unfalsifiable from the user's side.
    """
    for character in segment:
        if character.isalpha() and not character.isascii():
            name = unicodedata.name(character, 'an unnamed character')
            raise VariantParseError(
                f'{segment!r} contains a non-Latin letter ({name}) that looks '
                'like an ordinary one. This usually comes from copying out of '
                'a document; retyping the notation will fix it')


def _segments(text):
    """Split combined notation into candidate single-variant strings.

    The registry stores alleles like ``c.2663 C>A; p.S888X`` and
    ``c.1037C>T (p.Pro346Leu)``, so a pasted value may describe one variant
    twice. Protein segments come back first because they state the consequence
    directly.
    """
    cleaned = _normalize_text(text)
    parts = re.split(r'[;,]|\s*\(\s*|\s*\)\s*', cleaned)
    parts = [_normalize_text(p) for p in parts]
    parts = [p for p in parts if p and p.lower() not in ('p', 'c')]

    protein = [p for p in parts if p.lower().startswith('p.')]
    coding = [p for p in parts if p.lower().startswith('c.')]
    other = [p for p in parts if p not in protein and p not in coding]
    return protein + coding + other


def _strip_prefix(segment, prefix):
    body = segment.strip()
    if body.lower().startswith(prefix):
        body = body[len(prefix):]
    return body.strip().strip('()').replace(' ', '')


def _position_in(token):
    """Pull the residue number out of 'Leu567', '505Cys', or '567'."""
    match = re.search(r'\d+', token or '')
    return int(match.group()) if match else None


def _is_stop(code):
    return code is not None and code.strip().lower() in STOP_ALIASES


# --- Protein notation ------------------------------------------------------

_AA = r'(?:[A-Za-z]{3}|[A-Z])'

# Frameshift, in every spelling the registry uses: fs*122, fsx25, fsTer68,
# fs*?, fs64*, or a bare fs. An optional new residue may precede the `fs`.
_P_FRAMESHIFT = re.compile(rf'^({_AA})(\d+)({_AA})?fs.*$', re.I)

# Frameshift written without the `fs`, e.g. p.Val412Ser*29 -- a substituted
# residue followed by an asterisk AND a length. The length is what marks it as
# a frameshift rather than a stop.
_P_FS_IMPLIED = re.compile(rf'^({_AA})(\d+)({_AA})\*(\d+|\?)$', re.I)

# Nonsense: the new residue is a stop. p.Trp613*, p.S888X, p.Trp700Ter.
_P_NONSENSE = re.compile(rf'^({_AA})(\d+)(\*|X|Ter|Stop)$', re.I)

# Substitution. A bare trailing asterisk with no length is a typo (see the
# `p.Pro346Leu*` note in _classify_protein) and does not mean a stop.
_P_SUBSTITUTION = re.compile(rf'^({_AA})(\d+)({_AA})(\*?)$', re.I)

# Single-residue deletion or duplication: p.Val415del, p.F354del.
_P_SINGLE_INDEL = re.compile(rf'^({_AA})(\d+)(del|dup)$', re.I)

# Residue range, with or without an operation suffix.
_P_RANGE = re.compile(r'^([A-Za-z]*\d+[A-Za-z]*?)_([A-Za-z]*\d+)(.*)$', re.I)

# Start-codon loss: p.Met1?, p.M1?
_P_START_LOSS = re.compile(rf'^({_AA})1\?$', re.I)
#: p.Arg558= -- the residue is unchanged. Valid HGVS, outside the classification.
_P_SYNONYMOUS = re.compile(rf'^({_AA})(\d+)=$', re.I)


def _check_reference_residue(position, expected_one_letter, warnings):
    """Warn if the residue named in the notation is not what NM_006005.3 has."""
    actual = residue_at(position)
    if actual is None:
        warnings.append(
            f'position {position} is outside wolframin (1-890); '
            'the transmembrane test may not be meaningful')
        return
    if expected_one_letter and actual != expected_one_letter:
        warnings.append(
            f'notation says {one_to_three(expected_one_letter)}{position}, but '
            f'the WFS1 reference has {one_to_three(actual)}{position} - '
            'check the position')


def _classify_protein(segment):
    body = _strip_prefix(segment, 'p.')
    if not body:
        raise VariantParseError(f'no variant after "p." in {segment!r}')

    reasons, warnings = [], []

    match = _P_START_LOSS.match(body)
    if match:
        reasons.append('abolishes the start codon, so no protein is produced')
        return Variant(segment, 'protein', 'start_loss', 1,
                       reasons=reasons, warnings=warnings)

    match = _P_FRAMESHIFT.match(body)
    if match:
        groups = [g for g in match.groups() if g is not None]
        original, position = groups[0], int(groups[1])
        _check_reference_residue(position, _require_one(original, segment), warnings)
        reasons.append(f'frameshift beginning at residue {position}, which '
                       'changes the reading frame downstream')
        return Variant(segment, 'protein', 'frameshift', position,
                       reasons=reasons, warnings=warnings)

    match = _P_FS_IMPLIED.match(body)
    if match:
        original, position, new, length = match.groups()
        position = int(position)
        _require_one(new, segment)
        _check_reference_residue(position, _require_one(original, segment), warnings)
        warnings.append(
            f'read as a frameshift: "{body}" gives a new residue and a length '
            f'({new}...*{length}) but omits "fs". The unambiguous form is '
            f'p.{original}{position}{new}fs*{length}')
        reasons.append(f'frameshift beginning at residue {position}')
        return Variant(segment, 'protein', 'frameshift', position,
                       reasons=reasons, warnings=warnings)

    match = _P_SINGLE_INDEL.match(body)
    if match:
        original, position, operation = match.groups()
        position = int(position)
        _check_reference_residue(position, _require_one(original, segment), warnings)
        consequence = ('inframe_deletion' if operation.lower() == 'del'
                       else 'inframe_duplication')
        verb = 'deletes' if operation.lower() == 'del' else 'duplicates'
        reasons.append(f'{verb} one whole residue at {position}; protein-level '
                       'notation describes complete residues, so the reading '
                       'frame is preserved')
        return Variant(segment, 'protein', consequence, position,
                       reasons=reasons, warnings=warnings)

    match = _P_RANGE.match(body)
    if match:
        first, second, rest = match.groups()
        start, end = _position_in(first), _position_in(second)
        if start is None or end is None:
            raise VariantParseError(f'could not read a residue range from {segment!r}')
        rest_lower = (rest or '').lower()
        if rest_lower.startswith('delins'):
            consequence, verb = 'inframe_indel', 'replaces'
        elif rest_lower.startswith('del'):
            consequence, verb = 'inframe_deletion', 'deletes'
        elif rest_lower.startswith('dup'):
            consequence, verb = 'inframe_duplication', 'duplicates'
        elif rest_lower.startswith('ins'):
            consequence, verb = 'inframe_insertion', 'inserts into'
        else:
            consequence, verb = 'inframe_indel', 'alters'
            warnings.append(
                f'"{body}" names a residue range but no operation '
                '(del/dup/ins). Either way a whole number of residues is '
                'affected, so it is treated as an in-frame change')
        count = abs(end - start) + 1
        reasons.append(f'{verb} {count} whole residue(s) across {start}-{end}; '
                       'a whole number of residues preserves the reading frame')
        return Variant(segment, 'protein', consequence, start, end,
                       reasons=reasons, warnings=warnings)
    match = _P_NONSENSE.match(body)
    if match:
        original, position, _stop = match.groups()
        position = int(position)
        _check_reference_residue(position, _require_one(original, segment), warnings)
        reasons.append(f'introduces a stop codon at residue {position}, '
                       'truncating the protein')
        return Variant(segment, 'protein', 'nonsense', position,
                       reasons=reasons, warnings=warnings)

    match = _P_SUBSTITUTION.match(body)
    if match:
        original, position, new, trailing_star = match.groups()
        position = int(position)
        new_one = _safe_one(new)
        if new_one is None:
            raise VariantParseError(
                f'{segment!r}: {new!r} is not a recognized amino acid code')
        if _is_stop(new):
            reasons.append(f'introduces a stop codon at residue {position}')
            return Variant(segment, 'protein', 'nonsense', position,
                           reasons=reasons, warnings=warnings)
        original_one = _require_one(original, segment)
        _check_reference_residue(position, original_one, warnings)
        if trailing_star:
            # p.Pro346Leu* -- a residue-for-residue substitution with a stray
            # asterisk. A stop would be written p.Pro346Ter / p.Pro346*, and a
            # frameshift would carry a length (fs*122), so the asterisk here
            # carries no meaning and the variant is read as missense.
            warnings.append(
                f'ignored the trailing "*" in "{body}": residue {position} is '
                f'substituted by {one_to_three(new_one)}, which is a missense '
                f'change. A stop codon would be written p.{original}{position}Ter')
        if original_one and original_one == new_one:
            reasons.append(f'residue {position} is unchanged '
                           f'({one_to_three(new_one)}), so the variant is silent')
            return Variant(segment, 'protein', 'synonymous', position,
                           reasons=reasons, warnings=warnings)
        reasons.append(
            f'substitutes {one_to_three(original_one or original)}{position} '
            f'with {one_to_three(new_one)}, preserving the reading frame')
        return Variant(segment, 'protein', 'missense', position,
                       reasons=reasons, warnings=warnings)

    if _P_SYNONYMOUS.match(body):
        raise VariantParseError(
            f'{segment!r} describes a synonymous change, which leaves the '
            'amino acid unaltered. The severity classification covers '
            'missense, in-frame insertion/deletion, frameshift and nonsense '
            'changes, so there is nothing here for it to score')

    raise VariantParseError(f'unrecognized protein notation: {segment!r}')


def _safe_one(code):
    """three_to_one that returns None instead of raising, for reference checks."""
    try:
        return three_to_one(code)
    except (ValueError, AttributeError):
        return None


def _require_one(code, segment):
    """Normalize a named residue, rejecting notation that invents a code.

    The residue patterns match any three letters, so `p.Xyz753X` is
    structurally valid. Without this check it would be accepted as nonsense at
    residue 753 and silently scored.
    """
    one = _safe_one(code)
    if one is None:
        raise VariantParseError(
            f'{segment!r}: {code!r} is not a recognized amino acid code')
    return one


# --- Coding notation -------------------------------------------------------

_C_SUBSTITUTION = re.compile(r'^(\d+)([ACGTN]+)>([ACGTN]+)$', re.I)
_C_DELINS = re.compile(r'^(\d+)(?:_(\d+))?del([A-Za-z]*)ins([A-Za-z]+|\d+)$', re.I)
_C_DELINS_BARE = re.compile(r'^(\d+)(?:_(\d+))?delins([A-Za-z]+|\d+)$', re.I)
_C_INSERTION = re.compile(r'^(\d+)(?:_(\d+))?ins([A-Za-z]+|\d+)$', re.I)
_C_DELETION = re.compile(r'^(\d+)(?:_(\d+))?del([A-Za-z]*|\d*)$', re.I)
_C_DUPLICATION = re.compile(r'^(\d+)(?:_(\d+))?dup([A-Za-z]*|\d*)$', re.I)


def _span_length(start, end, described, segment=None):
    """How many bases an indel touches.

    Prefers an explicit range (c.1243_1245 -> 3), then an explicit count
    (del16 -> 16) or the listed bases (delGTG -> 3), and falls back to a single
    base (c.1549del -> 1).

    A single position with several listed bases (c.1620delGTG) is rejected
    rather than guessed at: it is not valid HGVS -- Mutalyzer refuses to
    normalize it and Ensembl VEP reads it as a one-base deletion, i.e. a
    frameshift, while the listed bases suggest an in-frame three-base deletion.
    Those two readings give different severity scores, so the notation has to be
    corrected rather than interpreted.
    """
    if end is not None:
        return abs(int(end) - int(start)) + 1
    if described:
        if described.isdigit():
            return int(described)
        if len(described) > 1:
            raise VariantParseError(
                f'{segment or "c." + str(start)}: a single position is given with '
                f'{len(described)} bases ({described}), which is ambiguous - it '
                f'could mean one base at c.{start} or {len(described)} bases from '
                f'c.{start}, and those differ in whether the reading frame '
                f'shifts. Write the range explicitly, e.g. '
                f'c.{start}_{int(start) + len(described) - 1}del{described}')
        return len(described)
    return 1


def _frame_effect(net_change):
    """A length change that is not a multiple of three shifts the frame."""
    return net_change % 3 != 0


def _coding_range_to_aa(c_start, c_end):
    return (coding_to_aa_position(c_start),
            coding_to_aa_position(c_end if c_end else c_start))


def _normalize_coding_body(body):
    """Accept `c.1230-1233delCTCT`, which uses '-' where HGVS wants '_'.

    Only rewritten when the second number is larger, so genuine intronic
    offsets like c.316-2A>G are left alone for the splice check below.
    """
    match = re.match(r'^(\d+)-(\d+)(del|dup|ins)', body, re.I)
    if match and int(match.group(2)) > int(match.group(1)):
        return body.replace('-', '_', 1)
    return body


def _classify_coding(segment):
    body = _strip_prefix(segment, 'c.')
    if not body:
        raise VariantParseError(f'no variant after "c." in {segment!r}')

    body = _normalize_coding_body(body)
    reasons, warnings = [], []

    # Intronic positions (c.631+2, c.316-2) lie outside the coding sequence, so
    # there is no codon to translate. The severity classification is defined
    # only over coding consequences, so a splice variant cannot be scored --
    # say so plainly instead of failing as unreadable notation.
    if re.match(r'^\d+\s*[+-]', body):
        raise VariantParseError(
            f'{segment!r} describes an intronic position (a "+" or "-" offset '
            'from the coding sequence), which usually means a splice-region '
            'variant. The severity classification covers missense, in-frame '
            'insertion/deletion, frameshift and nonsense changes only, so this '
            'variant cannot be scored')

    # c.-20 is upstream of the start codon and c.*20 downstream of the stop.
    # Both are real HGVS and both lie outside the coding sequence, so they get
    # the same explanation rather than reading as a typo.
    if re.match(r'^-\d', body):
        raise VariantParseError(
            f'{segment!r} describes a position in the 5\' untranslated region, '
            'before the start codon. The severity classification is defined '
            'over coding changes only, so this variant cannot be scored')
    if body.startswith('*'):
        raise VariantParseError(
            f'{segment!r} describes a position in the 3\' untranslated region, '
            'after the stop codon. The severity classification is defined over '
            'coding changes only, so this variant cannot be scored')

    match = _C_SUBSTITUTION.match(body)
    if match:
        c_pos, ref, alt = int(match.group(1)), match.group(2), match.group(3)
        if len(ref) == 1 and len(alt) == 1:
            return _classify_coding_substitution(segment, c_pos, ref, alt,
                                                 reasons, warnings)
        # Multi-base substitution: in-frame only if the length is unchanged.
        net = len(alt) - len(ref)
        aa_start, aa_end = _coding_range_to_aa(c_pos, c_pos + len(ref) - 1)
        if _frame_effect(net):
            reasons.append(
                f'replaces {len(ref)} base(s) with {len(alt)}, a net change of '
                f'{net:+d}; not a multiple of 3, so the reading frame shifts')
            return Variant(segment, 'coding', 'frameshift', aa_start, aa_end,
                           reasons=reasons, warnings=warnings)
        reasons.append(f'replaces {len(ref)} base(s) with {len(alt)}, '
                       'preserving the reading frame')
        return Variant(segment, 'coding', 'inframe_indel', aa_start, aa_end,
                       reasons=reasons, warnings=warnings)

    for pattern, kind in ((_C_DELINS, 'delins'), (_C_DELINS_BARE, 'delins_bare'),
                          (_C_INSERTION, 'ins'), (_C_DUPLICATION, 'dup'),
                          (_C_DELETION, 'del')):
        match = pattern.match(body)
        if not match:
            continue

        if kind == 'delins':
            start, end, deleted, inserted = match.groups()
            removed = _span_length(start, end, deleted, segment)
            added = int(inserted) if inserted.isdigit() else len(inserted)
            net, verb = added - removed, f'deletes {removed} base(s) and inserts {added}'
        elif kind == 'delins_bare':
            start, end, inserted = match.groups()
            removed = _span_length(start, end, None if end else '', segment)
            added = int(inserted) if inserted.isdigit() else len(inserted)
            net, verb = added - removed, f'deletes {removed} base(s) and inserts {added}'
        elif kind == 'ins':
            start, end, inserted = match.groups()
            added = int(inserted) if inserted.isdigit() else len(inserted)
            net, verb = added, f'inserts {added} base(s)'
        elif kind == 'dup':
            start, end, described = match.groups()
            added = _span_length(start, end, described, segment)
            net, verb = added, f'duplicates {added} base(s)'
        else:  # del
            start, end, described = match.groups()
            removed = _span_length(start, end, described, segment)
            net, verb = -removed, f'deletes {removed} base(s)'

        c_start = int(start)
        c_end = int(end) if end else c_start
        aa_start, aa_end = _coding_range_to_aa(c_start, c_end)

        if _frame_effect(net):
            reasons.append(
                f'{verb}; {abs(net)} is not a multiple of 3, so the reading '
                'frame shifts from this point onward')
            return Variant(segment, 'coding', 'frameshift', aa_start, aa_end,
                           reasons=reasons, warnings=warnings)

        # The frame survives, but the residues left behind can still spell a
        # stop codon, so the edited sequence has to be translated.
        inserted_bases = '' if kind in ('del',) else None
        if kind in ('delins', 'delins_bare'):
            inserted_bases = inserted if not inserted.isdigit() else None
        if inserted_bases is not None:
            stop_at = premature_stop_position(c_start, c_end, inserted_bases)
            if stop_at is not None:
                reasons.append(
                    f'{verb}; the reading frame is preserved, but the edited '
                    f'sequence introduces a stop codon at residue {stop_at}, '
                    'truncating the protein')
                return Variant(segment, 'coding', 'nonsense', stop_at,
                               reasons=reasons, warnings=warnings)

        consequence = {'del': 'inframe_deletion', 'dup': 'inframe_duplication',
                       'ins': 'inframe_insertion'}.get(kind, 'inframe_indel')
        reasons.append(f'{verb}; a multiple of 3, so the reading frame is preserved')
        return Variant(segment, 'coding', consequence, aa_start, aa_end,
                       reasons=reasons, warnings=warnings)

    raise VariantParseError(f'unrecognized coding notation: {segment!r}')


def _classify_coding_substitution(segment, c_pos, ref, alt, reasons, warnings):
    """Resolve a single-base coding substitution against NM_006005.3.

    Without the reference sequence a coding substitution looks harmless, which
    is why this has to translate: c.1112G>A reads as an ordinary substitution
    but actually creates a stop codon.
    """
    result = substitute(c_pos, ref, alt)
    if result is None:
        raise VariantParseError(
            f'c.{c_pos} lies outside the WFS1 coding sequence (1-2673)')

    aa_pos = result['aa_position']
    original, new = result['original_aa'], result['new_aa']

    if not result['ref_matches']:
        warnings.append(
            f'notation says the reference base at c.{c_pos} is {ref.upper()}, '
            f'but NM_006005.3 has {result["ref_base"]}. Scored using the '
            'position given; please double-check the notation')

    codon_note = (f'codon {aa_pos} {result["original_codon"]}>'
                  f'{result["mutated_codon"]}')

    if new == '*':
        reasons.append(f'{codon_note} changes {one_to_three(original)} to a stop '
                       'codon, truncating the protein')
        return Variant(segment, 'coding', 'nonsense', aa_pos,
                       reasons=reasons, warnings=warnings)
    if original == '*':
        reasons.append(f'{codon_note} removes the stop codon, extending the protein')
        return Variant(segment, 'coding', 'stop_loss', aa_pos,
                       reasons=reasons, warnings=warnings)
    if original == new:
        reasons.append(f'{codon_note} still codes for {one_to_three(new)}, '
                       'so the variant is silent')
        return Variant(segment, 'coding', 'synonymous', aa_pos,
                       reasons=reasons, warnings=warnings)

    reasons.append(f'{codon_note} substitutes {one_to_three(original)} with '
                   f'{one_to_three(new)}, preserving the reading frame')
    return Variant(segment, 'coding', 'missense', aa_pos,
                   reasons=reasons, warnings=warnings)


# --- Entry point -----------------------------------------------------------

#: Separators the registry uses between two DISTINCT variants carried on the
#: same allele, e.g. patient 104's
#: 'c.1549C>T (p.Arg517Cys) & c.1775T>C (p.Leu592Pro)'. These are not
#: alternative spellings of one variant -- ';' and parentheses are.
_CIS_SEPARATOR = re.compile(r'\s+&\s+|\s+\+\s+')


def severity_rank(variant):
    """Order two variants by how severe the classification treats them.

    Out-of-frame outranks in-frame, and among in-frame variants one inside a
    transmembrane domain outranks one outside. This is the ordering implied by
    the score table, where every step up requires either losing the frame or
    moving into a domain.
    """
    if not variant.is_in_frame:
        return 2
    return 1 if variant.is_transmembrane else 0


#: An allele may carry a few variants in cis, so it gets more room than a
#: single notation -- but not unbounded room.
MAX_ALLELE_LENGTH = 600
MAX_CIS_VARIANTS = 6


def parse_allele(text):
    """Parse one allele, which may carry more than one variant in cis.

    An allele bearing two variants is a single complex allele, and its
    functional impact is at least that of its most damaging variant -- so it is
    classified by the most severe consequence, which is also the convention
    variant annotators use when summarizing multiple consequences. The variants
    that were not selected are recorded in the returned Variant's reasons so the
    choice is visible.
    """
    if text is None or not str(text).strip():
        raise VariantParseError('no mutation supplied')

    text = str(text)
    # parse() bounds each piece, but this splits before calling it, so without
    # its own limit a long chain of individually-reasonable variants would still
    # get through. Real complex alleles in the registry carry two.
    if len(text) > MAX_ALLELE_LENGTH:
        raise VariantParseError(
            f'allele is {len(text)} characters long; the longest this accepts '
            f'is {MAX_ALLELE_LENGTH}')

    pieces = [p.strip() for p in _CIS_SEPARATOR.split(text) if p.strip()]
    if len(pieces) > MAX_CIS_VARIANTS:
        raise VariantParseError(
            f'this allele lists {len(pieces)} variants in cis; '
            f'at most {MAX_CIS_VARIANTS} are accepted')
    if len(pieces) == 1:
        # Parse the surviving piece rather than the original text: a stray
        # separator left behind while editing ("p.Arg558Cys & ") splits to one
        # real variant plus nothing, and re-parsing the raw string would carry
        # the dangling separator into the patterns and fail on valid notation.
        return parse(pieces[0])
    if not pieces:
        return parse(text)

    parsed, failures = [], []
    for piece in pieces:
        try:
            parsed.append(parse(piece))
        except VariantParseError as exc:
            failures.append(str(exc))
    if not parsed:
        raise VariantParseError('; '.join(failures))

    parsed.sort(key=severity_rank, reverse=True)
    chosen, others = parsed[0], parsed[1:]
    chosen.reasons.append(
        f'this allele carries {len(pieces)} variants in cis; scored on the most '
        f'severe of them ({chosen.raw})')
    for other in others:
        location = ('in a transmembrane domain' if other.is_transmembrane
                    else 'outside transmembrane domains')
        chosen.reasons.append(
            f'also on this allele: {other.raw} '
            f'({LABEL_OF.get(other.consequence, other.consequence)}, '
            f'{other.frame}, {location})')
    for failure in failures:
        chosen.warnings.append(f'could not interpret one variant on this allele: {failure}')
    return chosen


#: Longest notation we will look at. The longest allele in the registry is 26
#: characters and the most elaborate HGVS forms are well under a hundred, so
#: this is generous. It exists because the parser reaches int() on any run of
#: digits, and CPython refuses to convert a string of more than 4300 digits at
#: all -- that raised ValueError rather than VariantParseError and escaped as a
#: 500. Bounding the input at the boundary is a better answer than catching the
#: symptom: nothing downstream has to think about absurd input.
MAX_NOTATION_LENGTH = 200


def parse(text):
    """Parse and classify a single variant. Raises VariantParseError."""
    if text is None or not str(text).strip():
        raise VariantParseError('no mutation supplied')

    text = str(text)
    if len(text) > MAX_NOTATION_LENGTH:
        raise VariantParseError(
            f'notation is {len(text)} characters long; the longest variant '
            f'notation this accepts is {MAX_NOTATION_LENGTH}')

    segments = _segments(text)
    if not segments:
        raise VariantParseError('no mutation supplied')

    failures = []
    for segment in segments:
        # Before pattern-matching: a lookalike letter produces notation that
        # reads as correct and matches nothing, and "unrecognized" is no help
        # against text that looks right.
        _reject_if_not_ascii(segment)
        lowered = segment.lower()
        try:
            if lowered.startswith('p.'):
                return _classify_protein(segment)
            if lowered.startswith('c.'):
                return _classify_coding(segment)
            # No prefix: guess from the shape of the value. A leading '-' or
            # '*' before digits is a coding position outside the translated
            # region, and belongs with the coding branch so it gets the
            # explanation rather than failing as unreadable protein notation.
            if re.match(r'^[-*]?\d+[ACGTN]*[>_]', segment, re.I) or \
                    re.match(r'^-\d', segment):
                return _classify_coding('c.' + segment)
            return _classify_protein('p.' + segment)
        except VariantParseError as exc:
            failures.append(str(exc))

    raise VariantParseError(
        '; '.join(failures) or f'unrecognized mutation notation: {text!r}')
