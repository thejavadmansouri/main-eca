'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import type { StudioViewer3DProps } from './StudioViewer3D';

export type { StudioViewer3DProps };

export const StudioViewer3DLazy = dynamic<StudioViewer3DProps>(
  () => import('./StudioViewer3D'),
  {
    ssr: false,
    loading: () => (
      <div
        dir="rtl"
        data-testid="studio-viewer-3d-loading"
        className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400"
      >
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-700 border-t-sky-500" />
        <span>در حال بارگذاری موتور سه‌بعدی (Three.js)...</span>
      </div>
    ),
  },
);

export default StudioViewer3DLazy;
