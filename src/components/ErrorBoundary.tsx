import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Cadastral ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h2 className="text-lg font-semibold text-[#0F172A]">Workspace Recovery Required</h2>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              We encountered an error while syncing workspace data. Your underlying portfolio records
              remain safe.
            </p>
            <div className="mt-4 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-xs font-mono text-[#DC2626] overflow-x-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-md transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
