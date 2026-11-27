import {
  applyFilters,
  buildAlleleIndex,
  EMPTY_FILTERS,
  facetCounts,
  firstManifestation,
  groupOnset,
  matchesVariant,
  normalizePatient,
  pairedOnset,
  quantile,
  searchAlleles,
  summarize,
} from '../registry';
import { UNSCORED } from '../../config/severity';

/** A raw API record, in the shape the server actually sends. */
function raw(overrides = {}) {
  return {
    id: 1,
    sex: 0,
    age: 27,
    inheritance: 'Recessive',
    severity: 5.0,
    dm: 3.5, oa: 5.0, di: 9.0, hl: 9.0,
    has_dm: true, has_oa: true, has_di: true, has_hl: true,
    allele_1: 'c.2663 C>A; p.S888X',
    allele_1_c: 'c.2663', allele_1_p: 'p.S888X',
    mutation_1: 'nonsense', position_1: 888, tmem_1: 1,
    allele_2: 'c.1060_1062delTTC; p.Phe354del',
    allele_2_c: 'c.1060_1062delTTC', allele_2_p: 'p.Phe354del',
    mutation_2: 'ins/del', position_2: 354, tmem_2: 1,
    ...overrides,
  };
}

describe('normalizePatient', () => {
  it('maps sex by the registry convention, 0 male and 1 female', () => {
    expect(normalizePatient(raw({ sex: 0 })).sex).toBe('Male');
    expect(normalizePatient(raw({ sex: 1 })).sex).toBe('Female');
    expect(normalizePatient(raw({ sex: null })).sex).toBeNull();
  });

  it('treats empty strings and nulls alike as not recorded', () => {
    const p = normalizePatient(raw({ allele_2: '', allele_2_c: '', allele_2_p: '', di: null }));
    expect(p.alleles).toHaveLength(1);
    expect(p.onset.di).toBeNull();
  });

  it('prefers the protein notation but falls back to coding', () => {
    expect(normalizePatient(raw()).alleles[0].notation).toBe('p.S888X');
    const coding = normalizePatient(raw({ allele_1_p: '' }));
    expect(coding.alleles[0].notation).toBe('c.2663');
  });

  it('assigns the published tier from the score', () => {
    expect(normalizePatient(raw({ severity: 1 })).tier).toBe('mild');
    expect(normalizePatient(raw({ severity: 4 })).tier).toBe('moderate');
    expect(normalizePatient(raw({ severity: 6 })).tier).toBe('severe');
    expect(normalizePatient(raw({ severity: null })).tier).toBeNull();
  });

  it('counts how many onset ages are actually recorded', () => {
    expect(normalizePatient(raw()).onsetCount).toBe(4);
    expect(normalizePatient(raw({ di: null, hl: null })).onsetCount).toBe(2);
  });

  it('reads an onset age of zero as recorded, not missing', () => {
    // A symptom present from birth is a real value; `0 || null` would lose it.
    expect(normalizePatient(raw({ hl: 0 })).onset.hl).toBe(0);
    expect(normalizePatient(raw({ hl: 0 })).onsetCount).toBe(4);
  });
});

describe('quantile and summarize', () => {
  it('interpolates the way numpy does by default', () => {
    const sorted = [1, 2, 3, 4];
    expect(quantile(sorted, 0.5)).toBe(2.5);
    expect(quantile(sorted, 0.25)).toBeCloseTo(1.75);
    expect(quantile(sorted, 0.75)).toBeCloseTo(3.25);
  });

  it('handles a single value and an empty list', () => {
    expect(quantile([7], 0.5)).toBe(7);
    expect(quantile([], 0.5)).toBeNull();
    expect(summarize([])).toBeNull();
    expect(summarize([null, null])).toBeNull();
  });

  it('reports Tukey whiskers and keeps outliers separate', () => {
    const stats = summarize([1, 2, 3, 4, 100]);
    expect(stats.n).toBe(5);
    expect(stats.median).toBe(3);
    expect(stats.outliers).toEqual([100]);
    expect(stats.whiskerHigh).toBe(4);
  });

  it('does not invent outliers in a tight distribution', () => {
    const stats = summarize([5, 5, 5, 5]);
    expect(stats.outliers).toEqual([]);
    expect(stats.whiskerLow).toBe(5);
    expect(stats.whiskerHigh).toBe(5);
  });
});

