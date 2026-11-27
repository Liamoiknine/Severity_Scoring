// src/components/MutationForm.jsx
import React, { useState } from "react";

const MutationForm = ({ onSubmit, isCalculating }) => {
  const [mutation1, setMutation1] = useState("");
  const [mutation2, setMutation2] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed1 = mutation1.trim();
    const trimmed2 = mutation2.trim();
    if (trimmed1 && trimmed2) {
      onSubmit(trimmed1, trimmed2);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack">
      <div className="field">
        <label htmlFor="mutation1" className="field__label">
          Mutation 1
        </label>
        <input
          id="mutation1"
          type="text"
          className="input input--mono"
          placeholder="e.g., c.2663C>A or p.S888X"
          value={mutation1}
          onChange={(e) => setMutation1(e.target.value)}
          onBlur={(e) => setMutation1(e.target.value.trim())}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="mutation2" className="field__label">
          Mutation 2
        </label>
        <input
          id="mutation2"
          type="text"
          className="input input--mono"
          placeholder="e.g., c.1060_1062delTTC or p.Phe354del"          
          value={mutation2}
          onChange={(e) => setMutation2(e.target.value)}
          onBlur={(e) => setMutation2(e.target.value.trim())}
          required
        />
      </div>

      <button
        type="submit"
        className="btn btn--primary btn--block"
        disabled={isCalculating || !mutation1.trim() || !mutation2.trim()}
      >
        {isCalculating ? "Calculating…" : "Calculate Score"}
      </button>
    </form>
  );
};

export default MutationForm;
