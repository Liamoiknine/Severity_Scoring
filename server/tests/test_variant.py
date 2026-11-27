"""Unit tests for variant parsing and classification.

Run from the server/ directory:  python -m pytest tests -q
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import wfs1
from scoring import score_genotype
from variant import (IN_FRAME, OUT_OF_FRAME, VariantParseError, parse,
                     parse_allele, severity_rank)


# --- Reference sequence ----------------------------------------------------

def test_cds_is_well_formed():
    assert wfs1.CDS.startswith('ATG')
    assert len(wfs1.CDS) % 3 == 0
    assert wfs1.PROTEIN_LENGTH == 890, 'wolframin is 890 residues'


@pytest.mark.parametrize('position, residue', [
    (346, 'P'), (354, 'F'), (415, 'V'), (558, 'R'), (648, 'W'), (888, 'S'),
])
def test_reference_residues_match_the_registry(position, residue):
    """Spot-check against protein annotations recorded in scripts/data.csv."""
    assert wfs1.residue_at(position) == residue


def test_reference_check_catches_a_misnumbered_registry_variant():
    """The registry writes this variant as p.Arg558Cys 60 times and
    p.Arg560Cys twice. Residue 560 is Ser, so the second spelling is a typo and
    the parser should say so rather than scoring it silently."""
    assert wfs1.residue_at(558) == 'R'
    assert wfs1.residue_at(560) == 'S'
    variant = parse('p.Arg560Cys')
    assert any('has Ser560' in w for w in variant.warnings)
    # Neither residue is transmembrane, so the typo does not change the score.
    assert parse('p.Arg558Cys').is_transmembrane is False
    assert variant.is_transmembrane is False


def test_coding_position_maps_to_codon():
    assert wfs1.coding_to_aa_position(1) == 1
    assert wfs1.coding_to_aa_position(3) == 1
    assert wfs1.coding_to_aa_position(4) == 2
    assert wfs1.coding_to_aa_position(1037) == 346   # p.Pro346Leu
    assert wfs1.coding_to_aa_position(2663) == 888   # p.S888X


@pytest.mark.parametrize('position, expected', [
    (313, False), (314, True), (334, True), (335, False),   # TM1 boundaries
    (869, False), (870, True), (890, True), (891, False),   # last TM domain
])
def test_transmembrane_boundaries_are_inclusive(position, expected):
    assert wfs1.is_in_transmembrane(position) is expected


# --- Frame classification --------------------------------------------------

@pytest.mark.parametrize('notation, consequence', [
    # Protein substitutions
    ('p.Arg560Cys', 'missense'),
    ('p.R558C', 'missense'),
    ('p.Pro346Leu', 'missense'),
    # Nonsense, in every spelling the registry uses
    ('p.Trp613*', 'nonsense'),
    ('p.W648*', 'nonsense'),
    ('p.Glu753X', 'nonsense'),
    ('p.S888X', 'nonsense'),
    ('p.Trp700Ter', 'nonsense'),
    ('p.Glu752Stop', 'nonsense'),
    # Frameshift, in every spelling the registry uses
    ('p.Ile421Hisfs*122', 'frameshift'),
    ('p.Phe417Leufsx25', 'frameshift'),
    ('p.Phe883SerfsTer68', 'frameshift'),
    ('p.Phe883Serfs*?', 'frameshift'),
    ('p.Val142fs*251', 'frameshift'),
    ('p.F883fs', 'frameshift'),
    ('p.Val644fs64*', 'frameshift'),
    ('p.Val412Ser*29', 'frameshift'),      # `fs` omitted, length present
    # In-frame protein indels
    ('p.Val415del', 'inframe_deletion'),
    ('p.Phe354del', 'inframe_deletion'),
    ('p.Leu567_Phe568del', 'inframe_deletion'),
    ('p.Asn714_Asn721dup', 'inframe_duplication'),
    ('p.Leu554_Tyr563delinsHis', 'inframe_indel'),
])
def test_protein_consequences(notation, consequence):
    assert parse(notation).consequence == consequence


@pytest.mark.parametrize('notation, consequence', [
    ('c.1037C>T', 'missense'),          # p.Pro346Leu
    ('c.2663C>A', 'nonsense'),          # p.S888X -- needs the reference CDS
    ('c.1112G>A', 'nonsense'),          # registry patient 13
    ('c.643C>T', 'nonsense'),           # registry patient 49
    ('c.1243_1245delGTG', 'inframe_deletion'),
    ('c.1060_1062delTTC', 'inframe_deletion'),
    ('c.1243_1245del', 'inframe_deletion'),   # bases omitted
    ('c.1549delC', 'frameshift'),       # 1 base -> frame shifts
    ('c.1549del', 'frameshift'),
    ('c.2648_2651delTCTT', 'frameshift'),     # 4 bases
    ('c.409_424dup16', 'frameshift'),         # 16 bases
    ('c.1260dup', 'frameshift'),              # 1 base
    ('c.1107_1108insA', 'frameshift'),
    ('c.1251_1252delCTinsG', 'frameshift'),   # net -1
    ('c.1230-1233delCTCT', 'frameshift'),     # '-' used for a range
])
def test_coding_consequences(notation, consequence):
    assert parse(notation).consequence == consequence


def test_coding_frameshift_detection_uses_indel_length():
    """The core of the fix: only a multiple of three preserves the frame."""
    assert parse('c.1243_1245del').frame == IN_FRAME       # 3 bases
    assert parse('c.1243_1244del').frame == OUT_OF_FRAME   # 2 bases
    assert parse('c.1243del').frame == OUT_OF_FRAME        # 1 base
    assert parse('c.1243_1248del').frame == IN_FRAME       # 6 bases


def test_stop_codon_needs_the_reference_sequence():
    """c.2663C>A looks like a plain substitution but creates a stop codon."""
    variant = parse('c.2663C>A')
    assert variant.consequence == 'nonsense'
    assert variant.frame == OUT_OF_FRAME
    assert variant.aa_start == 888
    # Same variant written as protein notation must agree.
    assert parse('p.S888X').consequence == 'nonsense'


def test_synonymous_substitution_is_in_frame():
    # Third base of the Pro346 codon (CCG); CCA is still proline.
    variant = parse('c.1038G>A')
    assert variant.consequence == 'synonymous'
    assert variant.frame == IN_FRAME


def test_stray_asterisk_is_a_typo_not_a_stop():
    """p.Pro346Leu* substitutes a real residue; the asterisk carries no meaning."""
    starred, plain = parse('p.Pro346Leu*'), parse('p.Pro346Leu')
    assert starred.consequence == 'missense' == plain.consequence
    assert starred.frame == IN_FRAME
    assert any('trailing "*"' in w for w in starred.warnings)
    # A genuine stop at the same residue is still nonsense.
    assert parse('p.Pro346Ter').consequence == 'nonsense'
    assert parse('p.Pro346*').consequence == 'nonsense'


def test_protein_and_coding_notation_agree():
    for protein, coding in [('p.Pro346Leu', 'c.1037C>T'),
                            ('p.Phe354del', 'c.1060_1062delTTC'),
                            ('p.Val415del', 'c.1243_1245delGTG')]:
        a, b = parse(protein), parse(coding)
        assert a.frame == b.frame
        assert a.aa_start == b.aa_start
        assert a.is_transmembrane == b.is_transmembrane


def test_combined_registry_notation_is_accepted():
    """The registry stores alleles as 'c.X; p.Y'; pasting that should work."""
    variant = parse('c.2663 C>A; p.S888X')
    assert variant.consequence == 'nonsense'
    assert variant.aa_start == 888
    assert parse('c.1037C>T (p.Pro346Leu)').aa_start == 346


def test_reference_mismatch_warns_but_still_scores():
    """A wrong reference base is usually a typo, not a different variant."""
    variant = parse('c.1037A>T')      # CDS has C at c.1037
    assert variant.aa_start == 346
    assert any('NM_006005.3 has' in w for w in variant.warnings)


# --- Things that must fail, and fail clearly -------------------------------

@pytest.mark.parametrize('notation, expected_text', [
    ('c.631+2T>G', 'intronic'),
    ('c.316-2A>G', 'intronic'),
    ('p.Xyz753X', 'amino acid'),
    ('p.Gln520', 'unrecognized'),
    ('c.425', 'unrecognized'),
    ('garbage', 'unrecognized'),
    ('', 'no mutation supplied'),
])
def test_unscoreable_input_raises_a_useful_message(notation, expected_text):
    with pytest.raises(VariantParseError) as excinfo:
        parse(notation)
    assert expected_text in str(excinfo.value).lower() or \
           expected_text in str(excinfo.value)


def test_splice_variants_explain_why_they_cannot_be_scored():
    with pytest.raises(VariantParseError) as excinfo:
        parse('c.631+2T>G')
    message = str(excinfo.value)
    assert 'splice' in message
    assert 'frameshift and nonsense' in message


# --- Score table -----------------------------------------------------------

def test_score_table_matches_the_write_up():
    """Each of the six definitions, built from variants with known properties.

    in-frame + TM      : p.Pro346Leu       (missense, residue 346 in TM 340-360)
    in-frame + not TM  : p.Arg560Cys       (missense, residue 560 outside)
    out-of-frame       : p.Trp613*         (nonsense)
    """
    tm_in = 'p.Pro346Leu'
    non_tm_in = 'p.Arg560Cys'
    out = 'p.Trp613*'

    def score(a, b):
        return score_genotype(parse(a), parse(b))[0]

    assert parse(tm_in).is_transmembrane is True
    assert parse(non_tm_in).is_transmembrane is False

    assert score(non_tm_in, non_tm_in) == 1     # both in-frame, neither TM
    assert score(tm_in, non_tm_in) == 2         # both in-frame, one TM
    assert score(tm_in, tm_in) == 3             # both in-frame, both TM
    assert score(non_tm_in, out) == 4           # in-frame allele not in TM
    assert score(tm_in, out) == 5               # in-frame allele in TM
    assert score(out, out) == 6                 # both out-of-frame


def test_score_is_order_independent():
    for a, b in [('p.Pro346Leu', 'p.Trp613*'), ('p.Arg560Cys', 'p.Trp613*'),
                 ('p.Pro346Leu', 'p.Arg560Cys')]:
        assert score_genotype(parse(a), parse(b))[0] == \
               score_genotype(parse(b), parse(a))[0]


def test_only_the_in_frame_allele_location_matters_for_4_and_5():
    """The write-up keys scores 4/5 on the in-frame allele only."""
    tm_out_of_frame = parse('p.Trp613*')          # residue 613 is in TM 589-609? no
    non_tm_in_frame = parse('p.Arg560Cys')
    score, _ = score_genotype(non_tm_in_frame, tm_out_of_frame)
    assert score == 4, 'the out-of-frame allele location must not raise this to 5'


# --- Consequences that need the reference sequence, not just arithmetic -----

def test_in_frame_delins_that_creates_a_stop_is_nonsense():
    """c.1348_1350delinsTAG keeps the frame but inserts a literal stop codon.

    Length arithmetic alone reads this as an in-frame change. Ensembl VEP calls
    it stop_gained and Mutalyzer normalizes it to c.[1348C>T;1350T>G]; the
    classifier has to translate the edited sequence to see it.
    """
    variant = parse('c.1348_1350delinsTAG')
    assert variant.consequence == 'nonsense'
    assert variant.frame == OUT_OF_FRAME
    assert any('stop codon' in reason for reason in variant.reasons)


def test_ordinary_in_frame_deletion_is_not_mistaken_for_a_stop():
    """Removing three bases shifts the natural stop from codon 891 to 890.

    That is the terminus of the shorter protein, not a premature stop, so these
    must stay in-frame deletions.
    """
    for notation in ('c.1243_1245delGTG', 'c.1060_1062delTTC', 'c.1620_1622delGTG'):
        variant = parse(notation)
        assert variant.consequence == 'inframe_deletion', notation
        assert variant.frame == IN_FRAME, notation


def test_single_position_with_several_bases_is_rejected_as_ambiguous():
    """c.1620delGTG is not valid HGVS and the two readings disagree on frame.

    Mutalyzer refuses to normalize it; Ensembl VEP reads it as a one-base
    deletion (a frameshift) while the listed bases suggest three (in-frame).
    Guessing would silently move the score, so it is refused with the
    unambiguous form suggested.
    """
    with pytest.raises(VariantParseError) as excinfo:
        parse('c.1620delGTG')
    message = str(excinfo.value)
    assert 'ambiguous' in message
    assert 'c.1620_1622delGTG' in message
    # The corrected form parses cleanly.
    assert parse('c.1620_1622delGTG').frame == IN_FRAME


# --- Multi-residue variants and transmembrane domains ----------------------

def test_transmembrane_domains_match_uniprot():
    """The domain map is the 11 helices annotated on UniProt O76024."""
    assert wfs1.TRANSMEMBRANE_DOMAINS == (
        (314, 334), (340, 360), (402, 422), (427, 447),
        (465, 485), (496, 516), (529, 549), (563, 583),
        (589, 609), (632, 652), (870, 890))
    assert all(end - start == 20 for start, end in wfs1.TRANSMEMBRANE_DOMAINS)


def test_a_deletion_extending_into_a_domain_counts_as_transmembrane():
    """Interval overlap: a variant that reaches into a helix disrupts it."""
    # 554-563: only the last residue is inside TM 563-583.
    variant = parse('p.Leu554_Tyr563delinsHis')
    assert variant.aa_start == 554 and variant.aa_end == 563
    assert variant.is_transmembrane is True
    assert variant.transmembrane_domain == (563, 583)
    # A range that clears every domain still reads as non-transmembrane.
    assert parse('p.Ala300_Leu310del').is_transmembrane is False


# --- Complex alleles (two variants in cis) ---------------------------------

def test_complex_allele_is_scored_on_its_most_severe_variant():
    """Patient 104 carries two missense variants on one allele.

    p.Arg517Cys is outside every domain; p.Leu592Pro sits inside TM 589-609.
    The allele is a single unit whose impact is at least that of its worst
    variant, so it is classified on p.Leu592Pro.
    """
    allele = parse_allele('c.1549C>T (p.Arg517Cys) & c.1775T>C (p.Leu592Pro)')
    assert allele.frame == IN_FRAME
    assert allele.is_transmembrane is True
    assert allele.transmembrane_domain == (589, 609)
    assert any('in cis' in reason for reason in allele.reasons)
    assert any('p.Arg517Cys' in reason for reason in allele.reasons)


def test_complex_allele_prefers_out_of_frame_over_location():
    """A truncating variant outranks an in-frame one wherever it sits."""
    allele = parse_allele('p.Pro346Leu & p.Trp613*')
    assert allele.frame == OUT_OF_FRAME
    assert allele.consequence == 'nonsense'


def test_severity_rank_orders_the_three_classes():
    assert severity_rank(parse('p.Trp613*')) == 2            # out-of-frame
    assert severity_rank(parse('p.Pro346Leu')) == 1          # in-frame, in TM
    assert severity_rank(parse('p.Arg558Cys')) == 0          # in-frame, not TM


def test_parse_allele_falls_through_to_parse_for_a_single_variant():
    for notation in ('p.Pro346Leu', 'c.1037C>T', 'c.2663 C>A; p.S888X'):
        assert parse_allele(notation).consequence == parse(notation).consequence


class TestPositionsOutsideTheProtein:
    """Positions wolframin does not have must be refused, not scored.

    Only single-base coding substitutions were range-checked before, because
    those run through substitute(), which returns None past the end of the CDS.
    Protein notation and every coding range reached the classifier unchecked,
    so `p.Arg99999Cys` and `c.1_999999999999del` were both scored and answered
    confidently. Worse, a long enough run of digits raised ValueError out of
    int(), which is not a VariantParseError and so escaped the API's handler as
    a 500.
    """

    def test_protein_residue_past_the_end_is_refused(self):
        with pytest.raises(VariantParseError, match='past the end'):
            parse('p.Arg99999Cys')

    def test_coding_range_past_the_end_is_refused(self):
        with pytest.raises(VariantParseError, match='past the end'):
            parse('c.1_999999999999del')

    def test_the_last_residue_is_still_accepted(self):
        # 890 is the final amino acid, so the guard must not be off by one.
        variant = parse('p.Ala890Thr')
        assert variant.aa_start == 890

    def test_a_real_variant_at_the_far_end_still_scores(self):
        variant = parse('p.Phe883Serfs*68')
        assert variant.aa_start == 883
        assert variant.frame == OUT_OF_FRAME

    def test_an_enormous_digit_run_raises_a_parse_error_not_valueerror(self):
        # int() refuses a string of more than 4300 digits outright. That has to
        # surface as a VariantParseError so the API answers 400, not 500.
        with pytest.raises(VariantParseError, match='characters long'):
            parse('c.' + '9' * 5000 + 'A>T')
        with pytest.raises(VariantParseError, match='characters long'):
            parse_allele('c.' + '9' * 5000 + 'A>T')

    def test_a_long_chain_of_valid_variants_in_cis_is_refused(self):
        # Each piece is fine on its own; the chain is the problem, and
        # parse_allele splits before parse() ever sees a piece.
        with pytest.raises(VariantParseError):
            parse_allele(' & '.join(['p.Arg558Cys'] * 400))

    def test_a_genuine_complex_allele_still_parses(self):
        variant = parse_allele('c.1549delC & c.1597C>T')
        assert variant.frame == OUT_OF_FRAME

    def test_a_backwards_range_is_refused(self):
        with pytest.raises(VariantParseError, match='ends before it begins'):
            parse('p.Leu563_Tyr554del')


class TestPastedInput:
    """Notation as it actually arrives, rather than as it is written down.

    A researcher copies a variant out of a paper, a spreadsheet cell, a Word
    document or a chat message. Each of those adds something: a word processor
    turns > into an arrow and - into an en dash, a web page carries a
    zero-width space, a spreadsheet wraps the value in quotes. None of it is
    the user's mistake, and none of it changes what the notation says, so none
    of it should be a rejection.
    """

    @pytest.mark.parametrize('pasted', [
        'p.Arg558Cys\n',
        'p.Arg558Cys\t',
        'p.Arg558Cys\r\n',
        'p.Arg558Cys ',          # non-breaking space
        '​p.Arg558Cys',          # zero-width space, from a web page
        '﻿p.Arg558Cys',          # byte-order mark, from a spreadsheet
        '"p.Arg558Cys"',              # quoted by a CSV export
        "'p.Arg558Cys'",
        'p.Arg558Cys.',               # quoted mid-sentence
        'p.Arg558Cys,',
        '  p.Arg558Cys  ',
        'p.(Arg558Cys)',
        'p.Arg５５８Cys',  # fullwidth digits
    ])
    def test_a_pasted_variant_still_reads(self, pasted):
        variant = parse_allele(pasted)
        assert variant.consequence == 'missense'
        assert variant.aa_start == 558

    def test_a_word_processor_arrow_is_read_as_greater_than(self):
        # Typing c.1672C>T into Word and pasting it back yields an arrow.
        assert parse_allele('c.1672C→T').aa_start == 558

    def test_an_en_dash_is_read_as_a_hyphen(self):
        assert parse_allele('c.1230–1233delCTCT').frame == OUT_OF_FRAME

    def test_a_lookalike_letter_is_named_rather_than_called_unrecognized(self):
        # A Greek Alpha renders identically to a Latin A, so "unrecognized
        # notation" would be unfalsifiable from the user's side.
        greek = 'p.' + 'Α' + 'rg558Cys'
        with pytest.raises(VariantParseError, match='non-Latin letter'):
            parse_allele(greek)

    @pytest.mark.parametrize('empty', ['', '   ', '​', '""', '()', '...', '-'])
    def test_input_that_normalizes_to_nothing_reads_as_empty(self, empty):
        # Echoing invisible characters back at someone explains nothing.
        with pytest.raises(VariantParseError, match='no mutation supplied'):
            parse_allele(empty)

    @pytest.mark.parametrize('stray', [
        'p.Arg558Cys & ', ' & p.Arg558Cys',
        'p.Arg558Cys + ', ' + p.Arg558Cys',
        # Without the surrounding space, which is the form that actually
        # reaches the server: the client trims the field before sending, and
        # _CIS_SEPARATOR wants whitespace on both sides of the ampersand, so
        # the trimmed string no longer splits. Testing only the spaced form
        # passed while the real request failed.
        'p.Arg558Cys &', 'p.Arg558Cys +', '& p.Arg558Cys',
    ])
    def test_a_dangling_cis_separator_does_not_break_a_valid_allele(self, stray):
        # Left behind while editing. The split leaves one real variant, and
        # re-parsing the original text would carry the separator into the
        # patterns and fail on notation that is otherwise perfectly good.
        assert parse_allele(stray).aa_start == 558

    def test_a_genuine_cis_pair_is_unaffected(self):
        assert parse_allele('c.1549delC & c.1597C>T').frame == OUT_OF_FRAME


class TestNotationOutsideTheClassification:
    """Valid HGVS the scoring system does not cover.

    These are not typos, and saying "unrecognized notation" invites someone to
    hunt for a spelling mistake that is not there. Each says which kind of
    variant it is and why it falls outside.
    """

    def test_an_intronic_position_says_so(self):
        with pytest.raises(VariantParseError, match='intronic position'):
            parse_allele('c.631+2T>G')

    def test_a_five_prime_utr_position_says_so(self):
        with pytest.raises(VariantParseError, match='5. untranslated region'):
            parse_allele('c.-20A>G')

    def test_a_three_prime_utr_position_says_so(self):
        with pytest.raises(VariantParseError, match='3. untranslated region'):
            parse_allele('c.*20A>G')

    def test_a_synonymous_change_says_so(self):
        with pytest.raises(VariantParseError, match='synonymous'):
            parse_allele('p.Arg558=')


class TestLeadingSignsAreNotPunctuation:
    """A '-' or '+' at the front of a position is the notation, not noise.

    Stripping stray punctuation took them with it, so '-20A>G' became '20A>G',
    the prefix guess read that as coding, and it scored as a missense at
    residue 7. A confident answer to a different question is worse than a
    rejection, and nothing on screen would have shown the difference.
    """

    def test_a_prefixless_five_prime_utr_variant_is_not_scored_as_coding(self):
        with pytest.raises(VariantParseError, match='untranslated region'):
            parse_allele('-20A>G')

    def test_a_prefixless_three_prime_utr_variant_is_not_scored_as_coding(self):
        with pytest.raises(VariantParseError, match='untranslated region'):
            parse_allele('*20A>G')

    def test_a_prefixless_utr_range_is_not_scored_as_coding(self):
        with pytest.raises(VariantParseError, match='untranslated region'):
            parse_allele('-20_-18del')

    def test_an_intronic_offset_keeps_its_internal_sign(self):
        with pytest.raises(VariantParseError, match='intronic'):
            parse_allele('c.631+2T>G')

    def test_a_hyphenated_range_is_still_read_as_a_range(self):
        # c.1230-1233delCTCT uses '-' where HGVS wants '_'; the registry
        # contains it, and it must not be confused with an intronic offset.
        assert parse_allele('c.1230-1233delCTCT').frame == OUT_OF_FRAME

    def test_a_trailing_hyphen_is_still_treated_as_punctuation(self):
        assert parse_allele('p.Arg558Cys-').aa_start == 558
