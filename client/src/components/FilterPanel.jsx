// The one filter state behind both the chart and the table.
//
// Every option carries the number of patients it would yield, counted with its
// own group's selections removed. Without that, filtering is guesswork: you
// click severity 3, land on thirteen patients, and have no idea whether that is
// the data being thin or the filter being wrong.

import { useId } from 'react';
import { MANIFESTATIONS } from '../config/manifestations';
import { SCORES, SCORE_CRITERIA, UNSCORED, UNSCORED_REASON } from '../config/severity';
import { facetCounts, isEmptyFilters } from '../data/registry';
import { INHERITANCE, SEXES } from '../hooks/useFilterState';

export default function FilterPanel({ patients, filters, toggle, setFilters, clear, shown }) {
  const searchId = useId();

  const severityCounts = facetCounts(patients, filters, 'severity', [
    ...SCORES,
    UNSCORED,
  ]);
  const sexCounts = facetCounts(patients, filters, 'sex', SEXES);
  const inheritanceCounts = facetCounts(patients, filters, 'inheritance', INHERITANCE);
  // Manifestation filters narrow rather than widen -- two selected means
  // patients having both -- so their counts have to be computed that way too.
  const presentCounts = facetCounts(
    patients,
    filters,
    'present',
    MANIFESTATIONS.map((m) => m.key),
    'all',
  );
  const onsetCounts = facetCounts(
    patients,
    filters,
    'withOnset',
    MANIFESTATIONS.map((m) => m.key),
    'all',
  );

  const clean = isEmptyFilters(filters);

  return (
    <section className="filters" aria-label="Filter the registry">
      <div className="filters__head">
        <p className="filters__count">
          <strong>{shown}</strong> of {patients.length} patients
        </p>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={clear}
          disabled={clean}
        >
          Clear filters
        </button>
      </div>

      <div className="filters__grid">
        <Group
          label="Severity score"
          hint="Scores come from the two-allele classification."
        >
          {SCORES.map((score) => (
            <Chip
              key={score}
              label={score}
              title={SCORE_CRITERIA[score]}
              count={severityCounts[score]}
              active={filters.severity.includes(score)}
              onClick={() => toggle('severity', score)}
            />
          ))}
          <Chip
            label="Not scored"
            title={UNSCORED_REASON}
            count={severityCounts[UNSCORED]}
            active={filters.severity.includes(UNSCORED)}
            onClick={() => toggle('severity', UNSCORED)}
          />
        </Group>

        <Group
          label="Has manifestation"
          hint="Choosing two narrows to patients who have both."
        >
          {MANIFESTATIONS.map((m) => (
            <Chip
              key={m.key}
              label={m.short}
              title={`${m.label} recorded as present`}
              count={presentCounts[m.key]}
              active={filters.present.includes(m.key)}
              onClick={() => toggle('present', m.key)}
            />
          ))}
        </Group>

        <Group
          label="Has onset age"
          hint="Presence is recorded far more often than the age it began. Choosing two narrows to patients with both ages."
        >
          {MANIFESTATIONS.map((m) => (
            <Chip
              key={m.key}
              label={m.short}
              title={`${m.label} with a recorded age of onset`}
              count={onsetCounts[m.key]}
              active={filters.withOnset.includes(m.key)}
              onClick={() => toggle('withOnset', m.key)}
            />
          ))}
        </Group>

        <Group label="Inheritance">
          {INHERITANCE.map((value) => (
            <Chip
              key={value}
              label={value}
              count={inheritanceCounts[value]}
              active={filters.inheritance.includes(value)}
              onClick={() => toggle('inheritance', value)}
            />
          ))}
        </Group>

        <Group label="Sex">
          {SEXES.map((value) => (
            <Chip
              key={value}
              label={value}
              count={sexCounts[value]}
              active={filters.sex.includes(value)}
              onClick={() => toggle('sex', value)}
            />
          ))}
        </Group>

        <Group label="Variant">
          <div className="field filters__search">
            <label className="field__label sr-only" htmlFor={searchId}>
              Search variants
            </label>
            <input
              id={searchId}
              className="input"
              type="search"
              placeholder="e.g. Arg558Cys, 1243, c.1672"
              value={filters.variant}
              onChange={(event) =>
                setFilters({ ...filters, variant: event.target.value })
              }
            />
          </div>
        </Group>
      </div>
    </section>
  );
}

function Group({ label, hint, children }) {
  return (
    <div className="filters__group">
      <h3 className="filters__group-label">{label}</h3>
      <div className="filters__chips">{children}</div>
      {hint ? <p className="filters__hint">{hint}</p> : null}
    </div>
  );
}

function Chip({ label, count, active, onClick, title }) {
  // An option with nothing behind it is shown, not hidden -- that the registry
  // has no patients there is information. It is just not clickable.
  const empty = count === 0;
  return (
    <button
      type="button"
      className="chip"
      aria-pressed={active}
      disabled={empty && !active}
      onClick={onClick}
      title={title}
    >
      <span className="chip__label">{label}</span>
      <span className="chip__count">{count}</span>
    </button>
  );
}
