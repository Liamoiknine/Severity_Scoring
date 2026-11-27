// Fetches the registry once and hands it to the whole app.
//
// The payload is about 10 kB gzipped, so there is no reason to go back to the
// server when a filter changes. One request on mount, then everything is local
// and instant.
//
// The backend sleeps when idle on its current hosting, and the first request
// after that can take the better part of a minute. Rather than hide that behind
// a spinner that looks broken, the context exposes `slow` once the wait passes
// the point where a person starts to wonder, so the UI can say what is
// happening.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { fetchRegistry } from '../services/api';
import { buildAlleleIndex, normalizeRegistry } from './registry';

const RegistryContext = createContext(null);

const SLOW_AFTER_MS = 2500;

export function RegistryProvider({ children }) {
  const [state, setState] = useState({
    patients: null,
    error: null,
    loading: true,
    slow: false,
  });
  // Bumping this re-runs the effect, which is how retry works.
  const [attempt, setAttempt] = useState(0);
  const slowTimer = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null, slow: false }));

    slowTimer.current = window.setTimeout(() => {
      if (!cancelled) setState((prev) => (prev.loading ? { ...prev, slow: true } : prev));
    }, SLOW_AFTER_MS);

    fetchRegistry()
      .then((raw) => {
        if (cancelled) return;
        setState({
          patients: normalizeRegistry(raw),
          error: null,
          loading: false,
          slow: false,
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setState({ patients: null, error, loading: false, slow: false });
      });

    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer.current);
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo(() => {
    const patients = state.patients ?? [];
    return {
      ...state,
      patients,
      ready: state.patients != null,
      alleleIndex: state.patients ? buildAlleleIndex(patients) : [],
      byId: new Map(patients.map((p) => [p.id, p])),
      retry,
    };
  }, [state, retry]);

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useRegistry() {
  const value = useContext(RegistryContext);
  if (!value) throw new Error('useRegistry must be used inside a RegistryProvider');
  return value;
}
