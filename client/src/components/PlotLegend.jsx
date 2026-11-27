import React from 'react';
import '../styles/Plots.css';

/**
 * Chart legend.
 *
 * Takes `items` as `{ label, color, shape }`, where shape is 'dot' | 'ring' |
 * 'line' | 'dashed' | 'box' | 'diamond'.
 *
 * Renders nothing for fewer than two items. A single-series chart does not get
 * a legend — its title already names what is plotted, and a one-row legend box
 * is pure chrome. The scatter plot previously showed a bordered floating box
 * reading "Data Point" above a chart of nothing but data points.
 */
export default function PlotLegend({ items = [] }) {
  const visible = items.filter(Boolean);
  if (visible.length < 2) return null;

  return (
    <ul className="plot-legend">
      {visible.map(({ label, color, shape = 'dot' }) => (
        <li className="plot-legend__item" key={label}>
          <span
            className={`plot-legend__mark plot-legend__mark--${shape}`}
            style={color ? { '--mark-color': color } : undefined}
            aria-hidden="true"
          />
          {label}
        </li>
      ))}
    </ul>
  );
}
