// Score a genotype, then connect the score to the registry.
//
// A number on its own is not much use. The question behind "what does this
// genotype score" is nearly always "and what does that mean for this patient",
// so the result carries what the score looks like in the cohort: how many
// patients share it and when their symptoms began.
//
// The scoring itself is the server's. server/scoring.py is the published
// classification and there is no second copy of it here.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import AlleleInput from '../components/AlleleInput';
import { useRegistry } from '../data/RegistryContext';
import { fetchScore } from '../services/api';
import { applyFilters, summarize } from '../data/registry';
import { MANIFESTATIONS } from '../config/manifestations';
import { SCORE_CRITERIA, TIERS, tierOf } from '../config/severity';
import { PUBLICATION } from '../config/publication';
import '../styles/Calculator.css';

// Examples chosen so each one shows a different part of the classification,
// rather than four variations on the same case. One of them is deliberately
// not scorable, because what the system refuses is as worth knowing as what it
// scores -- a splice variant is a thing people will genuinely type.
//
// Each carries its outcome, shown on the card. Without that the last example
// looked like a broken one: you click something under a heading promising
// worked examples and get a rejection, with the explanation only afterwards.
const EXAMPLES = [
  {
    label: 'Two in-frame variants, both in a transmembrane domain',
    outcome: 'Scores 3',
    teaches: 'The in-frame pair the published trend inverts on.',
    alleles: ['p.Pro346Leu', 'c.1037C>T'],
  },
  {
    label: 'A frameshift against an in-frame variant',
    outcome: 'Scores 5',
    teaches: 'One allele out of frame, the other inside a domain.',
    alleles: ['c.1549delC', 'c.1597C>T'],
  },
  {
    label: 'The same variant written two ways',
    outcome: 'Same either way',
    teaches: 'Coding and protein notation resolve to one answer.',
    alleles: ['p.Val415del', 'c.1243_1245delGTG'],
  },
  {
    label: 'A splice-region variant',
    outcome: 'Not scorable',
    rejects: true,
    teaches: 'Intronic positions have no codon to read, so they fall outside '
      + 'the classification rather than scoring zero.',
    alleles: ['c.631+2T>G', 'p.Arg558Cys'],
  },
];

