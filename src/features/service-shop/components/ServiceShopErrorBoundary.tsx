"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

export class ServiceShopErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("Service shop feature failed", error, info); }
  render() { return this.state.failed ? <div className="flex h-full flex-col items-center justify-center gap-3">{this.props.fallback}<button className="min-h-11 rounded-xl border border-border bg-surface px-4 text-sm font-bold" onClick={() => this.setState({ failed: false })} type="button">다시 시도</button></div> : this.props.children; }
}