describe('filtering', () => {
  const scored = normalizePatient(raw({ id: 1, severity: 5, sex: 0 }));
  const unscored = normalizePatient(
    raw({ id: 2, severity: null, sex: 1, inheritance: 'Dominant',
          allele_2: '', allele_2_c: '', allele_2_p: '', dm: null }),
  );
  const all = [scored, unscored];

  it('returns everything when no filter is set', () => {
    expect(applyFilters(all, EMPTY_FILTERS)).toHaveLength(2);
  });

  it('matches unscored patients only via the explicit token', () => {
    expect(applyFilters(all, { ...EMPTY_FILTERS, severity: [5] })).toEqual([scored]);
    expect(applyFilters(all, { ...EMPTY_FILTERS, severity: [UNSCORED] })).toEqual([unscored]);
    expect(applyFilters(all, { ...EMPTY_FILTERS, severity: [5, UNSCORED] })).toHaveLength(2);
  });

  it('requires an onset age, not merely the symptom, for withOnset', () => {
    expect(unscored.present.dm).toBe(true);
    expect(applyFilters(all, { ...EMPTY_FILTERS, present: ['dm'] })).toHaveLength(2);
    expect(applyFilters(all, { ...EMPTY_FILTERS, withOnset: ['dm'] })).toEqual([scored]);
  });

  it('combines filters conjunctively', () => {
    expect(
      applyFilters(all, { ...EMPTY_FILTERS, sex: ['Male'], severity: [5] }),
    ).toEqual([scored]);
    expect(
      applyFilters(all, { ...EMPTY_FILTERS, sex: ['Female'], severity: [5] }),
    ).toEqual([]);
  });
});

describe('matchesVariant', () => {
  const patient = normalizePatient(raw());

  it('ignores case, whitespace and the characters notations vary on', () => {
    expect(matchesVariant(patient, 'p.S888X')).toBe(true);
    expect(matchesVariant(patient, 's888x')).toBe(true);
    expect(matchesVariant(patient, ' S888 X ')).toBe(true);
    expect(matchesVariant(patient, 'Phe354')).toBe(true);
  });

  it('searches the coding form and the raw registry string too', () => {
    expect(matchesVariant(patient, 'c.1060_1062')).toBe(true);
    expect(matchesVariant(patient, '2663')).toBe(true);
  });

  it('an empty query matches everything', () => {
    expect(matchesVariant(patient, '')).toBe(true);
    expect(matchesVariant(patient, '   ')).toBe(true);
  });

  it('does not match an unrelated variant', () => {
    expect(matchesVariant(patient, 'p.Arg558Cys')).toBe(false);
  });
});

describe('buildAlleleIndex', () => {
  it('counts patients, not alleles, for a homozygote', () => {
    const homozygote = normalizePatient(
      raw({ allele_1_p: 'p.Val415del', allele_1_c: 'c.1243_1245delGTG',
            allele_2_p: 'p.Val415del', allele_2_c: 'c.1243_1245delGTG' }),
    );
    const index = buildAlleleIndex([homozygote]);
    const entry = index.find((e) => e.notation === 'p.Val415del');
    expect(entry.patients).toBe(1);
  });

  it('indexes the protein and coding forms separately', () => {
    const index = buildAlleleIndex([normalizePatient(raw())]);
    expect(index.find((e) => e.notation === 'p.S888X').kind).toBe('protein');
    expect(index.find((e) => e.notation === 'c.2663').kind).toBe('coding');
  });

  it('orders by how many patients carry the allele', () => {
    // Clear the second allele so the only notations in play are the ones the
    // test names; otherwise the shared fixture allele outnumbers both.
    const single = { allele_1_c: '', allele_2: '', allele_2_c: '', allele_2_p: '' };
    const common = normalizePatient(raw({ id: 1, allele_1_p: 'p.Common', ...single }));
    const other = normalizePatient(raw({ id: 2, allele_1_p: 'p.Common', ...single }));
    const rare = normalizePatient(raw({ id: 3, allele_1_p: 'p.Rare', ...single }));
    const index = buildAlleleIndex([rare, common, other]);
    expect(index[0].notation).toBe('p.Common');
    expect(index[0].patients).toBe(2);
  });
});

describe('searchAlleles', () => {
  const index = buildAlleleIndex([
    normalizePatient(raw({ id: 1, allele_1_p: 'p.Arg558Cys', allele_1_c: '', allele_2_p: '', allele_2_c: '', allele_2: '' })),
    normalizePatient(raw({ id: 2, allele_1_p: 'p.Val415del', allele_1_c: '', allele_2_p: '', allele_2_c: '', allele_2: '' })),
  ]);

  it('ranks a prefix match above a substring match', () => {
    const results = searchAlleles(index, 'p.Val');
    expect(results[0].notation).toBe('p.Val415del');
  });

  it('finds a notation from a fragment, ignoring case', () => {
    expect(searchAlleles(index, '558').map((e) => e.notation)).toContain('p.Arg558Cys');
    expect(searchAlleles(index, 'arg558cys')).toHaveLength(1);
  });

  it('returns nothing for an empty query', () => {
    expect(searchAlleles(index, '')).toEqual([]);
    expect(searchAlleles(index, '  ')).toEqual([]);
  });
});

