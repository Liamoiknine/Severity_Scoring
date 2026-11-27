/**
 * Shared helpers for the two banded charts (box and violin).
 *
 * `drawBandSummary` was duplicated verbatim at the top of both components.
 * Its colors and sizes are now classes in Plots.css rather than inline
 * attributes.
 */

/** Manifestation display name to the key it uses in a patient record. */
export const MANIFESTATION_KEY = {
  'Diabetes Mellitus': 'dm',
  'Optic Atrophy': 'oa',
  'Diabetes Insipidus': 'di',
  'Hearing Loss': 'hl',
};

/**
 * Draw n / median / mean centered beneath one band.
 *
 * Appended to `mainGroup` rather than the clipped plot group — the original
 * version placed the sample count inside the clip region, so it was never
 * visible at all.
 */
export function drawBandSummary(mainGroup, center, height, band) {
  const rows = [
    { text: `n = ${band.count}`, className: 'band-summary__count' },
    { text: `median ${band.median.toFixed(1)}`, className: 'band-summary__median' },
    { text: `mean ${band.mean.toFixed(1)}`, className: 'band-summary__mean' },
  ];

  const group = mainGroup
    .append('g')
    .attr('class', 'band-summary')
    .attr('transform', `translate(${center},${height + 34})`);

  rows.forEach((row, index) => {
    group
      .append('text')
      .attr('class', row.className)
      .attr('y', index * 14)
      .attr('text-anchor', 'middle')
      .text(row.text);
  });
}
