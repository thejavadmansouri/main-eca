import type { PolyarcGeom } from '@warehouse-os/wood-engine';

// Validate all four corners before replacing any edges. Works in either winding.
export function rectangleLimit(g: PolyarcGeom) {
  if (!g.closed || g.nodes.length !== 4 || g.segments.length !== 4 ||
      g.segments.some(s => s.bulge !== 0)) return 0;
  const edges = g.nodes.map((p,i) => {
    const q = g.nodes[(i+1)%4]!;
    return [q.xMm-p.xMm, q.yMm-p.yMm] as const;
  });
  const lengths = edges.map(([x,y]) => Math.hypot(x,y));
  if (lengths.some(n => !Number.isFinite(n) || n < 0.01)) return 0;
  for (let i=0;i<4;i++) {
    const [x,y] = edges[i]!;
    const [u,v] = edges[(i+1)%4]!;
    if (Math.abs(x*u+y*v) > 1e-8*lengths[i]!*lengths[(i+1)%4]!) return 0;
  }
  return Math.min(...lengths)/2;
}

export function roundRectangle(g: PolyarcGeom, radius: number): PolyarcGeom | null {
  if (!(radius > 0 && radius < rectangleLimit(g))) return null;
  const nodes: PolyarcGeom['nodes'] = [];
  const segments: PolyarcGeom['segments'] = [];
  g.nodes.forEach((p,i) => {
    const toward = (j:number) => {
      const q = g.nodes[j%4]!;
      const dx=q.xMm-p.xMm, dy=q.yMm-p.yMm;
      const scale=radius/Math.hypot(dx,dy);
      return {xMm:p.xMm+dx*scale,yMm:p.yMm+dy*scale};
    };
    const a=toward(i+3), b=toward(i+1);
    const cross=(a.xMm-p.xMm)*(b.yMm-p.yMm)-(a.yMm-p.yMm)*(b.xMm-p.xMm);
    nodes.push(a,b);
    segments.push({bulge:Math.sign(cross)*Math.tan(Math.PI/8)}, {bulge:0});
  });
  return {...g,nodes,segments};
}
