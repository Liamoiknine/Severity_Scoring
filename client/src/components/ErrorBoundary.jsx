// Keeps one failing region from blanking the page.
//
// The charts are the most intricate part of the app and the only part that
// reaches outside React to drive the DOM directly, so a mistake there throws
// during a commit and React unmounts the whole tree. Losing the filters and the
// table because a chart could not draw is a bad trade in a tool people use to
// read data; this contains the damage to the chart itself.

import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Still worth the console: this is a bug, not an expected state.
    console.error('Chart failed to render', error, info);
  }

  componentDidUpdate(previous) {
    // A new view or a new filter is a fresh attempt. Without this, one failure
    // would leave the region permanently broken for the rest of the session.
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="empty">
          <p className="empty__title">{this.props.title ?? 'This chart could not be drawn.'}</p>
          <p className="empty__body">
            The rest of the page still works. Changing the view or the filters
            will try again.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
