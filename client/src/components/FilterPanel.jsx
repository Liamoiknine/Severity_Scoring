// The one filter state behind both the chart and the table.
//
// It sits in a rail beside them rather than stacked above, so a filter can be
// changed with the chart still in view. That is the whole point of a filter
// here: you click, and you watch what happens.
//
// Every option carries the number of patients it would yield. Without that,
// filtering is guesswork: you click severity 3, land on thirteen patients, and
// have no idea whether that is the data being thin or the filter being wrong.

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
          <strong>{shown}</strong>
          <span className="filters__count-of"> of {patients.length} patients</span>
        </p>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={clear}
          disabled={clean}
        >
          Clear
        </button>
      </div>

      <div className="filters__groups">
        <Group
          label="Severity score"
          columns={3}
          labelCh={1.5}
          countCh={3}
          hint="From the two-allele classification."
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
            wide
          />
        </Group>

        <Group
          label="Has symptom"
          columns={2}
          labelCh={3}
          countCh={3}
          hint="Two selected means patients with both."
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
          columns={2}
          labelCh={3}
          countCh={3}
          hint="Recorded far less often than presence."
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

        <Group label="Inheritance" columns={1} labelCh={9} countCh={3}>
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

        <Group label="Sex" columns={2} labelCh={6} countCh={3}>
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

        <div className="filters__group">
          <label className="filters__group-label" htmlFor={searchId}>
            Variant
          </label>
          <input
            id={searchId}
            className="input input--sm"
            type="search"
            placeholder="Arg558Cys, 1243, c.1672"
            value={filters.variant}
            onChange={(event) => setFilters({ ...filters, variant: event.target.value })}
          />
        </div>
      </div>
    </section>
  );
}

/**
 * One labelled set of options.
 *
 * `columns` lays the chips out on a grid rather than letting them wrap, so
 * every chip in a group is the same width. `labelCh` and `countCh` then fix
 * the two columns *inside* each chip, in characters, wide enough for the
 * longest entry in that group.
 *
 * That second part is what makes the group read as a grid rather than as a
 * handful of pills. Centering a block whose width depends on its text means no
 * two rows start at the same place: measured, "HL 83" sat six pixels inside
 * "DM 138", and in the inheritance list "Carrier 9" was staggered eighteen
 * pixels from "Recessive 171". Fixing the column widths makes every content
 * block identical, so centering it lands every label and every count on the
 * same vertical line.
 */
function Group({ label, hint, columns = 2, labelCh, countCh, children }) {
  const style = {};
  if (labelCh) style['--chip-label-w'] = `${labelCh}ch`;
  if (countCh) style['--chip-count-w'] = `${countCh}ch`;
  return (
    <div className="filters__group">
      <h3 className="filters__group-label">{label}</h3>
      <div className="filters__chips" data-columns={columns} style={style}>
        {children}
      </div>
      {hint ? <p className="filters__hint">{hint}</p> : null}
    </div>
  );
}

function Chip({ label, count, active, onClick, title, wide }) {
  // An option with nothing behind it is shown, not hidden -- that the registry
  // has no patients there is information. It is just not clickable.
  const empty = count === 0;
  return (
    <button
      type="button"
      className={`chip${wide ? ' chip--wide' : ''}`}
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
