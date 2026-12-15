import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
};

class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SPA error boundary caught:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.assign('/');
  };

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5] px-6 py-16">
        <div className="max-w-md text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700/70">
            Something went wrong
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-emerald-950">
            This page hit an unexpected error
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-emerald-900/60">
            You can retry this view or head back to the homepage. If it keeps happening, WhatsApp us
            and we will sort it out.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-emerald-900/10 bg-white"
              onClick={this.handleRetry}
            >
              Try again
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={this.handleReload}
            >
              Go home
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
