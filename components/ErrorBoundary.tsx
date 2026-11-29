
import React, { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let errorMessage = "An unexpected error occurred.";
      let details = "";

      try {
        if (this.state.error) {
          const parsed = JSON.parse(this.state.error.message);
          if (parsed.error && parsed.operationType) {
            errorMessage = `Firestore ${parsed.operationType} error.`;
            details = parsed.error;
          }
        }
      } catch (e) {
        errorMessage = this.state.error?.message || errorMessage;
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-[3rem] p-12 shadow-2xl max-w-lg w-full text-center border border-slate-100">
            <div className="text-6xl mb-6">🛰️</div>
            <h1 className="text-3xl font-black text-slate-800 tracking-tight mb-4">Signal Lost</h1>
            <p className="text-slate-500 font-medium mb-8">
              {errorMessage}
            </p>
            {details && (
              <div className="bg-slate-50 p-4 rounded-xl text-left mb-8 overflow-auto max-h-40">
                <code className="text-xs text-slate-400 break-all">{details}</code>
              </div>
            )}
            <button
              onClick={() => window.location.reload()}
              className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-lg shadow-xl hover:bg-black transition-all active:scale-[0.98]"
            >
              Reconnect to Wandererlust
            </button>
            <p className="mt-6 text-[10px] font-black text-slate-300 uppercase tracking-widest">Wandererlust Engine Error Reporting</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
