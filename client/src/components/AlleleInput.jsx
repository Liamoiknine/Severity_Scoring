// A variant field that knows what is in the registry.
//
// The old field was a blank box. There are 183 distinct notations in the
// registry and none of them were offered, so entering a variant meant knowing
// the exact spelling in advance and finding out it was wrong only after
// submitting. This suggests as you type, says how many patients carry each
// option, and accepts anything typed anyway -- the list is a help, not a gate,
// because a researcher's variant may well not be in this registry.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { searchAlleles } from '../data/registry';

export default function AlleleInput({
  label,
  value,
  onChange,
  alleleIndex,
  placeholder,
  describedBy,
}) {
  const inputId = useId();
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const wrapperRef = useRef(null);

  const suggestions = useMemo(
    () => searchAlleles(alleleIndex, value, 7),
    [alleleIndex, value],
  );

  // An exact match is not worth suggesting -- the user has already typed it.
  const visible = useMemo(
    () =>
      suggestions.filter(
        (entry) => entry.notation.toLowerCase() !== value.trim().toLowerCase(),
      ),
    [suggestions, value],
  );

  useEffect(() => setHighlighted(-1), [value]);

  // Close when focus or a click goes elsewhere, so the list cannot be left
  // hanging over the rest of the form.
  useEffect(() => {
    function onPointerDown(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const showList = open && visible.length > 0;

  function choose(entry) {
    onChange(entry.notation);
    setOpen(false);
    setHighlighted(-1);
  }

  function onKeyDown(event) {
    if (!showList) {
      if (event.key === 'ArrowDown') setOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlighted((index) => (index + 1) % visible.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((index) => (index <= 0 ? visible.length - 1 : index - 1));
    } else if (event.key === 'Enter' && highlighted >= 0) {
      // Only swallow Enter when a suggestion is actually highlighted, so
      // Enter still submits the form in the ordinary case.
      event.preventDefault();
      choose(visible[highlighted]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setHighlighted(-1);
    }
  }

  return (
    <div className="field allele-field" ref={wrapperRef}>
      <label className="field__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        id={inputId}
        className="input mono"
        type="text"
        autoComplete="off"
        spellCheck="false"
        autoCapitalize="off"
        value={value}
        placeholder={placeholder}
        aria-describedby={describedBy}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={
          highlighted >= 0 ? `${listId}-${highlighted}` : undefined
        }
        role="combobox"
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />

      {showList ? (
        <ul className="allele-field__list" id={listId} role="listbox">
          {visible.map((entry, index) => (
            <li
              key={entry.notation}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
              className={`allele-field__option${
                index === highlighted ? ' is-highlighted' : ''
              }`}
              // pointerdown rather than click: the input's blur would close the
              // list before a click ever landed.
              onPointerDown={(event) => {
                event.preventDefault();
                choose(entry);
              }}
              onMouseEnter={() => setHighlighted(index)}
            >
              <span className="mono allele-field__notation">{entry.notation}</span>
              <span className="allele-field__meta">
                {entry.consequence ? `${entry.consequence} · ` : ''}
                {entry.patients} {entry.patients === 1 ? 'patient' : 'patients'}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
