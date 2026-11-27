// Onset age of one manifestation against another, within the same patient.
//
// This is the one view carried over from the previous app, because the question
// is legitimate: does a patient who develops diabetes mellitus early also lose
// vision early? The change is honesty about who is on the chart. A point needs
// both ages recorded, and for some pairs that is a quarter of the registry, so
// the count is stated rather than left for the reader to wonder about.
//
// Severity is the third variable, carried by color on a sequential ramp.

import { useEffect, useMemo, useRef } from 'react';
import * as d3 from 'd3';
import useElementSize from '../hooks/useElementSize';
import chartTheme, { chartMarks, chartType, severityColor } from '../config/chartTheme';
import { SCORES, SCORE_CRITERIA } from '../config/severity';
import { hideTooltip, moveTooltip, showTooltip } from './plotTooltip';
import { formatYears } from './OnsetDistribution';

const MARGIN = { top: 16, right: 20, bottom: 52, left: 56 };

export default function OnsetScatter({
  patients,
  xKey,
  yKey,
  xLabel,
  yLabel,
  selectedIds,
  onSelectPatient,
  height = 380,
}) {
  const [containerRef, { width }] = useElementSize();
  const svgRef = useRef(null);
  const selected = useMemo(() => new Set(selectedIds || []), [selectedIds]);

  useEffect(() => {
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const theme = chartTheme();
    const chartWidth = Math.max(width || 640, 320);
    const chartHeight = Math.max(height, 300);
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

    // A shared domain on both axes, because the interesting signal is which
    // side of the diagonal a patient falls on. Independent scales would make
    // that comparison meaningless.
    const values = patients.flatMap((p) => [p.onset[xKey], p.onset[yKey]]);
    const upper = values.length ? Math.ceil(d3.max(values) / 5) * 5 : 20;

    const x = d3.scaleLinear().domain([0, upper]).range([0, innerWidth]).nice();
    const y = d3.scaleLinear().domain([0, upper]).range([innerHeight, 0]).nice();

    plot
      .append('g')
      .attr('aria-hidden', 'true')
      .selectAll('line.h')
      .data(y.ticks(6))
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', theme.grid)
      .attr('stroke-width', chartMarks.gridWidth);

    plot
      .append('g')
      .attr('aria-hidden', 'true')
      .selectAll('line.v')
      .data(x.ticks(6))
      .join('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('x1', (d) => x(d))
      .attr('x2', (d) => x(d))
      .attr('stroke', theme.grid)
      .attr('stroke-width', chartMarks.gridWidth);

    // The line of equal onset. Above it the y manifestation came later.
    plot
      .append('line')
      .attr('x1', x(0))
      .attr('y1', y(0))
      .attr('x2', x(upper))
      .attr('y2', y(upper))
      .attr('stroke', theme.axis)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '5 4');

    plot
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(x).ticks(6).tickSize(0).tickPadding(8))
      .call((g) => g.select('.domain').attr('stroke', theme.axis))
      .call((g) =>
        g.selectAll('text').attr('fill', theme.inkSecondary)
          .style('font-size', `${chartType.tick}px`),
      );

    plot
      .append('g')
      .call(d3.axisLeft(y).ticks(6).tickSize(0).tickPadding(8))
      .call((g) => g.select('.domain').remove())
      .call((g) =>
        g.selectAll('text').attr('fill', theme.inkSecondary)
          .style('font-size', `${chartType.tick}px`),
      );

    svg
      .append('text')
      .attr('x', MARGIN.left + innerWidth / 2)
      .attr('y', chartHeight - 8)
      .attr('text-anchor', 'middle')
      .attr('fill', theme.inkSecondary)
      .style('font-size', `${chartType.axisTitle}px`)
      .text(`${xLabel} onset (years)`);

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(MARGIN.top + innerHeight / 2))
      .attr('y', 16)
      .attr('text-anchor', 'middle')
      .attr('fill', theme.inkSecondary)
      .style('font-size', `${chartType.axisTitle}px`)
      .text(`${yLabel} onset (years)`);

    // Selected patients are drawn last so they sit above the crowd.
    const ordered = [...patients].sort(
      (a, b) => Number(selected.has(a.id)) - Number(selected.has(b.id)),
    );

    plot
      .selectAll('circle.point')
      .data(ordered, (d) => d.id)
      .join('circle')
      .attr('class', 'point')
      .attr('cx', (d) => x(d.onset[xKey]))
      .attr('cy', (d) => y(d.onset[yKey]))
      .attr('r', (d) =>
        selected.has(d.id) ? chartMarks.pointRadiusHover : chartMarks.pointRadius,
      )
      .attr('fill', (d) =>
        selected.has(d.id) ? theme.emphasis : severityColor(theme, d.severity),
      )
      .attr('fill-opacity', (d) => (selected.has(d.id) ? 1 : 0.8))
      .attr('stroke', (d) => (selected.has(d.id) ? theme.emphasis : theme.surface))
      .attr('stroke-width', 1);

    plot
      .selectAll('circle.hit')
      .data(ordered, (d) => d.id)
      .join('circle')
      .attr('class', 'hit')
      .attr('cx', (d) => x(d.onset[xKey]))
      .attr('cy', (d) => y(d.onset[yKey]))
      .attr('r', chartMarks.pointHitRadius)
      .attr('fill', 'transparent')
      .style('cursor', onSelectPatient ? 'pointer' : 'default')
      .on('mouseenter', (event, d) =>
        showTooltip(event, {
          title: `Patient ${d.id}`,
          rows: [
            [xLabel, formatYears(d.onset[xKey])],
            [yLabel, formatYears(d.onset[yKey])],
            ['Severity', d.severity == null ? 'not scored' : d.severity],
            ['Variants', d.alleles.map((a) => a.notation).join(' / ') || 'not recorded'],
          ],
        }),
      )
      .on('mousemove', (event) => moveTooltip(event))
      .on('mouseleave', () => hideTooltip())
      .on('click', (event, d) => onSelectPatient && onSelectPatient(d.id));

    return () => hideTooltip();
  }, [patients, xKey, yKey, xLabel, yLabel, width, height, selected, onSelectPatient]);

  const theme = chartTheme();
  const present = useMemo(() => {
    const scores = new Set(patients.map((p) => p.severity));
    return {
      scores: SCORES.filter((score) => scores.has(score)),
      unscored: scores.has(null) || scores.has(undefined),
    };
  }, [patients]);

  return (
    <div className="chart" ref={containerRef}>
      <svg ref={svgRef} />
      {/* Color carries severity here, so it needs a key. Only the scores
          actually on the chart are listed -- a legend entry with nothing
          behind it is a value the reader hunts for and never finds. */}
      {present.scores.length || present.unscored ? (
        <div className="legend">
          <span className="legend__title">Severity score</span>
          {present.scores.map((score) => (
            <span className="legend__item" key={score} title={SCORE_CRITERIA[score]}>
              <span
                className="legend__swatch"
                style={{ background: severityColor(theme, score) }}
                aria-hidden="true"
              />
              {score}
            </span>
          ))}
          {present.unscored ? (
            <span className="legend__item" title="Single-allele genotypes cannot be scored">
              <span
                className="legend__swatch"
                style={{ background: severityColor(theme, null) }}
                aria-hidden="true"
              />
              not scored
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
