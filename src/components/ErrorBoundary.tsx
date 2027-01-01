import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.includes('Quota exceeded')) {
        friendly =
          'Daily database quota has been reached. Quota resets daily at midnight Pacific Time.';
      } else if (friendly.startsWith('{') && friendly.includes('"operationType"')) {
        try {
          const parsed = JSON.parse(friendly) as { error?: string; operationType?: string; path?: string };
          friendly = `Database request failed (${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'record'}): ${parsed.error ?? 'permission error'}`;
        } catch {
          // Leave raw message if JSON parsing fails.
        }
      }

      return (
        <div className="min-h-[100dvh] bg-[#fefdf6] dark:bg-slate-950 flex items-center justify-center p-6 pt-safe pb-safe">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-6">
            <h1 className="text-lg font-semibold text-gray-900 dark:text-slate-100">Something went wrong</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-400 leading-relaxed break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-5 min-h-[44px] px-4 py-2 text-sm font-medium text-yellow-950 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400/70 dark:text-yellow-950 dark:bg-yellow-300 dark:hover:bg-yellow-200 dark:border-yellow-300/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
