import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import '../styles/Plots.css';
import PlotFrame from './PlotFrame';
import PlotLegend from './PlotLegend';
import { hideTooltip, moveTooltip, showTooltip } from './plotTooltip';
import { drawBandSummary, MANIFESTATION_KEY } from './plotBands';

// Guidance from react-graph-gallery.com/violin-plot
//
// Appearance lives in Plots.css; this file only positions marks.

const MARGIN = { top: 8, right: 16, bottom: 96, left: 56 };

/** Gaussian kernel density estimate across [min, max]. */
function kde(values, min, max, bandwidth) {
  if (!values.length || min === max || !bandwidth) {
    return [{ value: min, density: 1 }];
  }
  const step = Math.max((max - min) / 80, 0.001);
  const points = [];
  for (let x = min; x <= max; x += step) {
    let density = 0;
    values.forEach(v => {
      const u = (x - v) / bandwidth;
      density += Math.exp(-0.5 * u * u) / (bandwidth * Math.sqrt(2 * Math.PI));
    });
    points.push({ value: x, density: density / values.length });
  }
  return points;
}

export default function D3ViolinPlot({
  data,
  xKey,
  yKey,
  title,
  filteredData = [],
  onResetRef,
}) {
  const svgRef = useRef();
  const zoomRef = useRef(null);
  const transformRef = useRef(d3.zoomIdentity);
  const [selected, setSelected] = useState(null);

  const handleReset = () => {
    if (!svgRef.current || !zoomRef.current) return;
    transformRef.current = d3.zoomIdentity;
    d3.select(svgRef.current)
      .transition()
      .duration(400)
      .call(zoomRef.current.transform, d3.zoomIdentity);
    setSelected(null);
  };

  useEffect(() => {
    if (onResetRef) onResetRef.current = handleReset;
  });

  return (
    <PlotFrame
      title={title}
      legend={
        <PlotLegend
          items={[
            { label: 'Distribution', color: 'var(--data-1)', shape: 'box' },
            { label: 'Median', color: 'var(--data-1-dark)', shape: 'line' },
            { label: 'Mean', color: 'var(--ink-secondary)', shape: 'diamond' },
            filteredData.length
              ? { label: 'Tracked', color: 'var(--emphasis)', shape: 'dashed' }
              : null,
          ]}
        />
      }
      caption="Width shows the estimated density of onset ages; dashed rules mark the quartiles."
    >
      {({ width, height }) => (
        <ViolinCanvas
          svgRef={svgRef}
          zoomRef={zoomRef}
          transformRef={transformRef}
          containerWidth={width}
          containerHeight={height}
          data={data}
          xKey={xKey}
          yKey={yKey}
          filteredData={filteredData}
          selected={selected}
          setSelected={setSelected}
        />
      )}
    </PlotFrame>
  );
}

