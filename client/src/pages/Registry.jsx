// The registry: one filter state, three ways of looking at the same patients.
//
// The default view is the one the paper is about -- age of onset against
// severity score. The previous app could not draw it at all, which meant the
// tool implementing the classification never showed the evidence for it.

import { useCallback, useMemo, useState } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import FilterPanel from '../components/FilterPanel';
import CohortTable from '../components/CohortTable';
import OnsetDistribution from '../components/OnsetDistribution';
import OnsetScatter from '../components/OnsetScatter';
import RegistryLoading from '../components/RegistryLoading';
import ErrorBoundary from '../components/ErrorBoundary';
import { useRegistry } from '../data/RegistryContext';
import { useFilterState } from '../hooks/useFilterState';
import {
  applyFilters,
  firstManifestation,
  groupOnset,
  pairedOnset,
  summarize,
} from '../data/registry';
import {
  MANIFESTATIONS,
  MANIFESTATION_BY_KEY,
  PREDICTS_LABEL,
} from '../config/manifestations';
import { SCORES, TIERS } from '../config/severity';
import chartTheme, { manifestationColor } from '../config/chartTheme';
import { cohortFilename, downloadCohort } from '../utils/exportCsv';
import '../styles/Registry.css';

const VIEWS = [
  { key: 'severity', label: 'Onset by severity' },
  { key: 'manifestation', label: 'Onset by symptom' },
  { key: 'compare', label: 'Compare two symptoms' },
];

