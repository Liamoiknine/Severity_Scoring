// The filtered cohort, as a table.
//
// This replaces the old "Add Patient" flow. That was a modal listing allele
// combinations, a twelve-patient cap, a rename-and-recolor list and a server
// session cookie to hold it -- a lot of machinery for something a selectable
// table does directly. Click a row and the patient lights up in the chart.
//
// It also doubles as the honest view of the data: a dash in an onset column is
// visible here in a way that a missing point on a chart never is.

import { useMemo, useState } from 'react';
import { MANIFESTATIONS } from '../config/manifestations';

const COLUMNS = [
  { key: 'id', label: 'ID', align: 'right', sort: (p) => p.id },
  { key: 'severity', label: 'Severity', align: 'right', sort: (p) => p.severity },
  { key: 'variants', label: 'Variants', sort: (p) => p.alleles[0]?.notation ?? '' },
  ...MANIFESTATIONS.map((m) => ({
    key: m.key,
    label: m.short,
    align: 'right',
    numeric: true,
    title: `${m.label}: age of onset`,
    sort: (p) => p.onset[m.key],
  })),
  { key: 'sex', label: 'Sex', sort: (p) => p.sex ?? '' },
  { key: 'age', label: 'Age now', align: 'right', sort: (p) => p.age },
  { key: 'inheritance', label: 'Inheritance', sort: (p) => p.inheritance ?? '' },
];

export default function CohortTable({ patients, selectedIds, onToggleSelect, onClearSelection }) {
  const [sort, setSort] = useState({ key: 'id', direction: 'asc' });
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

  const column = COLUMNS.find((c) => c.key === sort.key) ?? COLUMNS[0];

  const rows = useMemo(() => {
    const sign = sort.direction === 'asc' ? 1 : -1;
    return [...patients].sort((a, b) => {
      const left = column.sort(a);
      const right = column.sort(b);
      // Missing values sort last whichever way the column is pointing, so
      // reversing the sort never fills the top of the table with blanks.
      if (left == null && right == null) return a.id - b.id;
      if (left == null) return 1;
      if (right == null) return -1;
      if (left < right) return -1 * sign;
      if (left > right) return 1 * sign;
      return a.id - b.id;
    });
  }, [patients, column, sort.direction]);

  function headerClick(key) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    );
  }

  if (!patients.length) {
    return (
      <div className="empty">
        <p className="empty__title">No patients match these filters.</p>
        <p className="empty__body">
          Loosen one of the filters, or clear them to see the whole registry.
        </p>
      </div>
    );
  }

  return (
    <div className="cohort">
      <div className="cohort__head">
        <h2 className="section-title">Patients</h2>
        {selected.size > 0 ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClearSelection}>
            Clear {selected.size} highlighted
          </button>
        ) : (
          <p className="cohort__hint">Select a row to highlight that patient in the chart.</p>
        )}
      </div>

      <div className="cohort__scroll">
        <table className="data-table">
          <caption className="sr-only">
            Patients matching the current filters. Columns DM, OA, HL and DI give
            the age of onset in years where it is recorded.
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  title={col.title}
                  className={col.align === 'right' ? 'is-right' : undefined}
                  aria-sort={
                    sort.key === col.key
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button type="button" className="data-table__sort" onClick={() => headerClick(col.key)}>
                    {col.label}
                    <span className="data-table__arrow" aria-hidden="true">
                      {sort.key === col.key ? (sort.direction === 'asc' ? '▲' : '▼') : ''}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((patient) => (
              <tr
                key={patient.id}
                className={selected.has(patient.id) ? 'is-selected' : undefined}
                onClick={() => onToggleSelect(patient.id)}
              >
                <td className="is-right">
                  <button
                    type="button"
                    className="data-table__row-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleSelect(patient.id);
                    }}
                    aria-pressed={selected.has(patient.id)}
                    aria-label={`Highlight patient ${patient.id} in the chart`}
                  >
                    {patient.id}
                  </button>
                </td>
                <td className="is-right">
                  {patient.severity == null ? (
                    <span className="tag tag--muted" title="Single-allele genotypes cannot be scored">
                      —
                    </span>
                  ) : (
                    <span className={`tag tag--sev-${patient.severity}`}>{patient.severity}</span>
                  )}
                </td>
                <td className="cohort__variants">
                  {patient.alleles.length ? (
                    patient.alleles.map((allele, index) => (
                      <span key={`${allele.notation}-${index}`} className="mono">
                        {allele.notation}
                        {index < patient.alleles.length - 1 ? ' / ' : ''}
                      </span>
                    ))
                  ) : (
                    <span className="muted">not recorded</span>
                  )}
                </td>
                {MANIFESTATIONS.map((m) => (
                  <td key={m.key} className="is-right">
                    {patient.onset[m.key] != null ? (
                      round(patient.onset[m.key])
                    ) : patient.present[m.key] ? (
                      <span className="muted" title={`${m.label} present, age of onset not recorded`}>
                        present
                      </span>
                    ) : (
                      <span className="muted" title={`No ${m.label} recorded`}>
                        —
                      </span>
                    )}
                  </td>
                ))}
                <td>{patient.sex ?? <span className="muted">—</span>}</td>
                <td className="is-right">{patient.age ?? <span className="muted">—</span>}</td>
                <td>{patient.inheritance ?? <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function round(value) {
  return Math.round(value * 10) / 10;
}
