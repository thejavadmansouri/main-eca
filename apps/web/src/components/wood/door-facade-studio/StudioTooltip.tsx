'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface CadTipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: React.ReactNode;
  className?: string;
}

interface TipCoords {
  top: number;
  left: number;
  resolvedSide: 'top' | 'bottom' | 'left' | 'right';
}

export function CadTip({
  label,
  shortcut,
  side = 'bottom',
  children,
  className,
}: CadTipProps): React.JSX.Element {
  const anchorRef = React.useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<TipCoords | null>(null);

  const computeCoords = React.useCallback((): TipCoords | null => {
    const el = anchorRef.current;
    if (!el || typeof window === 'undefined') return null;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;

    let resolvedSide = side;
    if (side === 'bottom' && rect.bottom > vh - 36 && rect.top > 36) {
      resolvedSide = 'top';
    } else if (side === 'top' && rect.top < 36 && rect.bottom < vh - 36) {
      resolvedSide = 'bottom';
    }

    if (resolvedSide === 'top') {
      return {
        top: Math.max(8, rect.top - 6),
        left: Math.min(vw - 12, Math.max(12, rect.left + rect.width / 2)),
        resolvedSide,
      };
    }
    if (resolvedSide === 'bottom') {
      return {
        top: Math.min(vh - 8, rect.bottom + 6),
        left: Math.min(vw - 12, Math.max(12, rect.left + rect.width / 2)),
        resolvedSide,
      };
    }
    if (resolvedSide === 'left') {
      return {
        top: Math.min(vh - 12, Math.max(12, rect.top + rect.height / 2)),
        left: Math.max(8, rect.left - 6),
        resolvedSide,
      };
    }
    return {
      top: Math.min(vh - 12, Math.max(12, rect.top + rect.height / 2)),
      left: Math.min(vw - 8, rect.right + 6),
      resolvedSide,
    };
  }, [side]);

  const show = React.useCallback(() => {
    const next = computeCoords();
    if (next) setCoords(next);
    setOpen(true);
  }, [computeCoords]);

  const hide = React.useCallback(() => {
    setOpen(false);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => {
      const next = computeCoords();
      if (next) setCoords(next);
    };
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, computeCoords]);

  const transformStyle =
    coords?.resolvedSide === 'top'
      ? 'translate(-50%, -100%)'
      : coords?.resolvedSide === 'bottom'
        ? 'translate(-50%, 0)'
        : coords?.resolvedSide === 'left'
          ? 'translate(-100%, -50%)'
          : 'translate(0, -50%)';

  return (
    <>
      <span
        ref={anchorRef}
        className={cn('inline-flex shrink-0 items-center', className)}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onMouseDown={hide}
      >
        {children}
      </span>
      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            dir="rtl"
            data-testid="cad-hover-tooltip"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              transform: transformStyle,
            }}
            className="pointer-events-none fixed z-[160] flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-[#4a4d55] bg-[#141517]/95 px-2 py-0.5 text-[9.5px] font-medium text-[#f3f4f6] shadow-2xl"
          >
            <span>{label}</span>
            {shortcut && (
              <kbd className="rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1 font-mono text-[8.5px] text-[#9fa5b0]">
                {shortcut}
              </kbd>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