function ViolinCanvas({
  svgRef,
  zoomRef,
  transformRef,
  containerWidth,
  containerHeight,
  data,
  xKey,
  yKey,
  filteredData,
  selected,
  setSelected,
}) {
  useEffect(() => {
    if (!data || data.length === 0) return undefined;

    const measuredWidth = containerWidth || 600;
    const measuredHeight = containerHeight || 420;
    const width = measuredWidth - MARGIN.left - MARGIN.right;
    const height = measuredHeight - MARGIN.top - MARGIN.bottom;
    if (width <= 0 || height <= 0) return undefined;

    const grouped = d3.group(data, d => d[xKey]);
    const bands = Array.from(grouped.entries()).map(([manifestation, rows]) => {
      const values = rows.map(d => d[yKey]);
      const sorted = [...values].sort((a, b) => a - b);
      return {
        manifestation,
        values,
        count: values.length,
        min: d3.min(values),
        max: d3.max(values),
        median: d3.median(values),
        mean: d3.mean(values),
        q1: d3.quantile(sorted, 0.25),
        q3: d3.quantile(sorted, 0.75),
      };
    });

    const lowest = d3.min(bands, b => b.min);
    const highest = d3.max(bands, b => b.max);
    const pad = (highest - lowest) * 0.08 || 1;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', measuredWidth).attr('height', measuredHeight);

    const clipId = 'plot-clip-violin';
    const mainGroup = svg
      .append('g')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    const xScale = d3
      .scaleBand()
      .domain(bands.map(b => b.manifestation))
      .range([0, width])
      .padding(0.3);
    const yScale = d3
      .scaleLinear()
      .domain([Math.max(0, lowest - pad), highest + pad])
      .range([height, 0])
      .nice();

    svg
      .append('defs')
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('width', width)
      .attr('height', height);

    const yGrid = mainGroup.append('g').attr('class', 'grid');
    const plotGroup = mainGroup.append('g').attr('clip-path', `url(#${clipId})`);

    mainGroup
      .append('g')
      .attr('class', 'x-axis')
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(xScale).tickSizeOuter(0));

    const yAxis = mainGroup.append('g').attr('class', 'y-axis');

    mainGroup
      .append('text')
      .attr('class', 'axis-title')
      .attr('transform', 'rotate(-90)')
      .attr('x', -height / 2)
      .attr('y', -MARGIN.left + 14)
      .attr('text-anchor', 'middle')
      .text('Age of onset (years)');

    function draw() {
      const ys = transformRef.current.rescaleY(yScale);
      yAxis.call(d3.axisLeft(ys).ticks(6).tickSizeOuter(0));
      yGrid.call(d3.axisLeft(ys).ticks(6).tickSize(-width).tickFormat(''));

      plotGroup.selectAll('.violin-group').remove();
      mainGroup.selectAll('.band-summary').remove();

      bands.forEach(band => {
        const center = xScale(band.manifestation) + xScale.bandwidth() / 2;
        const isSelected = selected === band.manifestation;
        const bandwidth = (band.max - band.min) / 10;
        const density = kde(band.values, band.min, band.max, bandwidth);
        const peak = d3.max(density, p => p.density) || 1;
        const halfWidth = (xScale.bandwidth() * 0.9) / 2;
        const scaleFactor = halfWidth / peak;

        const group = plotGroup
          .append('g')
          .attr('class', 'violin-group')
          .attr('transform', `translate(${center},0)`);

        // A symmetric area is clearer than mutating the density array to walk
        // back up the other side, which is what the previous version did.
        const area = d3
          .area()
          .x0(p => -p.density * scaleFactor)
          .x1(p => p.density * scaleFactor)
          .y(p => ys(p.value))
          .curve(d3.curveCatmullRom);

        group
          .append('path')
          .attr(
            'class',
            isSelected ? 'violin-body violin-body--selected' : 'violin-body'
          )
          .attr('d', area(density))
          .on('mouseenter', event =>
            showTooltip(event, {
              title: band.manifestation,
              rows: [
                ['Patients', band.count],
                ['Median', `${band.median.toFixed(1)} yr`],
                ['Mean', `${band.mean.toFixed(1)} yr`],
                ['IQR', `${band.q1.toFixed(1)}–${band.q3.toFixed(1)} yr`],
                ['Range', `${band.min.toFixed(1)}–${band.max.toFixed(1)} yr`],
              ],
            })
          )
          .on('mousemove', moveTooltip)
          .on('mouseleave', hideTooltip)
          .on('click', () => setSelected(isSelected ? null : band.manifestation));

        [band.q1, band.q3].forEach(value => {
          group
            .append('line')
            .attr('class', 'quartile-line')
            .attr('x1', -halfWidth * 0.8)
            .attr('x2', halfWidth * 0.8)
            .attr('y1', ys(value))
            .attr('y2', ys(value));
        });

        group
          .append('line')
          .attr('class', 'median-line')
          .attr('x1', -halfWidth * 0.8)
          .attr('x2', halfWidth * 0.8)
          .attr('y1', ys(band.median))
          .attr('y2', ys(band.median));

        group
          .append('path')
          .attr('class', 'mean-marker')
          .attr('d', d3.symbol(d3.symbolDiamond, 56)())
          .attr('transform', `translate(0,${ys(band.mean)})`);

        filteredData.forEach((item, index) => {
          const value = item[MANIFESTATION_KEY[band.manifestation]];
          if (value == null) return;
          const color = item.color || 'var(--emphasis)';
          group
            .append('line')
            .attr('class', 'tracked-variant-line')
            .attr('x1', -halfWidth)
            .attr('x2', halfWidth)
            .attr('y1', ys(value))
            .attr('y2', ys(value))
            .attr('stroke', color);
          group
            .append('text')
            .attr('class', 'tracked-variant-label')
            .attr('x', halfWidth + 6)
            .attr('y', ys(value))
            .attr('dy', '0.35em')
            .attr('fill', color)
            .text(item.name || `Patient ${index + 1}`)
            .each(function () {
              const box = this.getBBox();
              if (center + halfWidth + box.width + 6 > width) {
                d3.select(this)
                  .attr('x', -halfWidth - 6)
                  .attr('text-anchor', 'end');
              }
            });
        });

        drawBandSummary(mainGroup, center, height, band);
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

    draw();
    return () => hideTooltip();
  }, [
    data,
    xKey,
    yKey,
    filteredData,
    selected,
    setSelected,
    containerWidth,
    containerHeight,
    svgRef,
    zoomRef,
    transformRef,
  ]);

  return <svg ref={svgRef} />;
}