export default function Calculator() {
  const { patients, alleleIndex, ready } = useRegistry();
  const [alleles, setAlleles] = useState(['', '']);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);

  const bothFilled = alleles.every((value) => value.trim() !== '');

  async function submit(event) {
    event.preventDefault();
    if (!bothFilled || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const body = await fetchScore(alleles[0].trim(), alleles[1].trim());
      setResult(body);
    } catch (error) {
      setFailure(error.message);
      setResult(null);
    } finally {
      setPending(false);
    }
  }

  function loadExample(example) {
    setAlleles(example.alleles);
    setResult(null);
    setFailure(null);
  }

  function reset() {
    setAlleles(['', '']);
    setResult(null);
    setFailure(null);
  }

  return (
    <div className="page">
      <Navbar />
      <main className="page__main">
        <header className="page__header">
          <h1 className="page__title">Severity score calculator</h1>
          <p className="page__lede">
            Enter the variant on each allele. The classification compares the
            two, so both are needed — it is not defined for a single allele.
          </p>
        </header>

        <div className="calculator">
          <section className="panel calculator__form-panel">
            <form onSubmit={submit} noValidate>
              <div className="calculator__fields">
                {[0, 1].map((index) => (
                  <AlleleInput
                    key={index}
                    label={`Allele ${index + 1}`}
                    value={alleles[index]}
                    onChange={(value) =>
                      setAlleles((current) =>
                        current.map((existing, i) => (i === index ? value : existing)),
                      )
                    }
                    alleleIndex={ready ? alleleIndex : []}
                    placeholder={index === 0 ? 'p.Arg558Cys' : 'c.1243_1245delGTG'}
                    describedBy="notation-help"
                  />
                ))}
              </div>

              <p className="calculator__help" id="notation-help">
                Protein (<span className="mono">p.</span>) or coding (
                <span className="mono">c.</span>) notation, in one- or
                three-letter form. Coding entries are resolved against the WFS1
                reference sequence, so both forms give the same answer.
                {ready ? ' Suggestions come from variants in this registry.' : ''}
              </p>

              <div className="calculator__actions">
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={!bothFilled || pending}
                >
                  {pending ? 'Scoring…' : 'Calculate score'}
                </button>
                {alleles.some((value) => value !== '') ? (
                  <button type="button" className="btn btn--ghost" onClick={reset}>
                    Clear
                  </button>
                ) : null}
              </div>
            </form>

            {failure ? (
              <p className="callout callout--critical" role="alert">
                {failure}
              </p>
            ) : null}
          </section>

          <section className="panel calculator__result-panel" aria-live="polite">
            {result ? (
              <ScoreResult result={result} patients={ready ? patients : []} />
            ) : (
              <Examples examples={EXAMPLES} onPick={loadExample} />
            )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}

// --- Result ----------------------------------------------------------------

function ScoreResult({ result, patients }) {
  if (!result.success) {
    return (
      <div className="result result--rejected">
        <h2 className="result__heading">Not scorable</h2>
        <p className="result__message">{result.error}</p>
        <p className="result__aside">
          The classification is defined over coding consequences. Intronic and
          splice-region positions have no codon to translate, so they fall
          outside it rather than scoring zero.
        </p>
      </div>
    );
  }

  const score = result.score;
  const tier = TIERS.find((t) => t.key === tierOf(score));

  return (
    <div className="result">
      <div className="result__headline">
        <div className="result__score" aria-hidden="true">
          {score}
        </div>
        <div className="result__headline-text">
          <h2 className="result__heading">
            Severity score {score}
            {tier ? <span className="result__tier">{tier.label}</span> : null}
          </h2>
          <p className="result__criteria">{SCORE_CRITERIA[score]}</p>
        </div>
      </div>

      <h3 className="result__section">How each allele was read</h3>
      <ul className="allele-readout">
        {Object.entries(result.alleles).map(([label, allele]) => (
          <li key={label} className="allele-readout__item">
            <p className="allele-readout__notation mono">{allele.input}</p>
            <dl className="allele-readout__facts">
              <Fact term="Consequence" value={allele.consequence} />
              <Fact term="Reading frame" value={allele.frame} />
              <Fact term="Residue" value={allele.amino_acid_position} />
              <Fact
                term="Transmembrane"
                value={
                  allele.is_transmembrane
                    ? `yes, domain ${allele.transmembrane_domain}`
                    : 'no'
                }
              />
            </dl>
          </li>
        ))}
      </ul>

      {result.warnings && result.warnings.length ? (
        <div className="callout callout--warning">
          <p className="callout__title">Check the notation</p>
          <ul className="callout__list">
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <InRegistry score={score} patients={patients} />
    </div>
  );
}

function Fact({ term, value }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{value ?? '—'}</dd>
    </>
  );
}

/**
 * What this score looks like in the registry.
 *
 * Medians only, with the count they rest on. The paper's finding is that the
 * score predicts diabetes mellitus onset and not hearing loss or diabetes
 * insipidus, so the row for each symptom says which it is rather than leaving
 * four numbers to be read as equally meaningful.
 */
function InRegistry({ score, patients }) {
  const matching = useMemo(
    () => applyFilters(patients, { severity: [score], sex: [], inheritance: [], present: [], withOnset: [], variant: '' }),
    [patients, score],
  );

  if (!patients.length) {
    return (
      <p className="result__aside">
        Registry comparisons are unavailable while the patient data is not
        loaded.
      </p>
    );
  }

  if (!matching.length) {
    return (
      <p className="result__aside">
        No patient in this registry has severity score {score}.
      </p>
    );
  }

  return (
    <div className="in-registry">
      <h3 className="result__section">
        Score {score} in this registry — {matching.length}{' '}
        {matching.length === 1 ? 'patient' : 'patients'}
      </h3>
      <table className="data-table data-table--compact">
        <thead>
          <tr>
            <th scope="col">Symptom</th>
            <th scope="col" className="is-right">Median onset</th>
            <th scope="col" className="is-right">Recorded</th>
            <th scope="col">Severity predicts onset?</th>
          </tr>
        </thead>
        <tbody>
          {MANIFESTATIONS.map((m) => {
            const stats = summarize(matching.map((p) => p.onset[m.key]));
            return (
              <tr key={m.key}>
                <th scope="row">{m.label}</th>
                <td className="is-right">
                  {stats ? `${round(stats.median)} years` : <span className="muted">—</span>}
                </td>
                <td className="is-right">
                  {stats ? stats.n : 0} of {matching.length}
                </td>
                <td>
                  <span className={`tag tag--predicts-${m.predicts}`}>
                    {m.predicts === 'strong'
                      ? 'yes'
                      : m.predicts === 'modest'
                      ? 'weakly'
                      : 'no'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="result__aside">
        Descriptive medians from this registry, not a prediction for an
        individual. Whether the score tracks onset at all differs by symptom; see{' '}
        <a href={PUBLICATION.url} target="_blank" rel="noopener noreferrer">
          the paper
        </a>
        .
      </p>
      <Link className="btn btn--ghost btn--sm" to={`/?severity=${score}`}>
        See these {matching.length} patients
      </Link>
    </div>
  );
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// --- Examples --------------------------------------------------------------

function Examples({ examples, onPick }) {
  return (
    <div className="examples">
      <h2 className="result__heading">Examples</h2>
      <p className="examples__lede">
        Each shows a different part of the classification, including one the
        system will not score. Pick any to load it into the form.
      </p>
      <ul className="examples__list">
        {examples.map((example) => (
          <li key={example.label}>
            <button type="button" className="example" onClick={() => onPick(example)}>
              <span className="example__head">
                <span className="example__label">{example.label}</span>
                <span
                  className={`tag ${
                    example.rejects ? 'tag--neutral' : 'tag--predicts-strong'
                  }`}
                >
                  {example.outcome}
                </span>
              </span>
              <span className="example__alleles mono">
                {example.alleles.join('  +  ')}
              </span>
              <span className="example__teaches">{example.teaches}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
