import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * Track an element's rendered size.
 *
 * The D3 charts size their SVG from the measured container. The original code
 * read clientWidth once inside the drawing effect, which caught the container
 * before stylesheets had applied -- the chart locked to a fraction of its
 * eventual width and stayed there, ignoring window resizes and the tracking
 * list being toggled.
 *
 * Measuring is deliberately belt-and-braces, because a chart that fails to
 * measure must still draw at *some* size rather than render blank:
 *
 *   - a synchronous measurement in a layout effect, before first paint;
 *   - deferred re-measurements, to catch late layout and stylesheet application;
 *   - a ResizeObserver where available, for ongoing box changes;
 *   - a window resize listener, which covers the same ground if the observer
 *     is unavailable or its callbacks are not delivered.
 *
 * Returns [ref, { width, height }].
 */
export default function useElementSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const measure = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const width = element.clientWidth;
    const height = element.clientHeight;
    setSize(previous => (
      Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous            // unchanged: return the same object so React bails out
        : { width, height }
    ));
  }, []);

  useLayoutEffect(() => {
    measure();

    const element = ref.current;
    if (!element) return undefined;

    // Stylesheets in development are injected after mount, so the first
    // measurement can predate the real layout. Re-check on the next frame and
    // shortly after rather than trusting a single reading.
    const frame = requestAnimationFrame(measure);
    const timers = [setTimeout(measure, 60), setTimeout(measure, 300)];

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(element);
    }
    window.addEventListener('resize', measure);

    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      if (observer) observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  return [ref, size];
}
