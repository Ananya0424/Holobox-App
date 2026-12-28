import { Component, type ReactNode } from 'react';

/** If a screen ever breaks in front of a client, it comes back by itself where it left off. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    setTimeout(() => location.reload(), 3000);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <p className="grid h-dvh place-items-center text-lg text-muted">One moment, restarting…</p>;
  }
}
