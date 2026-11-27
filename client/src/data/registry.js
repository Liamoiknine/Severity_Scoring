// Pure functions over the patient registry.
//
// The whole registry is about 10 kB gzipped, so the app fetches it once and
// does all filtering, grouping and summarizing here, in the browser. Nothing in
// this file touches React or the network, which keeps it straightforward to
// test and means a filter change costs no round trip to a server that sleeps.

import { MANIFESTATION_KEYS } from '../config/manifestations';
import { TIER_OF_SCORE, UNSCORED } from '../config/severity';

// --- Normalising what the API returns --------------------------------------

/** Empty strings and nulls both mean "not recorded". Collapse them to null. */
function text(value) {
  const trimmed = (value ?? '').toString().trim();
  return trimmed === '' ? null : trimmed;
}

function number(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * The notation to show for an allele, preferring the protein form.
 *
 * `allele_N` is the raw registry string and often carries both forms at once
 * ("c.2663 C>A; p.S888X"). The split `_p` / `_c` columns are cleaner, so use
 * those when they exist and fall back to the raw string when they do not.
 */
function alleleNotation(patient, n) {
  return (
    text(patient[`allele_${n}_p`]) ||
    text(patient[`allele_${n}_c`]) ||
    text(patient[`allele_${n}`])
  );
}

export function normalizePatient(raw) {
  const severity = number(raw.severity);
  const onset = {};
  for (const key of MANIFESTATION_KEYS) onset[key] = number(raw[key]);

  const present = {};
  for (const key of MANIFESTATION_KEYS) present[key] = raw[`has_${key}`] === true;

  const alleles = [1, 2]
    .map((n) => ({
      notation: alleleNotation(raw, n),
      protein: text(raw[`allele_${n}_p`]),
      coding: text(raw[`allele_${n}_c`]),
      raw: text(raw[`allele_${n}`]),
      consequence: text(raw[`mutation_${n}`]),
      position: number(raw[`position_${n}`]),
      transmembrane: raw[`tmem_${n}`] === 1 || raw[`tmem_${n}`] === true,
    }))
    .filter((a) => a.notation !== null);

  return {
    id: raw.id,
    // 0 is male and 1 is female throughout the registry and the API.
    sex: raw.sex === 0 ? 'Male' : raw.sex === 1 ? 'Female' : null,
    age: number(raw.age),
    inheritance: text(raw.inheritance),
    severity,
    tier: severity == null ? null : TIER_OF_SCORE[severity] ?? null,
    onset,
    present,
    alleles,
    // How many onset ages this patient actually has. Drives the sequence view
    // and lets the table show data coverage without recomputing it per render.
    onsetCount: MANIFESTATION_KEYS.filter((k) => onset[k] != null).length,
  };
}

export function normalizeRegistry(rawList) {
  return rawList.map(normalizePatient).sort((a, b) => a.id - b.id);
}

// --- Allele index ----------------------------------------------------------

/**
 * Every distinct allele notation in the registry with the number of patients
 * carrying it. This is what the calculator's autocomplete offers: notations
 * known to exist in real genotypes, rather than a blank box.
 *
 * A patient homozygous for a variant counts once, not twice -- the count is
 * "patients carrying this", which is what a researcher reads it as.
 */
export function buildAlleleIndex(patients) {
  const index = new Map();
  for (const patient of patients) {
    const seen = new Set();
    for (const allele of patient.alleles) {
      for (const form of [allele.protein, allele.coding]) {
        if (!form || seen.has(form)) continue;
        seen.add(form);
        const entry = index.get(form) || {
          notation: form,
          kind: form.startsWith('p.') ? 'protein' : 'coding',
          patients: 0,
          consequence: allele.consequence,
          position: allele.position,
          transmembrane: allele.transmembrane,
        };
        entry.patients += 1;
        index.set(form, entry);
      }
    }
  }
  return [...index.values()].sort(
    (a, b) => b.patients - a.patients || a.notation.localeCompare(b.notation),
  );
}

/** Case-insensitive, punctuation-tolerant search over allele notations. */
export function searchAlleles(index, query, limit = 8) {
  const needle = normalizeQuery(query);
  if (!needle) return [];
  const starts = [];
  const contains = [];
  for (const entry of index) {
    const hay = normalizeQuery(entry.notation);
    if (hay.startsWith(needle)) starts.push(entry);
    else if (hay.includes(needle)) contains.push(entry);
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

function normalizeQuery(value) {
  return (value ?? '').toString().toLowerCase().replace(/[\s_>*]/g, '');
}

// --- Filtering -------------------------------------------------------------

export const EMPTY_FILTERS = {
  severity: [],       // score numbers, plus UNSCORED for single-allele genotypes
  sex: [],            // 'Male' | 'Female'
  inheritance: [],    // 'Recessive' | 'Dominant' | 'Carrier'
  present: [],        // manifestation keys the patient must have
  withOnset: [],      // manifestation keys the patient must have an onset age for
  variant: '',        // free-text match against allele notation
};

export function isEmptyFilters(filters) {
  return (
    filters.severity.length === 0 &&
    filters.sex.length === 0 &&
    filters.inheritance.length === 0 &&
    filters.present.length === 0 &&
    filters.withOnset.length === 0 &&
    filters.variant.trim() === ''
  );
}

export function matchesVariant(patient, query) {
  const needle = normalizeQuery(query);
  if (!needle) return true;
  return patient.alleles.some((allele) =>
    [allele.protein, allele.coding, allele.raw]
      .filter(Boolean)
      .some((form) => normalizeQuery(form).includes(needle)),
  );
}

export function applyFilters(patients, filters) {
  return patients.filter((patient) => {
    if (filters.severity.length) {
      const token = patient.severity == null ? UNSCORED : patient.severity;
      if (!filters.severity.includes(token)) return false;
    }
    if (filters.sex.length && !filters.sex.includes(patient.sex)) return false;
    if (
      filters.inheritance.length &&
      !filters.inheritance.includes(patient.inheritance)
    ) {
      return false;
    }
    if (filters.present.some((key) => !patient.present[key])) return false;
    if (filters.withOnset.some((key) => patient.onset[key] == null)) return false;
    if (!matchesVariant(patient, filters.variant)) return false;
    return true;
  });
}

// --- Summary statistics ----------------------------------------------------

/**
 * Linear-interpolation quantile, matching numpy's default so the numbers here
 * agree with the ones the analysis was done with.
 */
export function quantile(sorted, q) {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/** n, median, quartiles and whiskers for a list of onset ages. */
export function summarize(values) {
  const sorted = values.filter((v) => v != null).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  // Tukey whiskers: the furthest observation inside 1.5 IQR of each hinge.
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const inside = sorted.filter((v) => v >= lowFence && v <= highFence);
  return {
    n: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    median: quantile(sorted, 0.5),
    q1,
    q3,
    whiskerLow: inside.length ? inside[0] : sorted[0],
    whiskerHigh: inside.length ? inside[inside.length - 1] : sorted[sorted.length - 1],
    outliers: sorted.filter((v) => v < lowFence || v > highFence),
    values: sorted,
  };
}

/**
 * Onset ages for one manifestation, grouped into the given bands.
 *
 * `bands` is [{ key, label, match(patient) }]. Every band comes back even when
 * empty, because an empty band is information -- it says this registry has no
 * patients there, which a silently missing column would hide.
 */
export function groupOnset(patients, manifestationKey, bands) {
  return bands.map((band) => {
    const members = patients.filter((p) => band.match(p));
    const withOnset = members.filter((p) => p.onset[manifestationKey] != null);
    return {
      ...band,
      patients: members,
      withOnset,
      stats: summarize(withOnset.map((p) => p.onset[manifestationKey])),
    };
  });
}

// --- Onset sequence --------------------------------------------------------

/**
 * Which manifestation appeared first, among patients with at least `minimum`
 * recorded onset ages.
 *
 * Ties count once for each manifestation involved, so the totals can exceed the
 * patient count; `patients` records how many patients contributed.
 */
export function firstManifestation(patients, minimum = 2) {
  const counts = Object.fromEntries(MANIFESTATION_KEYS.map((k) => [k, 0]));
  let contributing = 0;
  for (const patient of patients) {
    const ages = MANIFESTATION_KEYS.map((key) => [key, patient.onset[key]]).filter(
      ([, age]) => age != null,
    );
    if (ages.length < minimum) continue;
    contributing += 1;
    const earliest = Math.min(...ages.map(([, age]) => age));
    for (const [key, age] of ages) if (age === earliest) counts[key] += 1;
  }
  return { counts, patients: contributing };
}

/** Patients that have an onset age for both manifestations, for the scatter. */
export function pairedOnset(patients, xKey, yKey) {
  return patients.filter((p) => p.onset[xKey] != null && p.onset[yKey] != null);
}

// --- Facet counts ----------------------------------------------------------

/**
 * How many patients each option of one filter would yield if it were clicked.
 *
 * The count has to predict the result of clicking, and what that is depends on
 * how the group combines:
 *
 *   'any'  severity, sex, inheritance. A patient has one of each, so selecting
 *          more widens the set. The count for an option is what that option
 *          alone would give, with the group's other selections set aside --
 *          otherwise every unselected option reads zero and the facet is
 *          useless for seeing where the data is.
 *
 *   'all'  manifestations. A patient can have several, and selecting more
 *          narrows to those having all of them. The count must therefore be
 *          the option *added to* what is already selected, not the option on
 *          its own. Counting it alone was wrong in a way that mattered: with
 *          optic atrophy selected, the diabetes mellitus chip would advertise
 *          every patient with diabetes mellitus and then deliver only those
 *          with both.
 *
 * Filters outside this group always apply.
 */
export function facetCounts(patients, filters, key, options, combine = 'any') {
  const others = { ...filters, [key]: [] };
  const base = applyFilters(patients, others);
  const selected = filters[key];
  return Object.fromEntries(
    options.map((option) => {
      const chosen =
        combine === 'all' && !selected.includes(option)
          ? [...selected, option]
          : [option];
      return [String(option), applyFilters(base, { ...others, [key]: chosen }).length];
    }),
  );
}
