import type * as React from 'react';

/**
 * Shared monochrome neutral-charcoal AutoCAD / Photoshop / 3D-CAD palette
 * for the Kardo Door & Facade Studio.
 * Disciplined single primary accent (#2f7fe0 / #5ca7f8) with semantic colors
 * reserved strictly for engineering DFM signals and actual material RAL swatches.
 */
export const CAD_CSS_VARS = {
  '--background': '#18191c',
  // Keep the admin preview's generic aside rules on the CAD palette.
  '--sidebar': 'var(--background)',
  '--sidebar-border': 'var(--separator)',
  '--foreground': '#e8e9ec',
  '--card': '#28292d',
  '--card-foreground': '#e8e9ec',
  '--popover': '#242529',
  '--popover-foreground': '#e8e9ec',
  '--secondary': '#303237',
  '--secondary-foreground': '#e8e9ec',
  '--muted': '#303237',
  '--muted-foreground': '#b2b5bd',
  '--accent': '#3b3e46',
  '--accent-foreground': '#ffffff',
  '--border': '#3c3e45',
  '--input': '#4a4d55',
  '--separator': '#141517',
  '--separator-strong': '#4a4d55',
  '--primary': '#2f7fe0',
  '--primary-foreground': '#ffffff',
  '--ring': '#2f7fe0',
} as React.CSSProperties;

export const CAD_THEME = {
  shellBg: 'bg-[#18191c] text-[#e8e9ec]',
  sidePanel: 'bg-background text-foreground border-[#141517] [color-scheme:dark]',
  ribbonBg: 'bg-[#303237] border-[#141517] text-[#e8e9ec]',
  optionBarBg: 'bg-[#28292d] border-[#141517] text-[#e8e9ec]',
  panelBg: 'bg-[#28292d] border-[#141517] text-[#e8e9ec]',
  panelHeaderBg: 'bg-[#36383e] border-[#141517] text-[#e8e9ec]',
  cardBg: 'bg-[#232428] border-[#3c3e45] text-[#e8e9ec]',
  inputBg:
    'bg-[#1d1e21] border-[#4a4d55] text-[#f3f4f6] placeholder:text-[#7d818b] focus:border-[#2f7fe0]',
  toolBtnIdle:
    'border-transparent bg-transparent text-[#b2b5bd] hover:bg-[#3d4047] hover:text-white',
  toolBtnActive: 'border-[#2f7fe0] bg-[#114c86] text-white shadow-xs',
  pillIdle:
    'border-[#4a4d55] bg-[#36383e] text-[#d4d6dc] hover:bg-[#43464e] hover:text-white',
  pillActive: 'border-[#2f7fe0] bg-[#114c86] text-white font-semibold shadow-xs',
  primaryCta:
    'border-[#2f7fe0] bg-[#1f6fd0] text-white font-semibold hover:bg-[#297ee6]',
  canvasSurface: '#18191c',
  canvasGridMinor: '#212327',
  canvasGridMajor: '#2a2d33',
  canvasStrokeMain: '#e8e9ec',
  canvasStrokeAccent: '#5ca7f8',
  canvasStrokeWarn: '#d89b38',
  canvasStrokeDanger: '#dc5b5b',
  canvasStrokeOk: '#5bb872',
  textPrimary: 'text-[#e8e9ec]',
  textSecondary: 'text-[#b2b5bd]',
  textMuted: 'text-[#7d818b]',
} as const;
