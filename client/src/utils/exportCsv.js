// Download the current cohort as CSV.
//
// Researchers do not stop at the screen; the next step is nearly always a
// statistics package. Exporting what is actually on screen -- the filtered set,
// with the same columns -- saves them reconstructing the filter by hand.

import { MANIFESTATIONS } from '../config/manifestations';

const HEADERS = [
  'id',
  'severity',
  'tier',
  'allele_1',
  'allele_2',
  ...MANIFESTATIONS.map((m) => `${m.key}_onset_years`),
  ...MANIFESTATIONS.map((m) => `has_${m.key}`),
  'sex',
  'age_years',
  'inheritance',
];

/** RFC 4180 quoting: wrap in quotes and double any quote inside. */
function cell(value) {
  if (value == null) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function cohortToCsv(patients) {
  const lines = [HEADERS.join(',')];
  for (const patient of patients) {
    lines.push(
      [
        patient.id,
        patient.severity ?? '',
        patient.tier ?? '',
        patient.alleles[0]?.notation ?? '',
        patient.alleles[1]?.notation ?? '',
        ...MANIFESTATIONS.map((m) => patient.onset[m.key] ?? ''),
        ...MANIFESTATIONS.map((m) => (patient.present[m.key] ? 'Y' : 'N')),
        patient.sex ?? '',
        patient.age ?? '',
        patient.inheritance ?? '',
      ]
        .map(cell)
        .join(','),
    );
  }
  return lines.join('\n');
}

/** A filename that says what is in the file, so repeated exports stay apart. */
export function cohortFilename(patients, total) {
  const scope = patients.length === total ? 'all' : `${patients.length}-of-${total}`;
  return `wolfram-registry-${scope}-patients.csv`;
}

export function downloadCohort(patients, filename = 'wolfram-registry.csv') {
  const blob = new Blob([cohortToCsv(patients)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick; revoking synchronously can cancel the download in
  // some browsers before it has started reading the blob.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
