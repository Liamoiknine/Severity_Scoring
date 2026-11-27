// src/pages/Calculator.jsx
import React, { useState } from "react";
import MutationForm from "../components/MutationForm";
import ScoreCard from "../components/ScoreCard";
import "../styles/Calculator.css";
import { getScore } from "../services/api";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Info2 from "../components/Info2";

const NOTATION_EXAMPLES = [
  { protein: "p.Pro346Leu", coding: "c.1037C>T" },
  { protein: "p.Ile421Hisfs*122", coding: "c.1260dup" },
  { protein: "p.Val415del", coding: "c.1243_1245delGTG" },
  { protein: "p.Phe354del", coding: "c.1060_1062delTTC" },
];

const Calculator = () => {
  const [result, setResult] = useState(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState(null);
  const [showNotation, setShowNotation] = useState(false);
  const [isInfoClosed, setIsInfoClosed] = useState(true);

  const calculateMutationScore = async (m1, m2) => {
    setError(null);
    setResult(null);
    setIsCalculating(true);

    // Keep the spinner up briefly so it reads as work rather than a flicker.
    const MIN_DURATION = 400;
    const startedAt = Date.now();

    try {
      const response = await getScore(m1, m2);
      if (response.error) {
        setError(response.error);
      } else {
        setResult(response);
      }
    } catch (err) {
      console.error("Failed to get score:", err);
      setError(
        "Request failed. Try again, or contact l.j.oiknine@wustl.edu."
      );
    } finally {
      const remaining = Math.max(0, MIN_DURATION - (Date.now() - startedAt));
      setTimeout(() => setIsCalculating(false), remaining);
    }
  };

  return (
    <>
      <Navbar
        title="Severity Score Calculator"
        current="calc"
        showHelpButton={true}
        onHelpClick={() => setIsInfoClosed(!isInfoClosed)}
      />
      <Info2
        isClosed={isInfoClosed}
        onToggle={() => setIsInfoClosed(true)}
        variant="calculator"
      />

      <main className="calculator">
        <header className="calculator__intro">
          <h1 className="calculator__title">Severity score calculator</h1>
          <p className="hint">
            Enter the mutation carried on each allele to get a predicted severity
            score from 1 to 6, with the reasoning behind it. Both alleles are
            required — the classification compares the two.
          </p>
        </header>

        {/* Top-aligned, so neither card is stretched to match the other. The
            form card previously left a large void beneath its button because
            both cards were forced to the taller card's height. */}
        <div className="calculator__grid">
          <section className="surface calculator__panel">
            {error && (
              <div className="alert alert--error" role="alert">
                {error}
              </div>
            )}

            <MutationForm
              onSubmit={calculateMutationScore}
              isCalculating={isCalculating}
            />

            <hr className="divider" />

            {/* Moved in-card from a detached button below the fold, which is
                also what fills the space the form does not need. */}
            <div className="notation">
              <button
                type="button"
                className="notation__toggle"
                aria-expanded={showNotation}
                onClick={() => setShowNotation(open => !open)}
              >
                <span aria-hidden="true">{showNotation ? "▾" : "▸"}</span>
                Expected notation
              </button>

              {showNotation && (
                <div className="notation__body">
                  <p className="hint">
                    Protein (p.) or coding (c.) notation, in standard form.
                    Coding entries are resolved against the WFS1 reference
                    sequence, so both give the same answer for the same variant.
                  </p>
                  <table className="data-table notation__table">
                    <thead>
                      <tr>
                        <th scope="col">Protein</th>
                        <th scope="col">Coding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {NOTATION_EXAMPLES.map(({ protein, coding }) => (
                        <tr key={protein}>
                          <td>{protein}</td>
                          <td>{coding}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="hint">
                    Splice-region variants (intronic positions such as
                    c.631+2T&gt;G) fall outside the classification and cannot be
                    scored.
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="surface calculator__panel">
            <ScoreCard result={result} isCalculating={isCalculating} />
          </section>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default Calculator;
