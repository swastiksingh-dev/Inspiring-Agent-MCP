import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button.js';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Screen failed to render', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl p-8" role="alert">
        <div className="rounded-card border border-danger/30 bg-danger/5 p-6 text-center">
          <AlertTriangle className="mx-auto text-danger" size={32} />
          <h1 tabIndex={-1} className="mt-4 font-mono text-lg font-semibold text-text outline-none">This screen could not load</h1>
          <p className="mt-2 text-sm text-muted">{this.state.error.message}</p>
          <Button className="mt-5" variant="secondary" onClick={() => this.setState({ error: null })}>
            <RefreshCw size={14} /> Try again
          </Button>
        </div>
      </div>
    );
  }
}
