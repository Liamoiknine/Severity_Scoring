// Age of onset across a set of bands, as a box plot with every patient drawn.
//
// Two of the three registry views are this chart with different bands: onset by
// severity score (or tier), and onset by manifestation. Sharing one component
// means a reader learns the idiom once.
//
// Every patient is drawn as a point, not just the box. With bands as small as
// n = 13 a box alone implies a precision the data does not have, and a violin
// would invent a smooth density from a dozen observations. Points plus a box
// shows the summary and the evidence for it at the same time.

import { useEffect, useMemo, useRef } from 'react';
import * as d3 from 'd3';
import useElementSize from '../hooks/useElementSize';
import chartTheme, { chartMarks, chartType } from '../config/chartTheme';
import { hideTooltip, moveTooltip, showTooltip } from './plotTooltip';

const MARGIN = { top: 16, right: 16, bottom: 56, left: 56 };
const MIN_HEIGHT = 320;
const BOX_MAX_WIDTH = 72;
/** Below this many observations a band shows points and a median, not a box. */
const MIN_BOX_N = 5;

export default function OnsetDistribution({
  bands,
  yLabel,
  xLabel,
  selectedIds,
  onSelectPatient,
  referenceLabel,
  height = 380,
}) {
  const [containerRef, { width }] = useElementSize();
  const svgRef = useRef(null);
  const selected = useMemo(() => new Set(selectedIds || []), [selectedIds]);

  // Only bands with data set the scale; an empty band still gets a slot on the
  // axis so its absence is visible.
  const allValues = useMemo(
    () => bands.flatMap((band) => (band.stats ? band.stats.values : [])),
    [bands],
  );

  useEffect(() => {
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    if (!bands.length) return;

    const theme = chartTheme();
    const labelOf = new Map(bands.map((band) => [band.key, band.label]));
    const chartWidth = Math.max(width || 640, 320);
    const chartHeight = Math.max(height, MIN_HEIGHT);
    const innerWidth = chartWidth - MARGIN.left - MARGIN.right;
    const innerHeight = chartHeight - MARGIN.top - MARGIN.bottom;

    svg
      .attr('viewBox', `0 0 ${chartWidth} ${chartHeight}`)
      .attr('width', '100%')
      .attr('height', chartHeight)
      .attr('role', 'img');

    const plot = svg
      .append('g')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    const x = d3
      .scaleBand()
      .domain(bands.map((b) => b.key))
      .range([0, innerWidth])
      .paddingInner(0.35)
      .paddingOuter(0.2);

    const maxValue = allValues.length ? d3.max(allValues) : 10;
    const y = d3
      .scaleLinear()
      .domain([0, Math.ceil(maxValue / 5) * 5 || 10])
      .nice()
      .range([innerHeight, 0]);

    // --- Gridlines. Solid and pale: a dashed grid competes with the data for
    // attention and reads as a series of its own.
    plot
      .append('g')
      .attr('aria-hidden', 'true')
      .selectAll('line')
      .data(y.ticks(6))
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', theme.grid)
      .attr('stroke-width', chartMarks.gridWidth);

    // --- Axes
    plot
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(
        d3
          .axisBottom(x)
          .tickSize(0)
          .tickPadding(10)
          // The scale's domain is band keys, which are identifiers, not
          // labels. Without this the tier view reads "mild" and the symptom
          // view reads "dm".
          .tickFormat((key) => labelOf.get(key) ?? key),
      )
      .call((g) => g.select('.domain').attr('stroke', theme.axis))
      .call((g) =>
        g
          .selectAll('text')
          .attr('fill', theme.ink)
          .style('font-size', `${chartType.tick}px`),
      );

    plot
      .append('g')
      .call(d3.axisLeft(y).ticks(6).tickSize(0).tickPadding(8))
      .call((g) => g.select('.domain').remove())
      .call((g) =>
        g
          .selectAll('text')
          .attr('fill', theme.inkSecondary)
          .style('font-size', `${chartType.tick}px`),
      );

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(MARGIN.top + innerHeight / 2))
      .attr('y', 16)
      .attr('text-anchor', 'middle')
      .attr('fill', theme.inkSecondary)
      .style('font-size', `${chartType.axisTitle}px`)
      .text(yLabel);

    if (xLabel) {
      svg
        .append('text')
        .attr('x', MARGIN.left + innerWidth / 2)
        .attr('y', chartHeight - 6)
        .attr('text-anchor', 'middle')
        .attr('fill', theme.inkSecondary)
        .style('font-size', `${chartType.axisTitle}px`)
        .text(xLabel);
    }

    const bandWidth = x.bandwidth();
    const boxWidth = Math.min(bandWidth, BOX_MAX_WIDTH);

    bands.forEach((band) => {
      const left = x(band.key);
      const center = left + bandWidth / 2;
      const color = band.color || theme.data;
      const group = plot.append('g').attr('data-band', band.key);

      // n under every band, including zero. A band that silently vanishes
      // hides that this registry has no patients there.
      group
        .append('text')
        .attr('x', center)
        .attr('y', innerHeight + 34)
        .attr('text-anchor', 'middle')
        .attr('fill', band.stats ? theme.inkMuted : theme.axis)
        .style('font-size', `${chartType.annotation}px`)
        .text(band.stats ? `n = ${band.stats.n}` : 'no data');

      if (!band.stats) return;
      const { stats } = band;

      // Quartiles drawn over a handful of observations look like a measured
      // spread when they are really two or three numbers. Below the threshold
      // the band shows its points and median only, and says so on hover.
      if (stats.n >= MIN_BOX_N) {
        group
          .append('line')
          .attr('x1', center)
          .attr('x2', center)
          .attr('y1', y(stats.whiskerLow))
          .attr('y2', y(stats.whiskerHigh))
          .attr('stroke', theme.axis)
          .attr('stroke-width', 1);

        group
          .append('rect')
          .attr('x', center - boxWidth / 2)
          .attr('y', y(stats.q3))
          .attr('width', boxWidth)
          .attr('height', Math.max(y(stats.q1) - y(stats.q3), 1))
          .attr('fill', theme.surface)
          .attr('stroke', theme.axis)
          .attr('stroke-width', 1)
          .attr('rx', 2);
      }

      group
        .append('line')
        .attr('x1', center - boxWidth / 2)
        .attr('x2', center + boxWidth / 2)
        .attr('y1', y(stats.median))
        .attr('y2', y(stats.median))
        .attr('stroke', theme.ink)
        .attr('stroke-width', 2);

      // --- The published median, where there is one to compare against.
      if (band.reference != null) {
        group
          .append('line')
          .attr('x1', center - boxWidth / 2 - 6)
          .attr('x2', center + boxWidth / 2 + 6)
          .attr('y1', y(band.reference))
          .attr('y2', y(band.reference))
          .attr('stroke', theme.emphasis)
          .attr('stroke-width', 1.5)
          .attr('stroke-dasharray', '4 3');
      }

      // --- Every patient, jittered horizontally so overlapping ages separate.
      // The jitter is derived from the patient id so a point does not move
      // between renders, which would make it impossible to follow.
      const jitterWidth = Math.min(bandWidth * 0.7, boxWidth + 16);
      const offset = (patient) => jitter(patient.id, band.key, jitterWidth);
      group
        .selectAll('circle.point')
        .data(band.withOnset, (d) => d.id)
        .join('circle')
        .attr('class', 'point')
        .attr('cx', (d) => center + offset(d))
        .attr('cy', (d) => y(d.onset[band.valueKey]))
        .attr('r', (d) =>
          selected.has(d.id) ? chartMarks.pointRadiusHover : chartMarks.pointRadius,
        )
        .attr('fill', (d) => (selected.has(d.id) ? theme.emphasis : color))
        .attr('fill-opacity', (d) => (selected.has(d.id) ? 1 : chartMarks.fillOpacity))
        .attr('stroke', (d) => (selected.has(d.id) ? theme.emphasis : theme.surface))
        .attr('stroke-width', 1)
        .style('cursor', onSelectPatient ? 'pointer' : 'default');

      // A 4px dot is not a touch target. An invisible, larger circle takes the
      // pointer events so hovering and clicking work at a sane size.
      const hits = group
        .selectAll('circle.hit')
        .data(band.withOnset, (d) => d.id)
        .join('circle')
        .attr('class', 'hit')
        .attr('cx', (d) => center + offset(d))
        .attr('cy', (d) => y(d.onset[band.valueKey]))
        .attr('r', chartMarks.pointHitRadius)
        .attr('fill', 'transparent')
        .style('cursor', onSelectPatient ? 'pointer' : 'default')
        .on('mouseenter', (event, d) => showTooltip(event, patientTooltip(d, band)))
        .on('mousemove', (event) => moveTooltip(event))
        .on('mouseleave', () => hideTooltip())
        .on('click', (event, d) => onSelectPatient && onSelectPatient(d.id));

      // The title belongs on the element that receives the pointer. On the
      // visible dot it was covered by the transparent hit circle and so could
      // never appear.
      hits.append('title').text((d) => `Patient ${d.id}`);

      // The n label under the band carries the group summary, so the numbers
      // behind the box are reachable without reading them off the axis.
      group
        .append('rect')
        .attr('x', center - bandWidth / 2)
        .attr('y', innerHeight + 22)
        .attr('width', bandWidth)
        .attr('height', 20)
        .attr('fill', 'transparent')
        .style('cursor', 'help')
        .on('mouseenter', (event) => showTooltip(event, bandTooltip(band, stats)))
        .on('mousemove', (event) => moveTooltip(event))
        .on('mouseleave', () => hideTooltip());
    });

    return () => hideTooltip();
  }, [bands, width, height, yLabel, xLabel, selected, onSelectPatient, allValues]);

  return (
    <div className="chart" ref={containerRef}>
      <svg ref={svgRef} />
      {referenceLabel ? (
        <p className="chart__legend-note">
          <span className="chart__reference-swatch" aria-hidden="true" />
          {referenceLabel}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A stable pseudo-random offset in [-width/2, width/2].
 *
 * Keyed by patient so a point does not jump between renders, and by band so the
 * same patients do not land in an identical pattern in every column -- that
 * repetition reads as structure in the data when it is only the jitter.
 */
function jitter(id, bandKey, width) {
  let seed = id * 12.9898;
  for (let i = 0; i < bandKey.length; i += 1) {
    seed += bandKey.charCodeAt(i) * 7.233;
  }
  const hashed = Math.sin(seed) * 43758.5453;
  return (hashed - Math.floor(hashed) - 0.5) * width;
}

function bandTooltip(band, stats) {
  const rows = [
    ['Patients drawn', stats.n],
    ['Median', formatYears(stats.median)],
  ];
  if (stats.n >= MIN_BOX_N) {
    rows.push(['Middle half', `${round(stats.q1)}–${round(stats.q3)} years`]);
  } else {
    rows.push(['Spread', 'too few patients to summarize']);
  }
  rows.push(['Range', `${round(stats.min)}–${round(stats.max)} years`]);
  if (band.reference != null) {
    rows.push(['Published median', formatYears(band.reference)]);
  }
  return { title: band.label, rows };
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function patientTooltip(patient, band) {
  const variants = patient.alleles.map((a) => a.notation).join(' / ');
  return {
    title: `Patient ${patient.id}`,
    rows: [
      [band.valueLabel, formatYears(patient.onset[band.valueKey])],
      ['Severity', patient.severity == null ? 'not scored' : patient.severity],
      ['Sex', patient.sex ?? 'not recorded'],
      ['Variants', variants || 'not recorded'],
    ],
  };
}

export function formatYears(value) {
  if (value == null) return '—';
  const rounded = Math.round(value * 10) / 10;
  return `${rounded} ${rounded === 1 ? 'year' : 'years'}`;
}
