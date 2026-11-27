// src/components/ScoreCard.jsx
import React from "react";
import "../styles/ScoreCard.css";

const descriptions = {
  1: "Very mild: Genetic changes are typically less disruptive. Symptoms may appear later in life and progress slowly.",
  2: "Mild: Mutations are slightly more impactful, with symptoms like diabetes possibly appearing somewhat earlier.",
  3: "Moderate: Both mutations affect key areas of the protein, which may lead to earlier or more noticeable symptoms.",
  4: "Moderate to significant: One mutation is more severe, though the other is milder. Symptoms may begin in mid-childhood.",
  5: "Severe: At least one major mutation affects a critical part of the protein, often leading to early symptom onset.",
  6: "Very severe: Both mutations are highly disruptive. Symptoms such as diabetes and vision problems typically begin very early in life."
};

// Shows how one allele was classified, so the score can be checked rather than
// taken on trust.
const AlleleBreakdown = ({ label, allele }) => (
  <div className="allele-breakdown">
    <div className="allele-breakdown-header">
      <span className="allele-breakdown-label">{label}</span>
      <code className="allele-breakdown-input">{allele.input}</code>
    </div>
    <div className="cluster">
      <span className={`tag ${allele.frame === 'out-of-frame' ? 'tag--out' : 'tag--in'}`}>
        {allele.consequence}
      </span>
      <span className={`tag ${allele.frame === 'out-of-frame' ? 'tag--out' : 'tag--in'}`}>
        {allele.frame}
      </span>
      <span className={`tag ${allele.is_transmembrane ? 'tag--tm' : 'tag--neutral'}`}>
        {allele.is_transmembrane
          ? `transmembrane ${allele.transmembrane_domain}`
          : 'outside transmembrane domains'}
      </span>
    </div>
    {allele.reasons.map((reason) => (
      <p className="allele-breakdown-reason" key={reason}>{reason}</p>
    ))}
  </div>
);

const ScoreCard = ({ result, isCalculating }) => {
  const score = result ? result.score : null;

  return (
    <div className="score-card">
      <h2 className="score-card__heading">Severity score</h2>
      <div className="score-card-content">
        {isCalculating ? (
          <div className="score-card__placeholder">
            <div className="loader" aria-hidden="true" />
            <p className="hint">Calculating…</p>
          </div>
        ) : score === null || score === undefined ? (
          <div className="score-card__placeholder">
            <p className="hint">
              Enter a mutation on each allele and select Calculate score. The
              result shows how each allele was classified.
            </p>
          </div>
        ) : (
          <>
            <div className="score-hero">
              <span className="score-hero__value">{score}</span>
              <span className="score-hero__scale">of 6</span>
            </div>

            {/* One accent color; the bar's length carries the magnitude. The
                previous green/amber/red meter double-encoded what the length
                already showed, and mapped a 6-point ordinal scale onto three
                traffic-light hues. */}
            <div className="meter">
              <div className="meter__track">
                <div
                  className="meter__fill"
                  style={{ width: `${(score / 6) * 100}%` }}
                  role="progressbar"
                  aria-valuenow={score}
                  aria-valuemin={1}
                  aria-valuemax={6}
                />
              </div>
              <div className="meter__labels">
                <span>Milder</span>
                <span>More severe</span>
              </div>
            </div>

            <p className="score-card__description">{descriptions[score]}</p>

            {result.criteria && (
              <p className="surface--sunken score-criteria">
                <strong>Score {score} criteria:</strong> {result.criteria}
              </p>
            )}

            {result.warnings && result.warnings.length > 0 && (
              <div className="stack--tight">
                {result.warnings.map((warning) => (
                  <p className="alert alert--warning" key={warning}>{warning}</p>
                ))}
              </div>
            )}

            {result.alleles && (
              <div className="score-reasoning">
                <h3 className="score-reasoning-title">How this was determined</h3>
                {Object.entries(result.alleles).map(([label, allele]) => (
                  <AlleleBreakdown key={label} label={label} allele={allele} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ScoreCard;
