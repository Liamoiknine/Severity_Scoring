import React from 'react';
import '../styles/Plots.css';
import useElementSize from '../hooks/useElementSize';

/**
 * The shell every chart sits in: header, title, optional legend and caption,
 * and the measured element the SVG is sized from.
 *
 * This markup was previously duplicated character-for-character across
 * D3ScatterPlot, D3BoxPlot and D3ViolinPlot as ~35 inline `style={{}}` blocks,
 * which meant no amount of CSS could restyle the charts. Everything here is
 * class-based instead.
 *
 * The render-prop shape exists because each chart needs the measured size
 * *before* it can draw, and the ref has to be attached to a real element for
 * the measurement to happen:
 *
 *   <PlotFrame title="…">
 *     {({ containerRef, width, height }) => <svg ref={svgRef} />}
 *   </PlotFrame>
 *
 * Height is governed by CSS (`.plot__canvas`), not by an inline minHeight the
 * way it used to be — so the page layout, rather than the component, decides
 * how tall a chart is.
 */
export default function PlotFrame({ title, legend, caption, children }) {
  const [containerRef, { width, height }] = useElementSize();

  return (
    <figure className="plot">
      {(title || legend) && (
        <div className="plot__header">
          {title && <h3 className="plot__title">{title}</h3>}
          {legend}
        </div>
      )}

      <div ref={containerRef} className="plot__canvas">
        {children({ containerRef, width, height })}
      </div>

      {caption && <figcaption className="plot__caption">{caption}</figcaption>}
    </figure>
  );
}
