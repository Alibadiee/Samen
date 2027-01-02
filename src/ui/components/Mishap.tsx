import { Component, type ReactNode } from 'react';

/** When a screen breaks, the rest of the app stays and there is a way on. Every answer so far is already saved. */
export class Mishap extends Component<{ /** Another screen starts afresh. */ at: unknown; onHome: () => void; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  override componentDidUpdate(before: { at: unknown }) {
    if (before.at !== this.props.at && this.state.broken) this.setState({ broken: false });
  }

  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <section className="card stack center" role="alert">
        <h1>Something went wrong here</h1>
        <p>Your answers are saved. Try this screen again, or go back to the start.</p>
        <div className="row">
          <button type="button" onClick={this.props.onHome}>
            To the start
          </button>
          <button type="button" className="primary" onClick={() => this.setState({ broken: false })}>
            Try again
          </button>
        </div>
      </section>
    );
  }
}
