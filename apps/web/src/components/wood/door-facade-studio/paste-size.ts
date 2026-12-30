export function pasteSize(
  { widthMm, heightMm }: { widthMm: number; heightMm: number },
  hostW: number,
  hostH: number,
  fit: boolean,
) {
  if (![widthMm, heightMm, hostW, hostH].every(n => Number.isFinite(n) && n > 0)) return null;
  if (!fit) return { widthMm, heightMm };
  const scale = Math.min(1, hostW / widthMm, hostH / heightMm);
  return {
    widthMm: Math.min(hostW, widthMm * scale),
    heightMm: Math.min(hostH, heightMm * scale),
  };
}