describe('groupOnset', () => {
  const bands = [
    { key: 'a', label: 'A', match: (p) => p.severity === 5 },
    { key: 'b', label: 'B', match: (p) => p.severity === 6 },
  ];

  it('keeps an empty band rather than dropping the column', () => {
    const patients = [normalizePatient(raw({ severity: 5, dm: 4 }))];
    const groups = groupOnset(patients, 'dm', bands);
    expect(groups).toHaveLength(2);
    expect(groups[1].stats).toBeNull();
    expect(groups[1].patients).toEqual([]);
  });

  it('separates band membership from having an onset age', () => {
    const patients = [
      normalizePatient(raw({ id: 1, severity: 5, dm: 4 })),
      normalizePatient(raw({ id: 2, severity: 5, dm: null })),
    ];
    const [band] = groupOnset(patients, 'dm', bands);
    expect(band.patients).toHaveLength(2);
    expect(band.withOnset).toHaveLength(1);
    expect(band.stats.n).toBe(1);
  });
});

describe('firstManifestation', () => {
  it('needs at least two recorded ages to say what came first', () => {
    const one = normalizePatient(raw({ dm: 3, oa: null, di: null, hl: null }));
    expect(firstManifestation([one]).patients).toBe(0);
  });

  it('credits every manifestation involved in a tie', () => {
    const tied = normalizePatient(raw({ dm: 5, oa: 5, di: null, hl: null }));
    const { counts, patients } = firstManifestation([tied]);
    expect(patients).toBe(1);
    expect(counts.dm).toBe(1);
    expect(counts.oa).toBe(1);
  });

  it('picks the earliest age', () => {
    const p = normalizePatient(raw({ dm: 9, oa: 2, di: null, hl: null }));
    const { counts } = firstManifestation([p]);
    expect(counts.oa).toBe(1);
    expect(counts.dm).toBe(0);
  });
});

describe('pairedOnset', () => {
  it('keeps only patients with both ages recorded', () => {
    const both = normalizePatient(raw({ id: 1, dm: 3, oa: 5 }));
    const one = normalizePatient(raw({ id: 2, dm: 3, oa: null }));
    expect(pairedOnset([both, one], 'dm', 'oa')).toEqual([both]);
  });
});

describe('facetCounts', () => {
  const make = (id, severity, sex) =>
    normalizePatient(raw({ id, severity, sex }));
  const all = [make(1, 5, 0), make(2, 5, 1), make(3, 6, 1)];
  const base = { ...EMPTY_FILTERS };

  it('counts each option against the other filters', () => {
    const counts = facetCounts(all, base, 'severity', [5, 6]);
    expect(counts['5']).toBe(2);
    expect(counts['6']).toBe(1);
  });

  it('ignores the group its own selection is in', () => {
    // With severity 5 chosen, score 6 must still report what it would give --
    // otherwise every unselected option reads zero and the facet is useless.
    const counts = facetCounts(all, { ...base, severity: [5] }, 'severity', [5, 6]);
    expect(counts['6']).toBe(1);
  });

  it('still applies the other groups', () => {
    const counts = facetCounts(all, { ...base, sex: ['Female'] }, 'severity', [5, 6]);
    expect(counts['5']).toBe(1);
    expect(counts['6']).toBe(1);
  });

  it('reports zero for an option with nothing behind it', () => {
    const counts = facetCounts(all, base, 'severity', [1]);
    expect(counts['1']).toBe(0);
  });

  describe("with a group that narrows ('all')", () => {
    const has = (id, present) =>
      normalizePatient(
        raw({
          id,
          has_dm: present.includes('dm'),
          has_oa: present.includes('oa'),
          has_di: false,
          has_hl: false,
        }),
      );
    const cohort = [has(1, ['dm']), has(2, ['oa']), has(3, ['dm', 'oa'])];

    it('counts the option added to what is already selected', () => {
      // The count has to predict the click. Counting the option on its own
      // advertised every patient with diabetes mellitus and then delivered
      // only those who also had optic atrophy.
      const withOa = { ...EMPTY_FILTERS, present: ['oa'] };
      const counts = facetCounts(cohort, withOa, 'present', ['dm', 'oa'], 'all');
      const actual = applyFilters(cohort, { ...withOa, present: ['oa', 'dm'] }).length;
      expect(counts.dm).toBe(actual);
      expect(counts.dm).toBe(1);
    });

    it('shows an already-selected option its own standing count', () => {
      // Clicking a selected chip removes it, so its number is what the group
      // currently yields rather than a further intersection.
      const withOa = { ...EMPTY_FILTERS, present: ['oa'] };
      const counts = facetCounts(cohort, withOa, 'present', ['dm', 'oa'], 'all');
      expect(counts.oa).toBe(2);
    });

    it('matches the simple count when nothing in the group is selected', () => {
      const counts = facetCounts(cohort, EMPTY_FILTERS, 'present', ['dm', 'oa'], 'all');
      expect(counts.dm).toBe(2);
      expect(counts.oa).toBe(2);
    });
  });
});
