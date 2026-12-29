"use client";

import React from "react";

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
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected UI error occurred.",
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-2xl px-6 py-20">
          <div className="border border-[#D94E1F] bg-[#FFFFFF] p-6">
            <p className="font-mono text-[11px] font-semibold uppercase text-[#D94E1F]">
              Interface recovery
            </p>
            <h1 className="mt-1 text-xl font-bold text-[#141413]">
              Something interrupted the workspace.
            </h1>
            <p className="mt-2 text-sm text-[#52504A]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 border border-[#141413] bg-[#141413] px-4 py-2 text-xs font-semibold text-[#F7F5F0]"
            >
              Reload ForkTest
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
