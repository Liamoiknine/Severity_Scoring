// The six severity scores and the three-tier consolidation.
//
// The six definitions are the published ones, mirrored here for display only --
// server/scoring.py is the implementation and the single source of truth. If
// these ever disagree, the server is right.
//
// The tiers come from Oiknine et al. (2026), which consolidated 1-2 / 3-4 / 5-6
// after finding significant contrasts between scores 2 and 3 and between 4 and
// 5. The paper is explicit that this grouping is a post hoc summary derived
// from the same data, not an independently validated classification, so the app
// says so wherever it offers the tier view.

export const SCORES = [1, 2, 3, 4, 5, 6];

export const SCORE_CRITERIA = {
  1: 'Both alleles in-frame; neither variant in a transmembrane domain.',
  2: 'Both alleles in-frame; one variant in a transmembrane domain.',
  3: 'Both alleles in-frame; both variants in transmembrane domains.',
  4: 'One allele out-of-frame; the in-frame variant is not in a transmembrane domain.',
  5: 'One allele out-of-frame; the in-frame variant is in a transmembrane domain.',
  6: 'Both alleles out-of-frame.',
};

export const TIERS = [
  { key: 'mild', label: 'Mild', scores: [1, 2] },
  { key: 'moderate', label: 'Moderate', scores: [3, 4] },
  { key: 'severe', label: 'Severe', scores: [5, 6] },
];

export const TIER_OF_SCORE = Object.fromEntries(
  TIERS.flatMap((t) => t.scores.map((s) => [s, t.key])),
);

export function tierOf(score) {
  return score == null ? null : TIER_OF_SCORE[score] ?? null;
}

// Published adjacent-score contrasts, for annotating the unfiltered view only.
// Computing fresh p-values over whatever subset a user has filtered to would
// turn the UI into a p-hacking machine, so the app never does that; it shows
// descriptive statistics live and these fixed, published values as context.
export const PUBLISHED_CONTRASTS = {
  dm: [
    { between: [2, 3], p: 0.008128 },
    { between: [4, 5], p: 0.001535 },
  ],
  oa: [
    { between: [3, 4], p: 0.059694, note: 'near significance' },
  ],
  hl: [],
  di: [],
};

export const TIER_CONTRASTS = {
  dm: [
    { between: ['mild', 'moderate'], p: 0.011445 },
    { between: ['moderate', 'severe'], p: 5.25e-6 },
  ],
  oa: [],
  hl: [],
  di: [],
};

export const UNSCORED = 'unscored';

// Why a patient has no severity score. Only genotypes with two alleles can be
// scored, because the classification is defined by comparing them.
export const UNSCORED_REASON =
  'Single-allele genotypes (dominant variants and carriers) cannot be scored: ' +
  'the classification is defined by comparing two alleles.';
