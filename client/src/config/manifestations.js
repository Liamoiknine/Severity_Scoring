// The four cardinal manifestations of Wolfram Syndrome.
//
// `predicts` records what the paper found about the severity score's
// relationship to each one. It is not decoration: the score is only validated
// for diabetes mellitus, so a chart of hearing loss by severity has to say so
// or it misleads. See Oiknine et al. (2026), Results and Conclusion.
//
// `publishedMedian` is Table 3 of the paper (the 324-patient cohort), kept so
// the app can show this registry's numbers against the published ones. This
// registry is the Urano Lab's own 213 patients, a subset of that cohort, so the
// two will not match exactly and should not be expected to.

export const MANIFESTATIONS = [
  {
    key: 'dm',
    label: 'Diabetes mellitus',
    short: 'DM',
    predicts: 'strong',
    finding: 'Onset falls steadily as the severity score rises. This is the ' +
             'association the scoring system is validated on.',
    publishedMedian: { 1: 11.0, 2: 9.0, 3: 6.0, 4: 8.0, 5: 4.3, 6: 4.4 },
    publishedTierMedian: { mild: 9.0, moderate: 6.5, severe: 4.6 },
    publishedOverall: { median: 6.0, n: 324 },
  },
  {
    key: 'oa',
    label: 'Optic atrophy',
    short: 'OA',
    predicts: 'modest',
    finding: 'Onset trends earlier with higher scores, but less consistently ' +
             'than diabetes mellitus. No two adjacent scores differ ' +
             'significantly. Optic atrophy is often noticed gradually, which ' +
             'may bias recorded onset ages later.',
    publishedMedian: { 1: 15.0, 2: 10.0, 3: 9.0, 4: 13.0, 5: 10.0, 6: 9.0 },
    publishedTierMedian: { mild: 14.0, moderate: 11.0, severe: 9.0 },
    publishedOverall: { median: 11.0, n: 306 },
  },
  {
    key: 'hl',
    label: 'Hearing loss',
    short: 'HL',
    predicts: 'none',
    finding: 'Onset shows no relationship to the severity score. Neither ' +
             'variant type nor transmembrane location predicts it, which ' +
             'matches earlier studies.',
    publishedMedian: { 1: 15.5, 2: 8.0, 3: 11.0, 4: 15.0, 5: 10.0, 6: 13.0 },
    publishedTierMedian: null,
    publishedOverall: { median: 14.0, n: 195 },
  },
  {
    key: 'di',
    label: 'Diabetes insipidus',
    short: 'DI',
    predicts: 'none',
    finding: 'Onset shows no relationship to the severity score. Neither ' +
             'variant type nor transmembrane location predicts it, which ' +
             'matches earlier studies.',
    publishedMedian: { 1: 14.0, 2: 11.5, 3: 14.6, 4: 12.0, 5: 9.8, 6: 12.0 },
    publishedTierMedian: null,
    publishedOverall: { median: 13.0, n: 149 },
  },
];

export const MANIFESTATION_BY_KEY = Object.fromEntries(
  MANIFESTATIONS.map((m) => [m.key, m]),
);

export const MANIFESTATION_KEYS = MANIFESTATIONS.map((m) => m.key);

// How to phrase `predicts` where it has to be read at a glance.
export const PREDICTS_LABEL = {
  strong: 'Severity predicts onset',
  modest: 'Severity predicts onset weakly',
  none: 'Severity does not predict onset',
};
