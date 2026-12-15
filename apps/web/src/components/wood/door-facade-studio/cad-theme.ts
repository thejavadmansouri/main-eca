import type * as React from 'react';

/**
 * Shared neutral-gray AutoCAD / Photoshop CAD palette for the Door & Facade Studio.
 * Designed for crisp readability on neutral charcoal gray surfaces with high-contrast labels.
 */
export const CAD_CSS_VARS = {
  '--background': '#1c1e22',
  '--foreground': '#f3f4f6',
  '--card': '#2a2d34',
  '--card-foreground': '#f3f4f6',
  '--popover': '#24262b',
  '--popover-foreground': '#f3f4f6',
  '--secondary': '#32363f',
  '--secondary-foreground': '#f3f4f6',
  '--muted': '#32363f',
  '--muted-foreground': '#c4c9d4',
  '--accent': '#383c46',
  '--accent-foreground': '#ffffff',
  '--border': '#40444e',
  '--input': '#454a54',
  '--separator': '#3a3d45',
  '--separator-strong': '#4b505c',
  '--primary': '#38bdf8',
  '--primary-foreground': '#0f172a',
  '--ring': '#38bdf8',
} as React.CSSProperties;

export const CAD_THEME = {
  shellBg: 'bg-[#1e1f23] text-[#f3f4f6]',
  ribbonBg: 'bg-[#25272c] border-[#3a3d45] text-[#f3f4f6]',
  optionBarBg: 'bg-[#2a2d33] border-[#3d414a] text-[#e5e7eb]',
  panelBg: 'bg-[#24262b] border-[#3a3d45] text-[#f3f4f6]',
  cardBg: 'bg-[#2c2f36] border-[#40444e] text-[#f3f4f6]',
  inputBg: 'bg-[#1c1e22] border-[#454a54] text-[#f9fafb] placeholder:text-[#8b929e] focus:border-[#38bdf8]',
  toolBtnIdle: 'border-transparent bg-transparent text-[#c8cdd6] hover:bg-[#343841] hover:text-white',
  toolBtnActive: 'border-[#38bdf8]/60 bg-[#0284c7]/25 text-[#7dd3fc] shadow-xs',
  pillIdle: 'border-[#40444e] bg-[#2e3138] text-[#d1d5db] hover:bg-[#383c45] hover:text-white',
  pillActive: 'border-[#38bdf8] bg-[#0284c7] text-white font-semibold shadow-xs',
  canvasSurface: '#1c1e22',
  canvasGridMinor: '#262930',
  canvasGridMajor: '#31353f',
  canvasStrokeMain: '#e5e7eb',
  canvasStrokeAccent: '#38bdf8',
  canvasStrokeWarn: '#fbbf24',
  canvasStrokeDanger: '#fb7185',
  canvasStrokeOk: '#34d399',
  textPrimary: 'text-[#f3f4f6]',
  textSecondary: 'text-[#c4c9d4]',
  textMuted: 'text-[#9ca3af]',
} as const;
