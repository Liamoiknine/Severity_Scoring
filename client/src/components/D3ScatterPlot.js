import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import '../styles/Plots.css';
import PlotFrame from './PlotFrame';
import PlotLegend from './PlotLegend';
import { chartMarks } from '../config/chartTheme';
import { hideTooltip, moveTooltip, showTooltip } from './plotTooltip';

// Guidance from react-graph-gallery.com/scatter-plot
//
// Appearance lives in Plots.css. This file positions marks and handles
// interaction; it sets a color only for tracked patients, whose color the
// user picks.

const MARGIN = { top: 8, right: 16, bottom: 48, left: 56 };

/** Same point, comparing by identity rather than object reference. */
const isSamePoint = (a, b) =>
  !!a &&
  !!b &&
  !!a.patientData &&
  !!b.patientData &&
  a.patientData.id === b.patientData.id &&
  a.ageOfOnset1 === b.ageOfOnset1 &&
  a.ageOfOnset2 === b.ageOfOnset2;

const MANIFESTATION_KEY = {
  'Diabetes Mellitus': 'dm',
  'Optic Atrophy': 'oa',
  'Diabetes Insipidus': 'di',
  'Hearing Loss': 'hl',
};

export default function D3ScatterPlot({
  data,
  xKey,
  yKey,
  title,
  filteredData = [],
  onPointClick,
  onSeeAllClick,
  onResetRef,
}) {
  const svgRef = useRef();
  const popupRef = useRef();
  const zoomRef = useRef(null);
  const transformRef = useRef(d3.zoomIdentity);
  const [selectedPoint, setSelectedPoint] = useState(null);

  const xLabel = data.length ? data[0].manifestation1 : '';
  const yLabel = data.length ? data[0].manifestation2 : '';

  const handleReset = () => {
    if (!svgRef.current || !zoomRef.current) return;
    transformRef.current = d3.zoomIdentity;
    d3.select(svgRef.current)
      .transition()
      .duration(400)
      .call(zoomRef.current.transform, d3.zoomIdentity);
    setSelectedPoint(null);
    if (onPointClick) onPointClick(null);
  };

  // Let the page toolbar drive "Reset view" — the control belongs with the
  // other view controls, not floating inside the chart card.
  useEffect(() => {
    if (onResetRef) onResetRef.current = handleReset;
  });

  return (
    <PlotFrame
      title={title}
      legend={
        <PlotLegend
          items={[
            { label: 'Patient', color: 'var(--data-1)', shape: 'dot' },
            { label: 'Trend', color: 'var(--data-1-dark)', shape: 'line' },
            filteredData.length
              ? { label: 'Tracked', color: 'var(--emphasis)', shape: 'ring' }
              : null,
          ]}
        />
      }
    >
      {({ width: containerWidth, height: containerHeight }) => (
        <ScatterCanvas
          svgRef={svgRef}
          popupRef={popupRef}
          zoomRef={zoomRef}
          transformRef={transformRef}
          containerWidth={containerWidth}
          containerHeight={containerHeight}
          data={data}
          xKey={xKey}
          yKey={yKey}
          xLabel={xLabel}
          yLabel={yLabel}
          filteredData={filteredData}
          selectedPoint={selectedPoint}
          setSelectedPoint={setSelectedPoint}
          onPointClick={onPointClick}
          onSeeAllClick={onSeeAllClick}
        />
      )}
    </PlotFrame>
  );
}

