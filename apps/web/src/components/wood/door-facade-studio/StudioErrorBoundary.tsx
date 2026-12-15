'use client';

import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export interface StudioErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  fallbackClassName?: string;
  onReset?: () => void;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class StudioErrorBoundary extends React.Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  constructor(props: StudioErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): StudioErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('[StudioErrorBoundary]', error, errorInfo);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title ?? 'خطا در بارگذاری استودیو / نمای سه‌بعدی';
    const message =
      this.state.error?.message?.trim() ||
      'خطای غیرمنتظره‌ای هنگام رندر استودیو رخ داد. می‌توانید نمای استودیو را بازنشانی کنید.';

    return (
      <div
        role="alert"
        dir="rtl"
        data-testid="studio-error-boundary"
        className={`flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-rose-500/40 bg-rose-950/20 p-6 text-center text-slate-100 ${this.props.fallbackClassName ?? ''}`}
      >
        <div className="flex size-11 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-400">
          <AlertTriangle className="size-5" />
        </div>
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-semibold text-rose-200">{title}</h3>
          <p className="text-xs text-slate-300 leading-relaxed break-words">{message}</p>
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-600/80 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
        >
          <RotateCcw className="size-3.5" />
          <span>تلاش مجدد و بازنشانی استودیو</span>
        </button>
      </div>
    );
  }
}
