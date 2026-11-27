// What the app shows while it is waiting for the registry, or when it could not
// get it.
//
// The backend sleeps when idle on its current hosting, so the first request can
// take most of a minute. The old app handled this with a modal on first visit
// telling everyone to be patient, which fired whether or not the wait happened
// and could not be shown again when it did. Saying it here, only once the wait
// is actually long, puts the explanation where the person is already looking.

import { Link } from 'react-router-dom';

export default function RegistryLoading({ loading, slow, error, onRetry }) {
  if (error) {
    return (
      <div className="state">
        <h1 className="state__title">The registry could not be loaded</h1>
        <p className="state__body">{error.message}</p>
        <p className="state__body state__body--muted">
          The calculator does not need the registry and still works.
        </p>
        <div className="state__actions">
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Try again
          </button>
          <Link className="btn btn--ghost" to="/calculator">
            Go to the calculator
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="state" role="status" aria-live="polite">
      <div className="state__spinner" aria-hidden="true" />
      <h1 className="state__title">Loading the registry</h1>
      {slow ? (
        <p className="state__body">
          The server sleeps when it has not been used for a while, so the first
          request can take up to a minute to wake it. Everything is quick after
          this.
        </p>
      ) : (
        <p className="state__body state__body--muted">One moment.</p>
      )}
      {loading ? null : (
        <button type="button" className="btn btn--ghost btn--sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