export default function Registry() {
  const { patients, loading, error, slow, retry, ready } = useRegistry();
  const { filters, toggle, setFilters, clear } = useFilterState();

  const [view, setView] = useState('severity');
  const [manifestation, setManifestation] = useState('dm');
  const [grouping, setGrouping] = useState('score');
  const [compareX, setCompareX] = useState('dm');
  const [compareY, setCompareY] = useState('oa');
  const [selectedIds, setSelectedIds] = useState([]);

  const cohort = useMemo(
    () => (ready ? applyFilters(patients, filters) : []),
    [patients, filters, ready],
  );

  const toggleSelect = useCallback((id) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((v) => v !== id) : [...current, id],
    );
  }, []);

  const clearSelection = useCallback(() => setSelectedIds([]), []);

  if (!ready) {
    return (
      <div className="page">
        <Navbar />
        <main className="page__main page__main--centered">
          <RegistryLoading loading={loading} slow={slow} error={error} onRetry={retry} />
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="page">
      <Navbar />
      <main className="page__main">
        <header className="page__header">
          <h1 className="page__title">Wolfram Syndrome registry</h1>
          <p className="page__lede">
            {patients.length} patients from the Urano Lab registry, with the age
            each cardinal symptom began and the genotype-based severity score.
          </p>
        </header>

        <div className="registry">
          <aside className="registry__rail">
            <FilterPanel
              patients={patients}
              filters={filters}
              toggle={toggle}
              setFilters={setFilters}
              clear={clear}
              shown={cohort.length}
            />
          </aside>

          <div className="registry__main">
            <section className="panel" aria-label="Chart">
              <div className="panel__head">
                <div className="segmented" role="tablist" aria-label="Chart view">
                  {VIEWS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      role="tab"
                      className="segmented__item"
                      aria-selected={view === option.key}
                      onClick={() => setView(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <ErrorBoundary resetKey={`${view}:${manifestation}:${grouping}:${cohort.length}`}>
                {cohort.length === 0 ? (
                  <div className="empty">
                    <p className="empty__title">No patients match these filters.</p>
                    <p className="empty__body">
                      There is nothing to plot. Loosen one of the filters, or
                      clear them to see the whole registry.
                    </p>
                  </div>
                ) : null}

                {cohort.length > 0 && view === 'severity' ? (
                  <SeverityView
                    cohort={cohort}
                    manifestation={manifestation}
                    setManifestation={setManifestation}
                    grouping={grouping}
                    setGrouping={setGrouping}
                    selectedIds={selectedIds}
                    onSelectPatient={toggleSelect}
                  />
                ) : null}

                {cohort.length > 0 && view === 'manifestation' ? (
                  <ManifestationView
                    cohort={cohort}
                    selectedIds={selectedIds}
                    onSelectPatient={toggleSelect}
                  />
                ) : null}

                {cohort.length > 0 && view === 'compare' ? (
                  <CompareView
                    cohort={cohort}
                    xKey={compareX}
                    yKey={compareY}
                    setX={setCompareX}
                    setY={setCompareY}
                    selectedIds={selectedIds}
                    onSelectPatient={toggleSelect}
                  />
                ) : null}
              </ErrorBoundary>
            </section>

            <section className="panel" aria-label="Patients">
              <CohortTable
                patients={cohort}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onClearSelection={clearSelection}
              />
              {cohort.length ? (
                <div className="panel__foot">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() =>
                      downloadCohort(cohort, cohortFilename(cohort, patients.length))
                    }
                  >
                    Download these {cohort.length} patients as CSV
                  </button>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

// --- Onset by severity -----------------------------------------------------

function SeverityView({
  cohort,
  manifestation,
  setManifestation,
  grouping,
  setGrouping,
  selectedIds,
  onSelectPatient,
}) {
  const info = MANIFESTATION_BY_KEY[manifestation];
  // Memoized because `bands` below depends on it: a fresh array every render
  // would defeat that memo and redraw the whole chart on any state change.
  const scored = useMemo(() => cohort.filter((p) => p.severity != null), [cohort]);
  const unscored = cohort.length - scored.length;

  const bands = useMemo(() => {
    if (grouping === 'tier') {
      return groupOnset(
        scored,
        manifestation,
        TIERS.map((tier) => ({
          key: tier.key,
          label: `${tier.label} (${tier.scores.join('–')})`,
          valueKey: manifestation,
          valueLabel: info.label,
          reference: info.publishedTierMedian ? info.publishedTierMedian[tier.key] : null,
          match: (p) => tier.scores.includes(p.severity),
        })),
      );
    }
    return groupOnset(
      scored,
      manifestation,
      SCORES.map((score) => ({
        key: String(score),
        label: String(score),
        valueKey: manifestation,
        valueLabel: info.label,
        reference: info.publishedMedian[score],
        match: (p) => p.severity === score,
      })),
    );
  }, [scored, manifestation, grouping, info]);

  const overall = summarize(scored.map((p) => p.onset[manifestation]));

  return (
    <>
      <div className="controls">
        <Segmented
          label="Symptom"
          options={MANIFESTATIONS.map((m) => ({ key: m.key, label: m.short, title: m.label }))}
          value={manifestation}
          onChange={setManifestation}
        />
        <Segmented
          label="Group by"
          options={[
            { key: 'score', label: 'Score 1–6' },
            { key: 'tier', label: 'Mild / Moderate / Severe' },
          ]}
          value={grouping}
          onChange={setGrouping}
        />
      </div>

      <Finding manifestation={info} />

      <OnsetDistribution
        bands={bands}
        yLabel={`${info.label} onset (years)`}
        xLabel={grouping === "tier" ? "Severity tier" : "Severity score"}
        height={430}
        selectedIds={selectedIds}
        onSelectPatient={onSelectPatient}
        referenceLabel={
          hasReference(bands)
            ? `Dashed line: published median for that group (Oiknine et al. 2026, n = ${info.publishedOverall.n}). This registry is a subset of that cohort.`
            : null
        }
      />

      <Coverage
        total={cohort.length}
        withOnset={overall ? overall.n : 0}
        manifestation={info}
        unscored={unscored}
        grouping={grouping}
      />
    </>
  );
}

function hasReference(bands) {
  return bands.some((band) => band.reference != null);
}

// --- Onset by symptom ------------------------------------------------------

function ManifestationView({ cohort, selectedIds, onSelectPatient }) {
  const theme = chartTheme();
  const bands = useMemo(
    () =>
      MANIFESTATIONS.map((m) => {
        const [band] = groupOnset(cohort, m.key, [
          {
            key: m.key,
            label: m.short,
            valueKey: m.key,
            valueLabel: m.label,
            color: manifestationColor(theme, m.key),
            match: () => true,
          },
        ]);
        return band;
      }),
    [cohort, theme],
  );

  const first = useMemo(() => firstManifestation(cohort), [cohort]);
  const ranked = MANIFESTATIONS.map((m) => ({ ...m, count: first.counts[m.key] })).sort(
    (a, b) => b.count - a.count,
  );

  return (
    <>
      <p className="panel__note">
        Where each symptom falls on the age axis, across the patients currently
        filtered. Read left to right this is the typical order of presentation.
      </p>

      <OnsetDistribution
        bands={bands}
        yLabel="Age of onset (years)"
        xLabel="Symptom"
        height={430}
        selectedIds={selectedIds}
        onSelectPatient={onSelectPatient}
      />

      {first.patients > 0 ? (
        <div className="first-onset">
          <h3 className="first-onset__title">
            Which symptom came first, among the {first.patients} patients with at
            least two recorded onset ages
          </h3>
          <ul className="first-onset__list">
            {ranked.map((m) => (
              <li key={m.key} className="first-onset__item">
                <span
                  className="first-onset__swatch"
                  style={{ background: manifestationColor(theme, m.key) }}
                  aria-hidden="true"
                />
                <span className="first-onset__label">{m.label}</span>
                <span className="first-onset__value">
                  {m.count}
                  <span className="muted">
                    {' '}
                    ({Math.round((m.count / first.patients) * 100)}%)
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="first-onset__note">
            A patient whose earliest two ages are equal counts once for each, so
            these can total more than {first.patients}.
          </p>
        </div>
      ) : null}
    </>
  );
}

// --- Compare two symptoms --------------------------------------------------

function CompareView({ cohort, xKey, yKey, setX, setY, selectedIds, onSelectPatient }) {
  const paired = useMemo(() => pairedOnset(cohort, xKey, yKey), [cohort, xKey, yKey]);
  const xInfo = MANIFESTATION_BY_KEY[xKey];
  const yInfo = MANIFESTATION_BY_KEY[yKey];
  const same = xKey === yKey;

  return (
    <>
      <div className="controls">
        <Segmented
          label="Horizontal"
          options={MANIFESTATIONS.map((m) => ({ key: m.key, label: m.short, title: m.label }))}
          value={xKey}
          onChange={setX}
        />
        <Segmented
          label="Vertical"
          options={MANIFESTATIONS.map((m) => ({ key: m.key, label: m.short, title: m.label }))}
          value={yKey}
          onChange={setY}
        />
      </div>

      {same ? (
        <div className="empty">
          <p className="empty__title">Pick two different symptoms.</p>
          <p className="empty__body">
            Comparing a symptom with itself only draws the diagonal.
          </p>
        </div>
      ) : (
        <>
          <OnsetScatter
            patients={paired}
            xKey={xKey}
            yKey={yKey}
            xLabel={xInfo.label}
            yLabel={yInfo.label}
            selectedIds={selectedIds}
            onSelectPatient={onSelectPatient}
          />
          <p className="coverage">
            <strong>{paired.length}</strong> of {cohort.length} filtered patients
            have a recorded onset age for both {xInfo.label.toLowerCase()} and{' '}
            {yInfo.label.toLowerCase()}, so only those can be drawn. Points above
            the dashed line are patients whose {yInfo.label.toLowerCase()} began
            later. Color shows the severity score.
          </p>
        </>
      )}
    </>
  );
}

// --- Shared pieces ---------------------------------------------------------

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="control">
      <span className="control__label">{label}</span>
      <div className="segmented segmented--sm">
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            className="segmented__item"
            aria-pressed={value === option.key}
            title={option.title}
            onClick={() => onChange(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * What the paper found for this symptom.
 *
 * The score is validated for diabetes mellitus and explicitly not useful for
 * hearing loss or diabetes insipidus. A chart of hearing loss by severity that
 * does not say so invites a reader to find a pattern the authors looked for and
 * did not find.
 */
function Finding({ manifestation }) {
  return (
    <div className={`finding finding--${manifestation.predicts}`}>
      <p className="finding__verdict">{PREDICTS_LABEL[manifestation.predicts]}</p>
      <p className="finding__body">{manifestation.finding}</p>
    </div>
  );
}

function Coverage({ total, withOnset, manifestation, unscored, grouping }) {
  const missing = total - withOnset - unscored;
  return (
    <p className="coverage">
      <strong>{withOnset}</strong> of {total} filtered patients are drawn: those
      with both a severity score and a recorded {manifestation.label.toLowerCase()}{' '}
      onset age.
      {unscored > 0 ? (
        <>
          {' '}
          {unscored} {unscored === 1 ? 'has' : 'have'} no severity score, because
          only two-allele genotypes can be scored.
        </>
      ) : null}
      {missing > 0 ? (
        <>
          {' '}
          {missing} {missing === 1 ? 'is' : 'are'} scored but have no recorded
          onset age for it.
        </>
      ) : null}
      {grouping === 'tier' ? (
        <>
          {' '}
          The three tiers are a post hoc grouping from the same data, not an
          independently validated classification.
        </>
      ) : null}
    </p>
  );
}
