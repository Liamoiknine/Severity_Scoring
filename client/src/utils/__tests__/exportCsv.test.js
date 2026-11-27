import { cohortFilename, cohortToCsv } from '../exportCsv';
import { normalizePatient } from '../../data/registry';

function patient(overrides = {}) {
  return normalizePatient({
    id: 7, sex: 1, age: 30, inheritance: 'Recessive', severity: 4.0,
    dm: 3.5, oa: 5.0, di: null, hl: 0,
    has_dm: true, has_oa: true, has_di: false, has_hl: true,
    allele_1: '', allele_1_c: 'c.1549delC', allele_1_p: 'p.Leu517fs',
    mutation_1: 'frameshift', position_1: 517, tmem_1: 0,
    allele_2: '', allele_2_c: 'c.1597C>T', allele_2_p: 'p.Arg533Cys',
    mutation_2: 'missense', position_2: 533, tmem_2: 1,
    ...overrides,
  });
}

describe('cohortToCsv', () => {
  it('writes a header and one row per patient', () => {
    const lines = cohortToCsv([patient(), patient({ id: 8 })]).split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('id,severity,tier');
    expect(lines[1]).toMatch(/^7,4,moderate,/);
  });

  it('leaves a missing onset age empty rather than writing a zero', () => {
    // An absent diabetes insipidus age and a hearing loss onset of zero must
    // not come out looking the same.
    const row = cohortToCsv([patient()]).split('\n')[1].split(',');
    const header = cohortToCsv([patient()]).split('\n')[0].split(',');
    expect(row[header.indexOf('di_onset_years')]).toBe('');
    expect(row[header.indexOf('hl_onset_years')]).toBe('0');
  });

  it('quotes a field containing a comma and doubles inner quotes', () => {
    const csv = cohortToCsv([
      patient({ allele_1_p: 'p.Ala1Thr, p.Ala2Thr', allele_2_p: 'say "hi"' }),
    ]);
    expect(csv).toContain('"p.Ala1Thr, p.Ala2Thr"');
    expect(csv).toContain('"say ""hi"""');
  });

  it('writes presence flags separately from onset ages', () => {
    const header = cohortToCsv([patient()]).split('\n')[0].split(',');
    const row = cohortToCsv([patient()]).split('\n')[1].split(',');
    expect(row[header.indexOf('has_di')]).toBe('N');
    expect(row[header.indexOf('has_dm')]).toBe('Y');
  });

  it('writes a header even for an empty cohort', () => {
    expect(cohortToCsv([]).split('\n')).toHaveLength(1);
  });
});

describe('cohortFilename', () => {
  it('says how much of the registry the file holds', () => {
    expect(cohortFilename(new Array(30), 213)).toBe('wolfram-registry-30-of-213-patients.csv');
  });

  it('says "all" when nothing is filtered out', () => {
    expect(cohortFilename(new Array(213), 213)).toBe('wolfram-registry-all-patients.csv');
  });
});