function ScatterCanvas({
  svgRef,
  popupRef,
  zoomRef,
  transformRef,
  containerWidth,
  containerHeight,
  data,
  xKey,
  yKey,
  xLabel,
  yLabel,
  filteredData,
  selectedPoint,
  setSelectedPoint,
  onPointClick,
  onSeeAllClick,
}) {
  useEffect(() => {
    if (!data || data.length === 0) return undefined;

    const measuredWidth = containerWidth || 600;
    const measuredHeight = containerHeight || 420;
    const width = measuredWidth - MARGIN.left - MARGIN.right;
    const height = measuredHeight - MARGIN.top - MARGIN.bottom;
    if (width <= 0 || height <= 0) return undefined;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', measuredWidth).attr('height', measuredHeight);

    const clipId = `plot-clip-scatter-${Math.abs(width | 0)}`;
    const mainGroup = svg
      .append('g')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    const xExtent = d3.extent(data, d => d[xKey]);
    const yExtent = d3.extent(data, d => d[yKey]);
    const xPad = (xExtent[1] - xExtent[0]) * 0.08 || 1;
    const yPad = (yExtent[1] - yExtent[0]) * 0.08 || 1;

    const xScale = d3
      .scaleLinear()
      .domain([Math.max(0, xExtent[0] - xPad), xExtent[1] + xPad])
      .range([0, width])
      .nice();
    const yScale = d3
      .scaleLinear()
      .domain([Math.max(0, yExtent[0] - yPad), yExtent[1] + yPad])
      .range([height, 0])
      .nice();

    svg
      .append('defs')
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('width', width)
      .attr('height', height);

    // Grid first so marks sit above it.
    const yGrid = mainGroup.append('g').attr('class', 'grid');
    const xGrid = mainGroup
      .append('g')
      .attr('class', 'grid')
      .attr('transform', `translate(0,${height})`);

    const plotGroup = mainGroup
      .append('g')
      .attr('class', 'plot-group')
      .attr('clip-path', `url(#${clipId})`);

    const xAxis = mainGroup
      .append('g')
      .attr('class', 'x-axis')
      .attr('transform', `translate(0,${height})`);
    const yAxis = mainGroup.append('g').attr('class', 'y-axis');

    mainGroup
      .append('text')
      .attr('class', 'axis-title')
      .attr('x', width / 2)
      .attr('y', height + MARGIN.bottom - 8)
      .attr('text-anchor', 'middle')
      .text(xLabel ? `Age of onset: ${xLabel} (years)` : 'Age of onset (years)');

    mainGroup
      .append('text')
      .attr('class', 'axis-title')
      .attr('transform', 'rotate(-90)')
      .attr('x', -height / 2)
      .attr('y', -MARGIN.left + 14)
      .attr('text-anchor', 'middle')
      .text(yLabel ? `Age of onset: ${yLabel} (years)` : 'Age of onset (years)');

    function draw() {
      const transform = transformRef.current;
      const xs = transform.rescaleX(xScale);
      const ys = transform.rescaleY(yScale);

      xAxis.call(d3.axisBottom(xs).ticks(6).tickSizeOuter(0));
      yAxis.call(d3.axisLeft(ys).ticks(6).tickSizeOuter(0));
      yGrid.call(d3.axisLeft(ys).ticks(6).tickSize(-width).tickFormat(''));
      xGrid.call(d3.axisBottom(xs).ticks(6).tickSize(-height).tickFormat(''));

      plotGroup.selectAll('.point, .point-hit, .regression-line').remove();

      // Trend line under the points.
      if (data.length > 1) {
        const xMean = d3.mean(data, d => d[xKey]);
        const yMean = d3.mean(data, d => d[yKey]);
        const denominator = d3.sum(data, d => (d[xKey] - xMean) ** 2);
        if (denominator) {
          const slope =
            d3.sum(data, d => (d[xKey] - xMean) * (d[yKey] - yMean)) / denominator;
          const intercept = yMean - slope * xMean;
          const [x0, x1] = d3.extent(data, d => d[xKey]);
          plotGroup
            .append('line')
            .attr('class', 'regression-line')
            .attr('x1', xs(x0))
            .attr('y1', ys(slope * x0 + intercept))
            .attr('x2', xs(x1))
            .attr('y2', ys(slope * x1 + intercept));
        }
      }

      plotGroup
        .selectAll('.point')
        .data(data)
        .join('circle')
        .attr('class', d =>
          isSamePoint(selectedPoint, d) ? 'point point--selected' : 'point'
        )
        .attr('cx', d => xs(d[xKey]))
        .attr('cy', d => ys(d[yKey]))
        .attr('r', chartMarks.pointRadius);

      // Invisible, larger circles carry the pointer interaction so a point is a
      // ~24px target rather than an 8px one.
      plotGroup
        .selectAll('.point-hit')
        .data(data)
        .join('circle')
        .attr('class', 'point-hit')
        .attr('cx', d => xs(d[xKey]))
        .attr('cy', d => ys(d[yKey]))
        .attr('r', chartMarks.pointHitRadius)
        .on('mouseenter', function (event, d) {
          plotGroup
            .selectAll('.point')
            .filter(p => p === d)
            .classed('point--hover', true);
          showTooltip(event, {
            title: d.patientData?.id ? `Patient ${d.patientData.id}` : 'Patient',
            rows: [
              [xLabel, `${d.ageOfOnset1} yr`],
              [yLabel, `${d.ageOfOnset2} yr`],
              ['Severity', d.patientData?.severity ?? '—'],
            ],
          });
        })
        .on('mousemove', moveTooltip)
        .on('mouseleave', function (event, d) {
          plotGroup
            .selectAll('.point')
            .filter(p => p === d)
            .classed('point--hover', false);
          hideTooltip();
        })
        .on('click', (event, d) => {
          event.stopPropagation();
          const next = isSamePoint(selectedPoint, d) ? null : d;
          setSelectedPoint(next);
          if (onPointClick) onPointClick(next ? d.patientData : null);
        });

      // Tracked patients, ringed and labeled.
      plotGroup.selectAll('.tracked-variant-point, .tracked-variant-label').remove();
      filteredData.forEach((item, index) => {
        const xValue = item[MANIFESTATION_KEY[xLabel]];
        const yValue = item[MANIFESTATION_KEY[yLabel]];
        if (xValue == null || yValue == null) return;

        const color = item.color || 'var(--emphasis)';
        plotGroup
          .append('circle')
          .attr('class', 'tracked-variant-point')
          .attr('cx', xs(xValue))
          .attr('cy', ys(yValue))
          .attr('r', chartMarks.pointRadius + 3)
          .attr('stroke', color);

        plotGroup
          .append('text')
          .attr('class', 'tracked-variant-label')
          .attr('x', xs(xValue) + 10)
          .attr('y', ys(yValue))
          .attr('dy', '0.35em')
          .attr('fill', color)
          .text(item.name || `Patient ${index + 1}`)
          .each(function () {
            const box = this.getBBox();
            if (xs(xValue) + box.width + 10 > width) {
              d3.select(this)
                .attr('x', xs(xValue) - 10)
                .attr('text-anchor', 'end');
            }
          });
      });
    }

    const zoom = d3
      .zoom()
      .scaleExtent([0.5, 5])
      .on('zoom', event => {
        transformRef.current = event.transform;
        draw();
      });
    zoomRef.current = zoom;
    svg.call(zoom);

    // Clicking empty plot space clears the selection.
    svg.on('click', event => {
      if (!event.target.classList.contains('point-hit')) {
        setSelectedPoint(null);
        if (onPointClick) onPointClick(null);
      }
    });

    draw();
    return () => hideTooltip();
  }, [
    data,
    xKey,
    yKey,
    xLabel,
    yLabel,
    filteredData,
    selectedPoint,
    setSelectedPoint,
    onPointClick,
    containerWidth,
    containerHeight,
    svgRef,
    zoomRef,
    transformRef,
  ]);

  return (
    <>
      <svg ref={svgRef} />
      {selectedPoint?.patientData && (
        <div className="plot-popover" ref={popupRef}>
          <div className="plot-popover__title">Selected patient</div>
          <div className="plot-popover__row">
            <span className="plot-popover__label">Allele 1</span>
            <span className="plot-popover__value">
              {selectedPoint.patientData.allele_1 || '—'}
            </span>
          </div>
          <div className="plot-popover__row">
            <span className="plot-popover__label">Allele 2</span>
            <span className="plot-popover__value">
              {selectedPoint.patientData.allele_2 || '—'}
            </span>
          </div>
          <button
            type="button"
            className="plot-popover__action"
            onClick={() => {
              if (onPointClick) onPointClick(selectedPoint.patientData);
              if (onSeeAllClick) onSeeAllClick();
            }}
          >
            See all details →
          </button>
        </div>
      )}
    </>
  );
}
