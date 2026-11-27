// Filter state that lives in the URL.
//
// Researchers compare subsets and then want to send one to a colleague. Keeping
// the state in the query string means the address bar is always a description
// of what is on screen, and a pasted link reproduces it exactly.
//
// Each change replaces the history entry rather than pushing one. Pushing would
// put every chip click in the back stack, so leaving the page would mean
// pressing back a dozen times; the cost is that back does not undo a filter.
//
// The encoding is deliberately readable -- ?severity=5,6&present=dm -- so a URL
// can be read, edited or built by hand.

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EMPTY_FILTERS } from '../data/registry';
import { SCORES, UNSCORED } from '../config/severity';
import { MANIFESTATION_KEYS } from '../config/manifestations';

export const SEXES = ['Male', 'Female'];
export const INHERITANCE = ['Recessive', 'Dominant', 'Carrier'];

const SEVERITY_TOKENS = [...SCORES.map(String), UNSCORED];

/**
 * Read a comma-separated parameter, keeping only values we recognize.
 *
 * Order comes from `allowed`, not from the URL, so the same set of filters
 * always produces the same query string no matter how it was built up.
 */
function readList(params, key, allowed) {
  const raw = params.get(key);
  if (!raw) return [];
  const wanted = new Set(raw.split(',').map((v) => v.trim()).filter(Boolean));
  return allowed.filter((value) => wanted.has(String(value)));
}

function decode(params) {
  return {
    severity: readList(params, 'severity', SEVERITY_TOKENS).map((value) =>
      value === UNSCORED ? UNSCORED : Number(value),
    ),
    sex: readList(params, 'sex', SEXES),
    inheritance: readList(params, 'inheritance', INHERITANCE),
    present: readList(params, 'present', MANIFESTATION_KEYS),
    withOnset: readList(params, 'onset', MANIFESTATION_KEYS),
    variant: params.get('variant') || '',
  };
}

/** Write filters back, dropping empty ones so a clean view has a clean URL. */
function encode(params, filters) {
  const next = new URLSearchParams(params);
  const lists = {
    severity: filters.severity,
    sex: filters.sex,
    inheritance: filters.inheritance,
    present: filters.present,
    onset: filters.withOnset,
  };
  for (const [key, values] of Object.entries(lists)) {
    if (values.length) next.set(key, values.join(','));
    else next.delete(key);
  }
  const variant = filters.variant.trim();
  if (variant) next.set('variant', variant);
  else next.delete('variant');
  return next;
}

export function useFilterState() {
  const [params, setParams] = useSearchParams();

  const filters = useMemo(() => ({ ...EMPTY_FILTERS, ...decode(params) }), [params]);

  const setFilters = useCallback(
    (next) => setParams(encode(params, next), { replace: true }),
    [params, setParams],
  );

  /** Add or remove one value from a list-valued filter. */
  const toggle = useCallback(
    (key, value) => {
      const list = filters[key];
      setFilters({
        ...filters,
        [key]: list.includes(value)
          ? list.filter((v) => v !== value)
          : [...list, value],
      });
    },
    [filters, setFilters],
  );

  const clear = useCallback(
    () => setFilters(EMPTY_FILTERS),
    [setFilters],
  );

  return { filters, setFilters, toggle, clear };
}
