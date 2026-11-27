import React, { useEffect, useRef, useState } from 'react';
import '../styles/FilterBar.css';

const MANIFESTATIONS = [
  'Diabetes Mellitus',
  'Optic Atrophy',
  'Diabetes Insipidus',
  'Hearing Loss',
];
const SEXES = ['Male', 'Female'];
const SEVERITIES = [1, 2, 3, 4, 5, 6];

const PLOT_TYPES = [
  { value: 'scatter', label: 'Scatter' },
  { value: 'box', label: 'Box' },
  { value: 'violin', label: 'Violin' },
];

/**
 * A labeled dropdown.
 *
 * The five controls here used to be unlabelled buttons showing only their
 * current value, so on the scatter plot two adjacent dropdowns both read as a
 * manifestation name with nothing to say which was the x axis and which was
 * the y.
 */
function Dropdown({ id, label, value, placeholder, options, onSelect, openId, setOpenId }) {
  const isOpen = openId === id;

  return (
    <div className="field filter-bar__field">
      <span className="field__label" id={`${id}-label`}>
        {label}
      </span>
      <div className="filter-bar__dropdown">
        <button
          type="button"
          className="select-trigger"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-labelledby={`${id}-label`}
          onClick={() => setOpenId(isOpen ? null : id)}
        >
          <span
            className={`select-trigger__value${
              value == null ? ' select-trigger__value--placeholder' : ''
            }`}
          >
            {value == null ? placeholder : value}
          </span>
          <span className="select-trigger__caret" aria-hidden="true" />
        </button>

        {isOpen && (
          <div className="menu" role="listbox" aria-labelledby={`${id}-label`}>
            {options.map(option => (
              <button
                type="button"
                key={String(option.value)}
                className="menu__item"
                role="option"
                aria-selected={option.value === value}
                disabled={option.disabled}
                onClick={() => {
                  onSelect(option.value);
                  setOpenId(null);
                }}
              >
                {option.label}
                {option.value === value && (
                  <span className="menu__check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function FilterBar({
  inputs,
  onInputChange,
  selectedPlot,
  onPlotChange,
  setInputs,
}) {
  const [openId, setOpenId] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!openId) return undefined;
    const onPointerDown = event => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpenId(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [openId]);

  const selected = Array.isArray(inputs.Manifestations?.Age_of_Onset_of)
    ? inputs.Manifestations.Age_of_Onset_of
    : [];

  /** Set one axis of the scatter plot, swapping if the value is on the other. */
  const setAxis = (index, value) => {
    const next = [selected[0] ?? null, selected[1] ?? null];
    const other = index === 0 ? 1 : 0;
    if (next[other] === value) next[other] = next[index];
    next[index] = value;
    setInputs(prev => ({
      ...prev,
      Manifestations: { Age_of_Onset_of: next.filter(Boolean) },
    }));
  };

  const manifestationOptions = MANIFESTATIONS.map(m => ({ value: m, label: m }));

  return (
    <div className="filter-bar" ref={rootRef}>
      <div className="field filter-bar__field filter-bar__field--plot">
        <span className="field__label">Chart</span>
        <div className="segmented" role="group" aria-label="Chart type">
          {PLOT_TYPES.map(plot => (
            <button
              type="button"
              key={plot.value}
              className="segmented__item"
              aria-pressed={selectedPlot === plot.value}
              onClick={() => onPlotChange(plot.value)}
            >
              {plot.label}
            </button>
          ))}
        </div>
      </div>

      {selectedPlot === 'scatter' ? (
        <>
          <Dropdown
            id="x-axis"
            label="X axis"
            value={selected[0] ?? null}
            placeholder="Select"
            options={manifestationOptions}
            onSelect={value => setAxis(0, value)}
            openId={openId}
            setOpenId={setOpenId}
          />
          <Dropdown
            id="y-axis"
            label="Y axis"
            value={selected[1] ?? null}
            placeholder="Select"
            options={manifestationOptions}
            onSelect={value => setAxis(1, value)}
            openId={openId}
            setOpenId={setOpenId}
          />
        </>
      ) : (
        <Dropdown
          id="manifestation"
          label="Manifestation"
          value={inputs.Manifestations?.Age_of_Onset_of ?? null}
          placeholder="All"
          options={[{ value: null, label: 'All manifestations' }, ...manifestationOptions]}
          onSelect={value =>
            setInputs(prev => ({
              ...prev,
              Manifestations: { Age_of_Onset_of: value },
            }))
          }
          openId={openId}
          setOpenId={setOpenId}
        />
      )}

      <Dropdown
        id="sex"
        label="Sex"
        value={inputs.Selectors?.Sex ?? null}
        placeholder="All"
        options={[
          { value: null, label: 'All' },
          ...SEXES.map(s => ({ value: s, label: s })),
        ]}
        onSelect={value => onInputChange('Selectors', 'Sex', value)}
        openId={openId}
        setOpenId={setOpenId}
      />

      <Dropdown
        id="severity"
        label="Severity"
        value={inputs.Selectors?.Severity_Score ?? null}
        placeholder="All"
        options={[
          { value: null, label: 'All' },
          ...SEVERITIES.map(s => ({ value: s, label: `Score ${s}` })),
        ]}
        onSelect={value => onInputChange('Selectors', 'Severity_Score', value)}
        openId={openId}
        setOpenId={setOpenId}
      />
    </div>
  );
}
