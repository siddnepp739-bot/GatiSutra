import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("GatiSutra render crash:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0F172A] p-6 text-white">
          <div className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#10B981]">
              GatiSutra Runtime Guard
            </div>
            <h1 className="mt-1 text-lg font-bold">
              Application failed to render
            </h1>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-black/60 p-3 text-xs text-rose-300">
              {this.state.error.message}
              {"\n"}
              {this.state.error.stack}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-extrabold text-slate-950"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}