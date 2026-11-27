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

  // Severity ramp, for where severity is a third variable
  sev1: '--sev-1',
  sev2: '--sev-2',
  sev3: '--sev-3',
  sev4: '--sev-4',
  sev5: '--sev-5',
  sev6: '--sev-6',
  sevNone: '--sev-none',

  // Manifestations, categorical
  catDm: '--cat-dm',
  catOa: '--cat-oa',
  catHl: '--cat-hl',
  catDi: '--cat-di',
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
  sev1: '#9ecae1',
  sev2: '#6baed6',
  sev3: '#4292c6',
  sev4: '#2171b5',
  sev5: '#08519c',
  sev6: '#08306b',
  sevNone: '#b4b2ab',
  catDm: '#0072b2',
  catOa: '#d55e00',
  catHl: '#009e73',
  catDi: '#cc79a7',
};

/** Color for a severity score, or the muted gray for an unscored genotype. */
export function severityColor(theme, score) {
  return score == null ? theme.sevNone : theme[`sev${score}`] || theme.sevNone;
}

/** Color for a manifestation key ('dm', 'oa', 'hl', 'di'). */
export function manifestationColor(theme, key) {
  return theme[`cat${key.charAt(0).toUpperCase()}${key.slice(1)}`] || theme.data;
}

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
