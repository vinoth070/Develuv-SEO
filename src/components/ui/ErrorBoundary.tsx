import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Module ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div
          role="alert"
          className="rounded-md border border-[#eeeff2]/15 bg-[#252326] p-6 text-[#eeeff2]"
        >
          <h3 className="font-display text-base font-medium">
            {this.props.title || 'Something went wrong'}
          </h3>
          <p className="mt-1.5 text-sm text-[#9a9ba7]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 rounded-md border border-[#eeeff2]/20 bg-[#191719] px-4 py-2 text-xs font-medium text-[#eeeff2] transition-colors hover:border-[#eeeff2]/45 hover:bg-[#2d2a2e]"
          >
            Retry module
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
