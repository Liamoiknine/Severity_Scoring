/**
 * Chart colors and sizes, read from the CSS design tokens.
 *
 * This replaces config/colors.js, which was a hand-maintained JavaScript mirror
 * of styles/colors.css — two files holding the same 53 values with nothing
 * keeping them in step. Here CSS is the single source of truth and JS reads
 * from it, so a token change lands everywhere at once.
 *
 * D3 sets presentation attributes on SVG elements directly, so it needs real
 * resolved values rather than `var(--token)` strings.
 */

const TOKENS = {
  // Data marks
  data: '--data-1',
  dataDark: '--data-1-dark',
  dataWash: '--data-1-wash',
  emphasis: '--emphasis',

  // Chart chrome
  grid: '--grid',
  axis: '--axis',
  surface: '--surface',

  // Ink
  ink: '--ink',
  inkSecondary: '--ink-secondary',
  inkMuted: '--ink-muted',

  // UI accent, for chart-adjacent controls only — never a data mark
  accent: '--accent',
};

// Values used if a token cannot be resolved (no document, or the stylesheet has
// not loaded yet). These mirror tokens.css; they are a safety net, not a second
// source of truth.
const FALLBACKS = {
  data: '#2a78d6',
  dataDark: '#104281',
  dataWash: '#e8f1fc',
  emphasis: '#eb6834',
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  surface: '#ffffff',
  ink: '#111111',
  inkSecondary: '#52514e',
  inkMuted: '#898781',
  accent: '#1a3d82',
};

/** Font sizes for SVG text, matching the CSS type scale. */
export const chartType = {
  tick: 11,
  axisTitle: 12,
  annotation: 11,
  tooltip: 12,
};

/** Mark geometry. */
export const chartMarks = {
  pointRadius: 4,
  pointRadiusHover: 6,
  /** Invisible hit circle, so a point meets a ~24px target rather than 8px. */
  pointHitRadius: 12,
  strokeWidth: 1.5,
  gridWidth: 1,
  fillOpacity: 0.55,
};

let cache = null;

/**
 * Resolve every chart token against the document root.
 *
 * Cached after the first successful read — tokens do not change at runtime in
 * light-only mode. Call `resetChartTheme()` if a theme switch is ever added.
 */
export function chartTheme() {
  if (cache) return cache;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ...FALLBACKS };
  }

  const computed = window.getComputedStyle(document.documentElement);
  const resolved = {};
  let sawAnyValue = false;

  Object.entries(TOKENS).forEach(([key, property]) => {
    const value = computed.getPropertyValue(property).trim();
    if (value) sawAnyValue = true;
    resolved[key] = value || FALLBACKS[key];
  });

  // Don't cache a wholly unresolved read — the stylesheet may still be loading.
  if (sawAnyValue) cache = resolved;
  return resolved;
}

export function resetChartTheme() {
  cache = null;
}

export default chartTheme;
