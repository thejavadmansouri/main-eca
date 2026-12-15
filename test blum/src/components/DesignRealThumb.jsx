import React from 'react';
import { resolveHex } from '../utils/materialsConfig';

function getGlassStyle(tint) {
  if (tint === 'bronze') return { fill: '#926c4c', opacity: 0.58, isFluted: false };
  if (tint === 'smoked') return { fill: '#475569', opacity: 0.64, isFluted: false };
  if (tint === 'clear') return { fill: '#94a3b8', opacity: 0.42, isFluted: false };
  if (tint === 'fluted') return { fill: '#94a3b8', opacity: 0.5, isFluted: true };
  return { fill: '#64748b', opacity: 0.55, isFluted: false };
}

function renderLedLine(x1, y1, x2, y2, key) {
  return (
    <g key={key}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f59e0b" strokeOpacity={0.48} strokeWidth={2.6} strokeLinecap="round" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fde047" strokeWidth={1.25} strokeLinecap="round" />
    </g>
  );
}

function renderCrownMolding(cx, cy, cw, color, keyPrefix = 'cr') {
  return (
    <g key={`${keyPrefix}_crown`}>
      <rect x={cx - 1.2} y={cy - 2.4} width={cw + 2.4} height={2.4} fill={color} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.5} />
      <rect x={cx - 3.2} y={cy - 5.2} width={cw + 6.4} height={3} rx={0.6} fill={color} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={0.6} />
      <line x1={cx - 2.5} y1={cy - 4.7} x2={cx + cw + 2.5} y2={cy - 4.7} stroke="#ffffff" strokeOpacity={0.28} strokeWidth={0.65} />
    </g>
  );
}

function renderArchValance(ax, ay, aw, ah, archMode, frameColor, keyPrefix = 'ar') {
  if (!archMode) return null;
  const h = Math.max(7, ah);
  if (archMode === 'double' && aw >= 22) {
    const mid = ax + aw / 2;
    const hw = aw / 2;
    return (
      <g key={`${keyPrefix}_darch`}>
        <path
          d={`M ${ax} ${ay} L ${mid} ${ay} L ${mid} ${ay + h} Q ${ax + hw / 2} ${ay + 2.2} ${ax} ${ay + h} Z`}
          fill={frameColor}
        />
        <path
          d={`M ${mid} ${ay} L ${ax + aw} ${ay} L ${ax + aw} ${ay + h} Q ${mid + hw / 2} ${ay + 2.2} ${mid} ${ay + h} Z`}
          fill={frameColor}
        />
        <rect x={mid - 1} y={ay + 1} width={2} height={h} fill={frameColor} />
      </g>
    );
  }
  if (archMode === 'scalloped' && aw >= 18) {
    const lobes = Math.max(3, Math.min(5, Math.floor(aw / 14)));
    const lw = aw / lobes;
    let d = `M ${ax} ${ay} L ${ax + aw} ${ay} L ${ax + aw} ${ay + h * 0.55}`;
    for (let i = lobes - 1; i >= 0; i--) {
      const sx = ax + i * lw;
      d += ` Q ${sx + lw / 2} ${ay + h} ${sx} ${ay + h * 0.55}`;
    }
    d += ' Z';
    return <path key={`${keyPrefix}_scarch`} d={d} fill={frameColor} />;
  }
  return (
    <path
      key={`${keyPrefix}_sarch`}
      d={`M ${ax} ${ay} L ${ax + aw} ${ay} L ${ax + aw} ${ay + h} Q ${ax + aw / 2} ${ay + 1.8} ${ax} ${ay + h} Z`}
      fill={frameColor}
    />
  );
}

function renderGlassPane(gx, gy, gw, gh, panes, tint, frameColor, keyPrefix = 'gp') {
  const gs = getGlassStyle(tint);
  const frameCol = frameColor || '#1e293b';
  const els = [
    <rect
      key={`${keyPrefix}_bg`}
      x={gx}
      y={gy}
      width={Math.max(4, gw)}
      height={Math.max(4, gh)}
      rx={1}
      fill={gs.fill}
      fillOpacity={gs.opacity}
      stroke={frameCol}
      strokeWidth={1.5}
    />,
  ];
  if (gs.isFluted && gw > 6) {
    for (let fx = gx + 3; fx < gx + gw - 2; fx += 3.2) {
      els.push(
        <line
          key={`${keyPrefix}_fl_${fx}`}
          x1={fx}
          y1={gy + 1.2}
          x2={fx}
          y2={gy + gh - 1.2}
          stroke="#e2e8f0"
          strokeOpacity={0.34}
          strokeWidth={0.85}
        />
      );
    }
  } else if (gw > 6 && gh > 6) {
    els.push(
      <line
        key={`${keyPrefix}_sh1`}
        x1={gx + 2.5}
        y1={gy + 3}
        x2={gx + Math.min(gw - 2.5, gh * 0.65)}
        y2={gy + Math.min(gh - 3, gw * 0.85)}
        stroke="#f8fafc"
        strokeOpacity={0.38}
        strokeWidth={1.2}
      />
    );
  }
  if (panes === 4) {
    els.push(
      <line key={`${keyPrefix}_m4v`} x1={gx + gw / 2} y1={gy} x2={gx + gw / 2} y2={gy + gh} stroke={frameCol} strokeWidth={1.1} />,
      <line key={`${keyPrefix}_m4h`} x1={gx} y1={gy + gh / 2} x2={gx + gw} y2={gy + gh / 2} stroke={frameCol} strokeWidth={1.1} />
    );
  } else if (panes === 6) {
    els.push(
      <line key={`${keyPrefix}_m6v`} x1={gx + gw / 2} y1={gy} x2={gx + gw / 2} y2={gy + gh} stroke={frameCol} strokeWidth={1.1} />,
      <line key={`${keyPrefix}_m6h1`} x1={gx} y1={gy + gh / 3} x2={gx + gw} y2={gy + gh / 3} stroke={frameCol} strokeWidth={1.05} />,
      <line key={`${keyPrefix}_m6h2`} x1={gx} y1={gy + (gh * 2) / 3} x2={gx + gw} y2={gy + (gh * 2) / 3} stroke={frameCol} strokeWidth={1.05} />
    );
  }
  return <g key={`${keyPrefix}_g`}>{els}</g>;
}

function renderStemwareRack(rx, ry, rw, keyPrefix = 'st') {
  const count = Math.max(2, Math.min(4, Math.floor(rw / 8)));
  return (
    <g key={`${keyPrefix}_stem`}>
      <line x1={rx} y1={ry} x2={rx + rw} y2={ry} stroke="#0f172a" strokeWidth={1.6} />
      {Array.from({ length: count }).map((_, gi) => {
        const gx = rx + ((gi + 0.5) / count) * rw;
        return (
          <g key={`${keyPrefix}_g_${gi}`}>
            <line x1={gx - 2} y1={ry + 1} x2={gx + 2} y2={ry + 1} stroke="#cbd5e1" strokeWidth={0.9} />
            <line x1={gx} y1={ry + 1} x2={gx} y2={ry + 4.8} stroke="#e2e8f0" strokeWidth={0.85} />
            <path d={`M ${gx - 2.3} ${ry + 7.4} Q ${gx} ${ry + 4.2} ${gx + 2.3} ${ry + 7.4} Z`} fill="#e2e8f0" fillOpacity={0.72} />
          </g>
        );
      })}
    </g>
  );
}

function renderWineRack(rx, ry, rw, rh, woodHex, keyPrefix = 'wr') {
  const cols = Math.max(2, Math.min(4, Math.floor(rw / 7)));
  const rows = Math.max(2, Math.min(3, Math.floor(rh / 7)));
  const cw = rw / cols;
  const ch = rh / rows;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = rx + c * cw + cw / 2;
      const cy = ry + r * ch + ch / 2;
      const rad = Math.max(1.3, Math.min(cw, ch) * 0.28);
      cells.push(
        <g key={`${keyPrefix}_b_${r}_${c}`}>
          <circle cx={cx} cy={cy} r={rad} fill="#451a03" stroke="#d97706" strokeOpacity={0.5} strokeWidth={0.5} />
          <circle cx={cx} cy={cy} r={rad * 0.42} fill="#f59e0b" fillOpacity={0.75} />
        </g>
      );
    }
  }
  return (
    <g key={`${keyPrefix}_wine`}>
      <rect x={rx} y={ry} width={rw} height={rh} rx={1} fill="#18120e" stroke={woodHex} strokeWidth={0.9} />
      <line x1={rx} y1={ry} x2={rx + rw} y2={ry + rh} stroke={woodHex} strokeOpacity={0.7} strokeWidth={0.85} />
      <line x1={rx + rw} y1={ry} x2={rx} y2={ry + rh} stroke={woodHex} strokeOpacity={0.7} strokeWidth={0.85} />
      {cells}
    </g>
  );
}

function renderOpenDisplayBay(bx, by, bw, bh, shelfColor, hasLed, keyPrefix = 'ob') {
  const shelfCount = bh >= 48 ? 3 : bh >= 24 ? 2 : 1;
  return (
    <g key={`${keyPrefix}_bay`}>
      <rect x={bx} y={by} width={Math.max(4, bw)} height={Math.max(4, bh)} rx={1} fill="#14171f" stroke="#334155" strokeWidth={0.7} />
      {hasLed && renderLedLine(bx + 2, by + 2, bx + bw - 2, by + 2, `${keyPrefix}_led_top`)}
      {Array.from({ length: shelfCount }).map((_, si) => {
        const sy = by + ((si + 1) / (shelfCount + 1)) * bh;
        return (
          <g key={`${keyPrefix}_sh_${si}`}>
            <rect x={bx + 1.2} y={sy - 1.2} width={Math.max(2, bw - 2.4)} height={2.3} fill={shelfColor} />
            {hasLed && renderLedLine(bx + 2.5, sy + 1.8, bx + bw - 2.5, sy + 1.8, `${keyPrefix}_led_${si}`)}
          </g>
        );
      })}
    </g>
  );
}

function renderFireplace(fx, fy, fw, fh, keyPrefix = 'fp') {
  const padX = Math.max(2, fw * 0.08);
  const padY = Math.max(2, fh * 0.12);
  const ix = fx + padX;
  const iy = fy + padY;
  const iw = Math.max(8, fw - padX * 2);
  const ih = Math.max(6, fh - padY * 2);
  const baseY = iy + ih - 2;
  return (
    <g key={`${keyPrefix}_fire`}>
      <rect x={fx} y={fy} width={fw} height={fh} rx={1.5} fill="#020617" stroke="#475569" strokeWidth={1.1} />
      <rect x={ix} y={iy} width={iw} height={ih} rx={1} fill="#0b0f19" />
      <line x1={ix + 2} y1={baseY} x2={ix + iw - 2} y2={baseY} stroke="#dc2626" strokeWidth={2.2} strokeLinecap="round" />
      <path
        d={`M ${ix + iw * 0.16} ${baseY} Q ${ix + iw * 0.28} ${iy + ih * 0.22} ${ix + iw * 0.4} ${baseY} Q ${ix + iw * 0.52} ${iy + ih * 0.1} ${ix + iw * 0.64} ${baseY} Q ${ix + iw * 0.76} ${iy + ih * 0.25} ${ix + iw * 0.86} ${baseY} Z`}
        fill="#f97316"
        fillOpacity={0.9}
      />
      <path
        d={`M ${ix + iw * 0.26} ${baseY} Q ${ix + iw * 0.42} ${iy + ih * 0.36} ${ix + iw * 0.52} ${baseY} Q ${ix + iw * 0.62} ${iy + ih * 0.3} ${ix + iw * 0.74} ${baseY} Z`}
        fill="#fde047"
        fillOpacity={0.92}
      />
    </g>
  );
}

function renderMirrorAbove(cx, bottomY, availW, availH, mirrorType, hasLed, frameColor, keyPrefix = 'mr') {
  if (!mirrorType) return null;
  const mh = Math.max(14, Math.min(availH - 4, 30));
  const mw = Math.max(14, Math.min(availW * 0.68, mirrorType === 'rect' ? availW * 0.78 : mh * 1.12));
  const topY = Math.max(3, bottomY - mh - 3);
  const midY = topY + mh / 2;
  const strokeCol = hasLed ? '#fde047' : (frameColor || '#94a3b8');

  if (mirrorType === 'arch') {
    const r = mw / 2;
    const archH = Math.min(r, mh * 0.48);
    const x0 = cx - mw / 2;
    const x1 = cx + mw / 2;
    const yBottom = topY + mh;
    const d = `M ${x0} ${yBottom} L ${x0} ${topY + archH} Q ${cx} ${topY - archH * 0.3} ${x1} ${topY + archH} L ${x1} ${yBottom} Z`;
    return (
      <g key={`${keyPrefix}_march`}>
        {hasLed && <path d={d} fill="none" stroke="#f59e0b" strokeOpacity={0.45} strokeWidth={3.2} />}
        <path d={d} fill="#cbd5e1" stroke={strokeCol} strokeWidth={hasLed ? 1.5 : 1.2} />
        <line x1={x0 + mw * 0.24} y1={topY + mh * 0.26} x2={x0 + mw * 0.58} y2={topY + mh * 0.72} stroke="#f8fafc" strokeOpacity={0.65} strokeWidth={1.6} />
        <line x1={x0 + mw * 0.44} y1={topY + mh * 0.22} x2={x0 + mw * 0.68} y2={topY + mh * 0.56} stroke="#f8fafc" strokeOpacity={0.4} strokeWidth={1} />
      </g>
    );
  }

  if (mirrorType === 'rect') {
    const x0 = cx - mw / 2;
    return (
      <g key={`${keyPrefix}_mrect`}>
        {hasLed && <rect x={x0 - 1.2} y={topY - 1.2} width={mw + 2.4} height={mh + 2.4} rx={2} fill="none" stroke="#f59e0b" strokeOpacity={0.45} strokeWidth={2.2} />}
        <rect x={x0} y={topY} width={mw} height={mh} rx={1.5} fill="#cbd5e1" stroke={strokeCol} strokeWidth={hasLed ? 1.4 : 1.1} />
        <line x1={x0 + mw * 0.18} y1={topY + 3} x2={x0 + mw * 0.48} y2={topY + mh - 3} stroke="#f8fafc" strokeOpacity={0.65} strokeWidth={1.8} />
        <line x1={x0 + mw * 0.34} y1={topY + 3} x2={x0 + mw * 0.56} y2={topY + mh - 5} stroke="#f8fafc" strokeOpacity={0.4} strokeWidth={1} />
      </g>
    );
  }

  const rad = Math.min(mw, mh) / 2;
  return (
    <g key={`${keyPrefix}_mround`}>
      {hasLed && <circle cx={cx} cy={midY} r={rad + 1.4} fill="none" stroke="#f59e0b" strokeOpacity={0.45} strokeWidth={2.4} />}
      <circle cx={cx} cy={midY} r={rad} fill="#cbd5e1" stroke={strokeCol} strokeWidth={hasLed ? 1.5 : 1.2} />
      <line x1={cx - rad * 0.48} y1={midY - rad * 0.42} x2={cx + rad * 0.22} y2={midY + rad * 0.48} stroke="#f8fafc" strokeOpacity={0.68} strokeWidth={1.7} />
      <line x1={cx - rad * 0.14} y1={midY - rad * 0.55} x2={cx + rad * 0.42} y2={midY + rad * 0.18} stroke="#f8fafc" strokeOpacity={0.42} strokeWidth={1} />
    </g>
  );
}

function renderBackdropTexture(bx, by, bw, bh, slatBackdrop, marbleBackdrop, accentHex, ctHex, keyPrefix = 'bd') {
  if (slatBackdrop) {
    const step = bw > 80 ? 5.5 : 4.5;
    const lines = [];
    for (let sx = bx + 3; sx < bx + bw - 2; sx += step) {
      lines.push(
        <line
          key={`${keyPrefix}_sl_${sx}`}
          x1={sx}
          y1={by + 1}
          x2={sx}
          y2={by + bh - 1}
          stroke="#0f172a"
          strokeOpacity={0.36}
          strokeWidth={1.1}
        />
      );
    }
    return (
      <g key={`${keyPrefix}_slats`}>
        <rect x={bx} y={by} width={bw} height={bh} fill={accentHex} />
        {lines}
      </g>
    );
  }
  if (marbleBackdrop) {
    const isLightMarble = ctHex === '#f3f1ec' || ctHex === '#f8fafc' || ctHex === '#f1f5f9' || ctHex === '#ffffff';
    const baseFill = isLightMarble ? '#e2e8f0' : '#1e293b';
    const veinCol = isLightMarble ? '#64748b' : '#cbd5e1';
    return (
      <g key={`${keyPrefix}_marble`}>
        <rect x={bx} y={by} width={bw} height={bh} fill={baseFill} />
        <path
          d={`M ${bx + bw * 0.08} ${by + bh * 0.15} Q ${bx + bw * 0.36} ${by + bh * 0.45} ${bx + bw * 0.72} ${by + bh * 0.85}`}
          fill="none"
          stroke={veinCol}
          strokeOpacity={0.35}
          strokeWidth={1.1}
        />
        <path
          d={`M ${bx + bw * 0.34} ${by + bh * 0.06} Q ${bx + bw * 0.6} ${by + bh * 0.35} ${bx + bw * 0.92} ${by + bh * 0.68}`}
          fill="none"
          stroke={veinCol}
          strokeOpacity={0.26}
          strokeWidth={0.85}
        />
        <path
          d={`M ${bx + bw * 0.04} ${by + bh * 0.62} Q ${bx + bw * 0.25} ${by + bh * 0.72} ${bx + bw * 0.46} ${by + bh * 0.94}`}
          fill="none"
          stroke="#eab308"
          strokeOpacity={0.28}
          strokeWidth={0.75}
        />
      </g>
    );
  }
  return null;
}

function renderPowerBox(cx, topY, bw, keyPrefix = 'pb') {
  const pw = Math.max(12, Math.min(28, bw * 0.24));
  return (
    <g key={`${keyPrefix}_pbox`}>
      <rect x={cx - pw / 2} y={topY - 1.5} width={pw} height={3.5} rx={0.9} fill="#1e293b" stroke="#94a3b8" strokeWidth={0.65} />
      <circle cx={cx - pw * 0.24} cy={topY + 0.25} r={0.75} fill="#e2e8f0" />
      <circle cx={cx} cy={topY + 0.25} r={0.75} fill="#e2e8f0" />
      <circle cx={cx + pw * 0.24} cy={topY + 0.25} r={0.75} fill="#38bdf8" />
    </g>
  );
}

function renderWaterfallCorners(rx, ry, rw, topT, sideW, keyPrefix = 'wf') {
  return (
    <g key={`${keyPrefix}_miter`}>
      <line x1={rx} y1={ry} x2={rx + sideW} y2={ry + topT} stroke="#0f172a" strokeOpacity={0.75} strokeWidth={0.9} />
      <line x1={rx + rw} y1={ry} x2={rx + rw - sideW} y2={ry + topT} stroke="#0f172a" strokeOpacity={0.75} strokeWidth={0.9} />
    </g>
  );
}

function renderTableOrCabinetLegs(legStyle, lx, topY, lw, legH, doorHex, accentHex, hasLed, keyPrefix = 'lg') {
  const botY = topY + legH;
  if (legStyle === 'floating') {
    return (
      <g key={`${keyPrefix}_flt`}>
        {hasLed && renderLedLine(lx + 4, topY + 1.2, lx + lw - 4, topY + 1.2, `${keyPrefix}_flt_led`)}
        <line x1={lx + 8} y1={botY} x2={lx + lw - 8} y2={botY} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={1} strokeDasharray="3 3" />
      </g>
    );
  }
  if (legStyle === 'scalloped') {
    const foot = Math.min(9, lw * 0.14);
    return (
      <g key={`${keyPrefix}_scal`}>
        <path
          d={`M ${lx} ${topY} L ${lx + lw} ${topY} L ${lx + lw} ${botY} L ${lx + lw - foot} ${botY} Q ${lx + lw / 2} ${topY + 1} ${lx + foot} ${botY} L ${lx} ${botY} Z`}
          fill={doorHex}
          stroke="#0f172a"
          strokeOpacity={0.45}
          strokeWidth={0.6}
        />
        {hasLed && renderLedLine(lx + foot + 2, topY + 1.5, lx + lw - foot - 2, topY + 1.5, `${keyPrefix}_sc_led`)}
      </g>
    );
  }
  if (legStyle === 'cross_x') {
    const inset = Math.max(4, lw * 0.08);
    const span = Math.max(10, Math.min(24, lw * 0.26));
    if (lw < 44) {
      return (
        <g key={`${keyPrefix}_cx1`}>
          <line x1={lx + inset} y1={topY} x2={lx + lw - inset} y2={botY} stroke="#1e293b" strokeWidth={2.4} strokeLinecap="round" />
          <line x1={lx + lw - inset} y1={topY} x2={lx + inset} y2={botY} stroke="#1e293b" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      );
    }
    return (
      <g key={`${keyPrefix}_cx2`}>
        <line x1={lx + inset} y1={topY} x2={lx + inset + span} y2={botY} stroke="#1e293b" strokeWidth={2.3} strokeLinecap="round" />
        <line x1={lx + inset + span} y1={topY} x2={lx + inset} y2={botY} stroke="#1e293b" strokeWidth={2.3} strokeLinecap="round" />
        <line x1={lx + lw - inset - span} y1={topY} x2={lx + lw - inset} y2={botY} stroke="#1e293b" strokeWidth={2.3} strokeLinecap="round" />
        <line x1={lx + lw - inset} y1={topY} x2={lx + lw - inset - span} y2={botY} stroke="#1e293b" strokeWidth={2.3} strokeLinecap="round" />
        <line x1={lx + inset + span / 2} y1={topY + legH * 0.55} x2={lx + lw - inset - span / 2} y2={topY + legH * 0.55} stroke="#334155" strokeWidth={1.6} />
      </g>
    );
  }
  if (legStyle === 'sled') {
    const inset = Math.max(3, lw * 0.06);
    const sledW = Math.max(6, Math.min(18, lw * 0.14));
    return (
      <g key={`${keyPrefix}_sled`}>
        <path
          d={`M ${lx + inset} ${topY} L ${lx + inset} ${botY - 1} L ${lx + inset + sledW} ${botY - 1} L ${lx + inset + sledW} ${topY}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <path
          d={`M ${lx + lw - inset - sledW} ${topY} L ${lx + lw - inset - sledW} ${botY - 1} L ${lx + lw - inset} ${botY - 1} L ${lx + lw - inset} ${topY}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  if (legStyle === 'wood_taper') {
    const inset = Math.max(5, lw * 0.09);
    const splay = Math.min(4.5, legH * 0.16);
    const col = accentHex || doorHex;
    return (
      <g key={`${keyPrefix}_wtap`}>
        <polygon points={`${lx + inset},${topY} ${lx + inset + 3.2},${topY} ${lx + inset - splay + 2.2},${botY} ${lx + inset - splay},${botY}`} fill={col} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.5} />
        <polygon points={`${lx + lw - inset - 3.2},${topY} ${lx + lw - inset},${topY} ${lx + lw - inset + splay},${botY} ${lx + lw - inset + splay - 2.2},${botY}`} fill={col} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.5} />
      </g>
    );
  }
  if (legStyle === 'box_slab') {
    const slabW = Math.max(7, Math.min(20, lw * 0.14));
    const inset = Math.max(4, lw * 0.14);
    const col = accentHex || doorHex;
    return (
      <g key={`${keyPrefix}_bslab`}>
        <rect x={lx + inset} y={topY} width={slabW} height={legH} rx={0.8} fill={col} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={0.7} />
        <rect x={lx + lw - inset - slabW} y={topY} width={slabW} height={legH} rx={0.8} fill={col} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={0.7} />
      </g>
    );
  }
  if (legStyle === 'metal_slim') {
    const inset = Math.max(5, lw * 0.08);
    return (
      <g key={`${keyPrefix}_mslim`}>
        <line x1={lx + inset} y1={topY} x2={lx + inset} y2={botY} stroke="#1e293b" strokeWidth={1.8} strokeLinecap="round" />
        <line x1={lx + lw - inset} y1={topY} x2={lx + lw - inset} y2={botY} stroke="#1e293b" strokeWidth={1.8} strokeLinecap="round" />
        <line x1={lx + inset - 1.5} y1={botY} x2={lx + inset + 1.5} y2={botY} stroke="#eab308" strokeWidth={1.4} />
        <line x1={lx + lw - inset - 1.5} y1={botY} x2={lx + lw - inset + 1.5} y2={botY} stroke="#eab308" strokeWidth={1.4} />
      </g>
    );
  }
  return (
    <g key={`${keyPrefix}_flr`}>
      <rect x={lx} y={topY} width={lw} height={legH} fill={doorHex} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.6} />
    </g>
  );
}

function drawHandleSvg(handleStyle, x, y, w, h, horizontal = false, keyTag = '0') {
  if (handleStyle === 'gola' || handleStyle === 'j_pull') {
    return (
      <rect
        key={`hg_${keyTag}`}
        x={x + 2}
        y={y + 1}
        width={Math.max(4, w - 4)}
        height={2.2}
        rx={1}
        fill="#1e293b"
        opacity={0.75}
      />
    );
  }
  if (handleStyle === 'push') return null;
  if (handleStyle === 'knob') {
    return (
      <circle
        key={`hk_${keyTag}`}
        cx={x + w / 2}
        cy={y + h / 2}
        r={2}
        fill="#fbbf24"
        stroke="#78350f"
        strokeWidth={0.6}
      />
    );
  }
  if (horizontal) {
    const bw = Math.min(w * 0.42, 26);
    return (
      <rect
        key={`hh_${keyTag}`}
        x={x + (w - bw) / 2}
        y={y + h * 0.25}
        width={bw}
        height={2}
        rx={1}
        fill="#eab308"
      />
    );
  }
  const bh = Math.min(h * 0.35, 16);
  return (
    <rect
      key={`hv_${keyTag}`}
      x={x + w - 5}
      y={y + (h - bh) / 2}
      width={2}
      height={bh}
      rx={1}
      fill="#eab308"
    />
  );
}

function UnitElevationBody({ spec, x, y, w, h }) {
  const uType = spec.unitType || 'base_standard';
  const doorHex = spec.doorColorHex || resolveHex(spec.doorMaterialId, '#c88d55');
  const accentHex = spec.accentColorHex || doorHex;
  const carcassHex = spec.carcassColorHex || resolveHex(spec.carcassMaterialId, '#f1f5f9');
  const ctHex = spec.countertopColorHex || resolveHex(spec.countertopMaterialId, '#1e293b');
  const traits = spec.visualTraits || {};

  // برای دو-رنگ (Two-Tone): اگر accentColorHex صریح باشد همان، وگرنه کنتراست تمیز با بدنه/صفحه
  const twoToneAlt =
    traits.isTwoTone
      ? (spec.accentColorHex && spec.accentColorHex !== doorHex
          ? spec.accentColorHex
          : carcassHex !== doorHex
            ? carcassHex
            : '#c88d55')
      : doorHex;

  const doorStyle = spec.doorStyle || 'flat';
  const handleStyle = spec.handleStyle || 'bar';
  const baseMode = spec.baseMode || 'legs_plinth';
  const backType = spec.backType || 'fiber_4';
  const isFluted = doorStyle === 'fluted' || spec.coffeeStyle === 'fluted_marble' || spec.curvedConfig?.skinMethod === 'fluted_slats';
  const isShaker = doorStyle === 'shaker' || doorStyle === 'arch' || doorStyle === 'double_frame';
  const hasGlassTrait = Boolean(traits.glassPanes || traits.glassTint);
  const isGlass = spec.frontType === 'glass' || uType === 'wall_glass' || uType === 'wall_alu_glass' || hasGlassTrait;
  const hasLed = Boolean(traits.hasLed || spec.hasUnderCabinetLed || baseMode === 'led_plinth');
  const hasWaterfall = Boolean(traits.hasWaterfall || spec.hasWaterfallSides);
  const effectiveLegStyle =
    traits.legStyle ||
    (traits.hasArch === 'scalloped'
      ? 'scalloped'
      : baseMode === 'exposed_legs'
        ? 'metal_slim'
        : baseMode === 'floating'
          ? 'floating'
          : baseMode === 'full_floor'
            ? 'full_floor'
            : null);

  const plinthH =
    spec.category === 'wall' || effectiveLegStyle === 'full_floor' || effectiveLegStyle === 'floating'
      ? 0
      : effectiveLegStyle === 'metal_slim' || effectiveLegStyle === 'wood_taper' || effectiveLegStyle === 'cross_x' || effectiveLegStyle === 'sled'
        ? Math.max(8, h * 0.13)
        : effectiveLegStyle === 'scalloped' || effectiveLegStyle === 'box_slab'
          ? Math.max(7, h * 0.1)
          : baseMode === 'exposed_legs'
            ? Math.max(7, h * 0.1)
            : Math.max(5, h * 0.075);
  const bodyY = y;
  const bodyH = Math.max(12, h - plinthH);
  const bottomY = y + bodyH;

  const renderDoorFaces = (rx, ry, rw, rh, frontType, dCount = 3, isCoffeeGlass = false, keyPrefix = 'm', overrideDoorHex = null) => {
    const elements = [];
    const activeDoorHex = overrideDoorHex || doorHex;
    const useGlass = isCoffeeGlass || isGlass;

    if (frontType === 'drawers') {
      const n = Math.max(1, Math.min(5, dCount || 3));
      const dh = (rh - (n + 1) * 1.5) / n;
      for (let i = 0; i < n; i++) {
        const dy = ry + 1.5 + i * (dh + 1.5);
        const drwFill = traits.isTwoTone && i === 0 ? twoToneAlt : activeDoorHex;
        elements.push(
          <rect
            key={`${keyPrefix}_dr_${i}`}
            x={rx + 1.5}
            y={dy}
            width={Math.max(4, rw - 3)}
            height={Math.max(3, dh)}
            rx={1.5}
            fill={drwFill}
            stroke="#0f172a"
            strokeOpacity={0.35}
            strokeWidth={0.8}
          />
        );
        if (isFluted) {
          for (let fx = rx + 5; fx < rx + rw - 5; fx += 5) {
            elements.push(<line key={`${keyPrefix}_fl_${i}_${fx}`} x1={fx} y1={dy + 1.5} x2={fx} y2={dy + dh - 1.5} stroke="#0f172a" strokeOpacity={0.28} strokeWidth={0.8} />);
          }
        }
        elements.push(drawHandleSvg(handleStyle, rx + 1.5, dy, rw - 3, dh, true, `${keyPrefix}_d${i}`));
      }
      return elements;
    }

    if (frontType === 'combo') {
      const topH = rh * 0.27;
      elements.push(...renderDoorFaces(rx, ry, rw, topH, 'drawers', 1, false, `${keyPrefix}_ct`, traits.isTwoTone ? twoToneAlt : activeDoorHex));
      elements.push(...renderDoorFaces(rx, ry + topH, rw, rh - topH, 'door_double', 1, false, `${keyPrefix}_cb`, activeDoorHex));
      return elements;
    }

    const isDouble = rw >= 34 && frontType !== 'door_single' && frontType !== 'patrin' && frontType !== 'basket';
    const leaves = isDouble ? 2 : 1;
    const lw = (rw - (leaves + 1) * 1.5) / leaves;
    for (let li = 0; li < leaves; li++) {
      const lx = rx + 1.5 + li * (lw + 1.5);
      if (useGlass) {
        const panes = typeof traits.glassPanes === 'number' ? traits.glassPanes : 1;
        elements.push(
          renderGlassPane(lx, ry + 1.5, Math.max(4, lw), Math.max(5, rh - 3), panes, traits.glassTint, activeDoorHex, `${keyPrefix}_glp_${li}`)
        );
      } else {
        const leafFill = traits.isTwoTone && leaves === 2 && li === 1 && !overrideDoorHex ? twoToneAlt : activeDoorHex;
        elements.push(
          <rect
            key={`${keyPrefix}_lf_${li}`}
            x={lx}
            y={ry + 1.5}
            width={Math.max(4, lw)}
            height={Math.max(5, rh - 3)}
            rx={1.5}
            fill={leafFill}
            stroke="#0f172a"
            strokeOpacity={0.35}
            strokeWidth={0.8}
          />
        );
        if (isShaker && lw > 12 && rh > 16) {
          elements.push(
            <rect
              key={`${keyPrefix}_sh_${li}`}
              x={lx + 4}
              y={ry + 5.5}
              width={lw - 8}
              height={rh - 11}
              rx={1}
              fill="none"
              stroke="#0f172a"
              strokeOpacity={0.28}
              strokeWidth={0.9}
            />
          );
        }
        if (isFluted) {
          for (let fx = lx + 4; fx < lx + lw - 3; fx += 4.5) {
            elements.push(<line key={`${keyPrefix}_fd_${li}_${fx}`} x1={fx} y1={ry + 3} x2={fx} y2={ry + rh - 3} stroke="#0f172a" strokeOpacity={0.25} strokeWidth={0.8} />);
          }
        }
      }
      elements.push(
        drawHandleSvg(
          handleStyle,
          li === 0 && isDouble ? lx : lx - lw + 8,
          ry + 1.5,
          lw,
          rh - 3,
          false,
          `${keyPrefix}_l${li}`
        )
      );
    }
    return elements;
  };

  const renderFooterBase = () => {
    if (effectiveLegStyle === 'floating') {
      return (
        <g>
          {hasLed && renderLedLine(x + 4, bottomY + 1.2, x + w - 4, bottomY + 1.2, 'fb_flt_led')}
          <line x1={x + 6} y1={y + h + 1} x2={x + w - 6} y2={y + h + 1} stroke="#0f172a" strokeOpacity={0.32} strokeWidth={1} strokeDasharray="3 3" />
        </g>
      );
    }
    if (plinthH <= 0) {
      return (
        <>
          <line x1={x} y1={y + h} x2={x + w} y2={y + h} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={1.2} />
          {(baseMode === 'led_plinth' || (hasLed && spec.category !== 'wall')) &&
            renderLedLine(x + 4, y + h - 1, x + w - 4, y + h - 1, 'fb_zero_led')}
        </>
      );
    }
    if (effectiveLegStyle && effectiveLegStyle !== 'full_floor') {
      return renderTableOrCabinetLegs(effectiveLegStyle, x, bottomY, w, plinthH, doorHex, accentHex, hasLed, 'fb_leg');
    }
    if (baseMode === 'exposed_legs') {
      return renderTableOrCabinetLegs('metal_slim', x, bottomY, w, plinthH, doorHex, accentHex, hasLed, 'fb_exp');
    }
    return (
      <g>
        <rect
          x={baseMode === 'flush_plinth' ? x : x + 3}
          y={bottomY}
          width={baseMode === 'flush_plinth' ? w : Math.max(6, w - 6)}
          height={plinthH}
          fill={baseMode === 'flush_plinth' ? doorHex : '#0f172a'}
        />
        {(baseMode === 'led_plinth' || traits.hasLed) &&
          renderLedLine(x + 5, bottomY + 1.2, x + w - 5, bottomY + 1.2, 'fb_pl_led')}
      </g>
    );
  };

  const renderUtilities = () => {
    if (!Array.isArray(spec.utilities) || !spec.utilities.length) return null;
    const ratioX = w / (spec.width || 800);
    return spec.utilities.map((ut) => {
      const ux = x + Math.min(w - 5, Math.max(4, (ut.offsetFromLeftMm || 60) * ratioX));
      if (ut.kind === 'outlet') {
        return <rect key={ut.id} x={ux - 3} y={bodyY + bodyH * 0.45} width={6} height={6} rx={1} fill="#fb923c" stroke="#fff" strokeWidth={0.8} />;
      }
      if (ut.kind === 'pillar') {
        return <rect key={ut.id} x={ux} y={bodyY} width={Math.max(8, (ut.sizeMm || 150) * ratioX)} height={bodyH} fill="#64748b" opacity={0.7} />;
      }
      const col = ut.kind === 'gas_pipe' ? '#facc15' : '#38bdf8';
      return ut.orient === 'horizontal' ? (
        <line key={ut.id} x1={x} y1={bodyY + bodyH * 0.72} x2={x + w} y2={bodyY + bodyH * 0.72} stroke={col} strokeWidth={2.5} />
      ) : (
        <line key={ut.id} x1={ux} y1={bodyY} x2={ux} y2={y + h} stroke={col} strokeWidth={2.5} />
      );
    });
  };

  // ۱. رندر اختصاصی کافی‌بار آرک‌دار (با پشتیبانی پالت رنگ سفارشی، آرک تکی/دوتایی/اسکلپ، LED، گیلاس، شیشه ۴ و ۶ خانه و شراب‌جا)
  if (uType === 'coffee_bar_arched' || spec.templateId === 'ut_coffee_bar_arched' || spec.coffeeStyle === 'arched_glass') {
    const shellHex = spec.doorColorHex || (spec.doorMaterialId && spec.doorMaterialId !== 'raw_18' ? resolveHex(spec.doorMaterialId, '#1b1d22') : '#1b1d22');
    const woodHex = spec.accentColorHex || spec.countertopColorHex || '#c88d55';
    const counterTopCol = spec.countertopColorHex || woodHex;
    const archMode = traits.hasArch || 'single';
    const lowerFrac = 0.42;
    const upperH = bodyH * (1 - lowerFrac);
    const lowH = bodyH * lowerFrac;
    const lowY = bodyY + upperH;
    const drwH = lowH * 0.22;
    const doorY = lowY + drwH + 2;
    const doorH = Math.max(10, lowH - drwH - 4);
    const leftDoorW = (w - 8) * 0.44;
    const rightDoorW = Math.max(10, w - 10 - leftDoorW);
    const panesLeft = typeof traits.glassPanes === 'number' ? traits.glassPanes : 4;
    const panesRight = typeof traits.glassPanes === 'number' ? traits.glassPanes : 6;
    const showLed = traits.hasLed !== false && spec.hasLedLiner !== false;
    const showStemware = traits.hasStemware !== false;
    const showWine = Boolean(traits.hasWineRack);
    return (
      <g>
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, shellHex, 'cba')}
        <rect x={x} y={bodyY} width={w} height={bodyH} rx={2} fill={shellHex} stroke="#334155" strokeWidth={1} />
        {/* بک‌گراند طاقچه (مرمر یا شیاردار چوب) */}
        {traits.marbleBackdrop ? (
          renderBackdropTexture(x + 4, bodyY + 4, w - 8, upperH - 4, false, true, woodHex, ctHex, 'cba_bd')
        ) : (
          renderBackdropTexture(x + 4, bodyY + 4, w - 8, upperH - 4, true, false, woodHex, ctHex, 'cba_bd')
        )}
        {/* قاب آرک قوسی CNC بالای طاقچه */}
        {renderArchValance(x + 3, bodyY + 2, w - 6, upperH * 0.32, archMode, shellHex, 'cba_ar')}
        {/* دو طبقه نوری + LED گرم */}
        <rect x={x + 4} y={bodyY + upperH * 0.4} width={w - 8} height={2.8} fill={woodHex} stroke="#0f172a" strokeOpacity={0.25} strokeWidth={0.4} />
        {showLed && renderLedLine(x + 6, bodyY + upperH * 0.4 + 3.6, x + w - 6, bodyY + upperH * 0.4 + 3.6, 'cba_led1')}
        <rect x={x + 4} y={bodyY + upperH * 0.68} width={w - 8} height={2.8} fill={woodHex} stroke="#0f172a" strokeOpacity={0.25} strokeWidth={0.4} />
        {showLed && renderLedLine(x + 6, bodyY + upperH * 0.68 + 3.6, x + w - 6, bodyY + upperH * 0.68 + 3.6, 'cba_led2')}
        {/* ریل آویز گیلاس / قفسه بطری */}
        {showStemware && renderStemwareRack(x + 6, bodyY + upperH * 0.68 + 5.5, (w - 12) * (showWine ? 0.52 : 0.48), 'cba_st')}
        {showWine && renderWineRack(x + w * 0.54, bodyY + upperH * 0.68 + 5, w * 0.38, Math.max(8, upperH * 0.24), woodHex, 'cba_wr')}
        {/* صفحه ۳۶ میل */}
        <rect x={x - 1.5} y={lowY - 2.5} width={w + 3} height={4} rx={1} fill={counterTopCol} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.5} />
        {/* دو کشو */}
        {[0, 1].map((di) => {
          const dx = x + 3 + di * ((w - 8) / 2 + 2);
          const dw = (w - 8) / 2;
          return (
            <g key={`ad_${di}`}>
              <rect x={dx} y={lowY + 2} width={dw} height={drwH - 1} rx={1} fill={traits.isTwoTone ? woodHex : shellHex} stroke="#475569" strokeWidth={0.7} />
              <circle cx={dx + dw / 2} cy={lowY + 2 + (drwH - 1) / 2} r={1.6} fill={traits.isTwoTone ? shellHex : woodHex} />
            </g>
          );
        })}
        {/* درب شیشه‌خور ۴خانه چپ + ۶خانه راست توکار */}
        {renderGlassPane(x + 3, doorY, leftDoorW, doorH, panesLeft, traits.glassTint || 'smoked', shellHex, 'cba_gl_l')}
        {renderGlassPane(x + 5 + leftDoorW, doorY, rightDoorW, doorH, panesRight, traits.glassTint || 'smoked', shellHex, 'cba_gl_r')}
        {/* پاخور قوس‌دار اسکلپ یا سبک پایه انتخابی */}
        {traits.legStyle && traits.legStyle !== 'scalloped'
          ? renderTableOrCabinetLegs(traits.legStyle, x, bottomY, w, plinthH, shellHex, woodHex, showLed, 'cba_leg')
          : renderTableOrCabinetLegs('scalloped', x, bottomY, w, plinthH, shellHex, woodHex, showLed, 'cba_sc')}
      </g>
    );
  }

  // ۲. رندر اختصاصی کافی‌بار (۳ زونه: بالا، نیش باز با آرک/مرمر/اسلت/گیلاس/بطری/LED، پایین)
  if (uType === 'coffee_bar') {
    const totalH = spec.height || 2150;
    const lowFrac = Math.min(0.65, Math.max(0.22, (spec.lowerHeight || 850) / totalH));
    const nicheFrac = Math.min(0.55, Math.max(0.2, (spec.nicheHeight || 550) / totalH));
    const upperFrac = Math.max(0.14, 1 - lowFrac - nicheFrac);
    const upperH = bodyH * upperFrac;
    const nicheH = bodyH * nicheFrac;
    const lowH = bodyH * lowFrac;
    const nicheY = bodyY + upperH;
    const lowY = nicheY + nicheH;
    const isMarbleBack = Boolean(traits.marbleBackdrop || spec.coffeeStyle === 'fluted_marble' || spec.countertopMaterialId === 'marble_black');
    const isSlatBack = Boolean(traits.slatBackdrop);
    const isMirror = backType === 'glass_mirror';
    const isPocket = spec.coffeeStyle === 'pocket_doors';
    const isTambour = spec.coffeeStyle === 'tambour_roll';
    const isVitrine = spec.coffeeStyle === 'vitrine_glass' || spec.upperFrontType === 'glass' || hasGlassTrait;
    const nx = x + (isPocket ? 6 : 3);
    const nw = Math.max(8, w - (isPocket ? 12 : 6));

    return (
      <g>
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, traits.isTwoTone ? twoToneAlt : doorHex, 'cb')}
        <rect x={x} y={bodyY} width={w} height={bodyH} rx={2} fill={carcassHex} stroke="#334155" strokeWidth={1} />
        {/* زون بالا */}
        {traits.openBayPos === 'top'
          ? renderOpenDisplayBay(x + 2, bodyY + 1, w - 4, upperH - 2, accentHex, hasLed, 'cb_topbay')
          : renderDoorFaces(x + 2, bodyY, w - 4, upperH, 'door_double', 1, isVitrine, 'cb_up', traits.isTwoTone ? twoToneAlt : doorHex)}
        {/* نیش میانی */}
        {isSlatBack || isMarbleBack ? (
          renderBackdropTexture(nx, nicheY + 1, nw, Math.max(8, nicheH - 2), isSlatBack, isMarbleBack, accentHex, ctHex, 'cb_niche')
        ) : (
          <rect
            x={nx}
            y={nicheY + 1}
            width={nw}
            height={Math.max(8, nicheH - 2)}
            fill={backType === 'open' ? '#0f172a' : isMirror ? '#334155' : '#27201a'}
          />
        )}
        {traits.hasArch && renderArchValance(nx, nicheY + 1, nw, Math.min(12, nicheH * 0.35), traits.hasArch, doorHex, 'cb_ar')}
        {isMirror && (
          <line x1={nx + 4} y1={nicheY + 5} x2={nx + nw * 0.55} y2={nicheY + nicheH - 5} stroke="#cbd5e1" strokeOpacity={0.4} strokeWidth={1.8} />
        )}
        {(traits.hasLed || spec.hasLedLiner !== false) && renderLedLine(nx + 2, nicheY + 3.2, nx + nw - 2, nicheY + 3.2, 'cb_nled')}
        {spec.hasCupShelf !== false && nicheH > 22 && (
          <line x1={nx + 2} y1={nicheY + nicheH * 0.44} x2={nx + nw - 2} y2={nicheY + nicheH * 0.44} stroke={accentHex} strokeWidth={2.2} />
        )}
        {traits.hasStemware && renderStemwareRack(nx + 3, nicheY + nicheH * 0.48, nw * 0.5, 'cb_stem')}
        {traits.hasWineRack && renderWineRack(nx + nw * 0.56, nicheY + 5, nw * 0.4, Math.max(8, nicheH - 8), accentHex, 'cb_wine')}
        {isTambour ? (
          Array.from({ length: 4 }).map((_, ti) => (
            <line key={`tb_${ti}`} x1={x + 5} y1={nicheY + 7 + ti * 4} x2={x + w - 5} y2={nicheY + 7 + ti * 4} stroke={doorHex} strokeWidth={2} />
          ))
        ) : !traits.hasWineRack ? (
          <g>
            <rect x={x + w / 2 - 8} y={lowY - 14} width={16} height={13} rx={1.5} fill="#94a3b8" stroke="#1e293b" strokeWidth={0.8} />
            <rect x={x + w / 2 - 4} y={lowY - 6} width={8} height={5} fill="#0f172a" />
          </g>
        ) : null}
        {isPocket && (
          <>
            <rect x={x + 1} y={bodyY + 2} width={5} height={bodyH - 4} fill={doorHex} stroke="#0f172a" strokeWidth={0.6} />
            <rect x={x + w - 6} y={bodyY + 2} width={5} height={bodyH - 4} fill={doorHex} stroke="#0f172a" strokeWidth={0.6} />
          </>
        )}
        {/* صفحه میز کافی‌بار */}
        <rect x={x + 1} y={lowY - 2} width={w - 2} height={3.5} fill={spec.countertopColorHex || (isMarbleBack ? ctHex : accentHex)} />
        {/* زون پایین (با پشتیبانی openBayPos یا wineRack) */}
        {traits.openBayPos === 'left' ? (
          <>
            {renderOpenDisplayBay(x + 2, lowY + 2, (w - 6) * 0.34, Math.max(8, lowH - 3), accentHex, hasLed, 'cb_lb')}
            {renderDoorFaces(x + 3 + (w - 6) * 0.34, lowY + 1, (w - 6) * 0.66, Math.max(8, lowH - 2), spec.lowerFrontType || 'drawers', spec.drawerCount || 3, false, 'cb_lr')}
          </>
        ) : traits.openBayPos === 'right' ? (
          <>
            {renderDoorFaces(x + 2, lowY + 1, (w - 6) * 0.66, Math.max(8, lowH - 2), spec.lowerFrontType || 'drawers', spec.drawerCount || 3, false, 'cb_rl')}
            {renderOpenDisplayBay(x + 3 + (w - 6) * 0.66, lowY + 2, (w - 6) * 0.34, Math.max(8, lowH - 3), accentHex, hasLed, 'cb_rb')}
          </>
        ) : (
          renderDoorFaces(x + 2, lowY + 1, w - 4, Math.max(8, lowH - 2), spec.lowerFrontType || 'drawers', spec.drawerCount || 3, false, 'cb_lo')
        )}
        {renderFooterBase()}
        {renderUtilities()}
      </g>
    );
  }

  // ۳. رندر جزیره هلالی / جزیره مستطیلی / جزیره L-شکل / جزیره کلاسیک ستون‌دار (آبشاری ۴۵°، دو-رنگ، شلف باز، نور LED)
  if (uType === 'curved_island' || uType === 'island' || uType === 'island_l_shape') {
    if (spec.islandStyle === 'royal_classic' || spec.templateId === 'ut_island_royal_classic') {
      const topH = Math.max(5, bodyH * 0.1);
      const colW = Math.max(5.5, w * 0.085);
      const innerX = x + colW;
      const innerW = Math.max(14, w - colW * 2);
      const goldPatina = accentHex || '#c6a25c';
      return (
        <g>
          <rect x={x} y={bodyY + topH} width={w} height={Math.max(8, bodyH - topH)} rx={1.2} fill={doorHex} stroke="#475569" strokeWidth={0.8} />
          {/* دو ستون شیاردار چپ و راست + سرستون منبت طلایی */}
          {[x, x + w - colW].map((cx, ci) => (
            <g key={`rc_col_${ci}`}>
              <rect x={cx} y={bodyY + topH} width={colW} height={bodyH - topH} fill={doorHex} stroke="#64748b" strokeWidth={0.6} />
              <rect x={cx - 0.8} y={bodyY + topH} width={colW + 1.6} height={5} fill={goldPatina} />
              <line x1={cx + colW * 0.35} y1={bodyY + topH + 6} x2={cx + colW * 0.35} y2={bottomY - 2} stroke="#8c7a61" strokeWidth={0.8} />
              <line x1={cx + colW * 0.65} y1={bodyY + topH + 6} x2={cx + colW * 0.65} y2={bottomY - 2} stroke="#8c7a61" strokeWidth={0.8} />
            </g>
          ))}
          {renderDoorFaces(innerX + 1.5, bodyY + topH + 2, innerW - 3, Math.max(8, bodyH - topH - 4), 'combo', 2, false, 'rc_isl_d', goldPatina)}
          {/* صفحه گرانیت قهوه‌ای طلایی */}
          <rect x={x - 2.5} y={bodyY} width={w + 5} height={topH} rx={1} fill={ctHex} stroke="#3e2723" strokeWidth={0.6} />
          {renderFooterBase()}
        </g>
      );
    }
    const isCurved = uType === 'curved_island';
    const topH = Math.max(4.5, bodyH * 0.085);
    const sideW = hasWaterfall ? Math.max(4.5, topH) : 0;
    const innerX = x + sideW;
    const innerW = Math.max(12, w - sideW * 2);
    return (
      <g>
        {isCurved ? (
          <rect x={x} y={bodyY + 4} width={w} height={bodyH - 4} rx={Math.min(18, w * 0.2)} fill={doorHex} stroke="#1e293b" strokeWidth={1} />
        ) : (
          <rect x={x} y={bodyY + topH} width={w} height={Math.max(8, bodyH - topH)} rx={1.5} fill={doorHex} stroke="#1e293b" strokeWidth={0.9} />
        )}
        {/* نمای جلویی جزیره (اسلت / دو-رنگ / قفسه باز / کشو) */}
        {(isFluted || traits.slatBackdrop) &&
          Array.from({ length: Math.max(4, Math.floor(innerW / 6)) }).map((_, fi) => (
            <line key={`isl_fl_${fi}`} x1={innerX + 4 + fi * 6} y1={bodyY + topH + 3} x2={innerX + 4 + fi * 6} y2={bottomY - 2} stroke="#0f172a" strokeOpacity={0.32} strokeWidth={1.1} />
          ))}
        {!isCurved && traits.openBayPos === 'left' && renderOpenDisplayBay(innerX + 2, bodyY + topH + 2, innerW * 0.3, bodyH - topH - 4, twoToneAlt, hasLed, 'isl_obl')}
        {!isCurved && traits.openBayPos === 'right' && renderOpenDisplayBay(innerX + innerW * 0.68, bodyY + topH + 2, innerW * 0.3, bodyH - topH - 4, twoToneAlt, hasLed, 'isl_obr')}
        {!isCurved && traits.openBayPos === 'center' && renderOpenDisplayBay(innerX + innerW * 0.34, bodyY + topH + 2, innerW * 0.32, bodyH - topH - 4, twoToneAlt, hasLed, 'isl_obc')}
        {!isCurved && traits.hasWineRack && renderWineRack(innerX + innerW * 0.72, bodyY + topH + 3, innerW * 0.24, bodyH - topH - 6, accentHex, 'isl_wr')}
        {!isCurved && !isFluted && !traits.slatBackdrop && !traits.openBayPos && (
          renderDoorFaces(innerX + 2, bodyY + topH + 2, innerW - 4, Math.max(8, bodyH - topH - 4), spec.frontType || 'drawers', spec.drawerCount || 3, false, 'isl_df', traits.isTwoTone ? twoToneAlt : doorHex)
        )}
        {/* بال عمود جزیره L-شکل */}
        {uType === 'island_l_shape' && (
          <rect x={x + w * 0.68} y={bodyY + topH} width={w * 0.32} height={bodyH - topH} fill={twoToneAlt} fillOpacity={0.85} stroke="#0f172a" strokeWidth={0.7} />
        )}
        {/* صفحه رویه + ساید آبشاری ۴۵° */}
        <rect x={hasWaterfall ? x : x - 2} y={bodyY} width={hasWaterfall ? w : w + 4} height={topH} rx={isCurved ? 3 : 1} fill={ctHex} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.6} />
        {hasWaterfall && (
          <>
            <rect x={x} y={bodyY + topH} width={sideW} height={bodyH - topH + plinthH} fill={ctHex} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.5} />
            <rect x={x + w - sideW} y={bodyY + topH} width={sideW} height={bodyH - topH + plinthH} fill={ctHex} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.5} />
            {renderWaterfallCorners(x, bodyY, w, topH, sideW, 'isl_wf')}
          </>
        )}
        {hasLed && renderLedLine(innerX + 4, bodyY + topH + 1.4, innerX + innerW - 4, bodyY + topH + 1.4, 'isl_led')}
        {!hasWaterfall && renderFooterBase()}
      </g>
    );
  }

  // ۴. رندر باکس یخچال
  if (uType === 'fridge_box') {
    const topH = bodyH * 0.18;
    return (
      <g>
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, doorHex, 'fbx')}
        <rect x={x} y={bodyY} width={w} height={bodyH} fill={doorHex} />
        {renderDoorFaces(x + 2, bodyY, w - 4, topH, 'door_double', 1, false, 'fbx_t', traits.isTwoTone ? twoToneAlt : doorHex)}
        <rect x={x + 4} y={bodyY + topH + 3} width={w - 8} height={bodyH - topH - 4} rx={2} fill="#cbd5e1" stroke="#475569" strokeWidth={1} />
        {(spec.fridgeWidth || spec.width || 900) >= 850 && (
          <>
            <line x1={x + w / 2} y1={bodyY + topH + 4} x2={x + w / 2} y2={bottomY - 1} stroke="#475569" strokeWidth={1.2} />
            <rect x={x + 8} y={bodyY + topH + 14} width={8} height={14} rx={1} fill="#1e293b" />
          </>
        )}
        {hasLed && renderLedLine(x + 5, bodyY + topH + 1.6, x + w - 5, bodyY + topH + 1.6, 'fbx_led')}
        {renderFooterBase()}
      </g>
    );
  }

  // ۵. رندر ستون فر و مایکروویو
  if (uType === 'tall_oven') {
    const lowH = bodyH * 0.34;
    const microH = bodyH * 0.18;
    const ovenH = bodyH * 0.27;
    const topH = Math.max(8, bodyH - lowH - microH - ovenH);
    const microY = bodyY + topH;
    const ovenY = microY + microH + 2;
    const lowY = ovenY + ovenH + 2;
    return (
      <g>
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, doorHex, 'tov')}
        <rect x={x} y={bodyY} width={w} height={bodyH} fill={doorHex} />
        {renderDoorFaces(x + 2, bodyY, w - 4, topH, 'door_single', 1, hasGlassTrait, 'tov_t', traits.isTwoTone ? twoToneAlt : doorHex)}
        <rect x={x + 3} y={microY} width={w - 6} height={microH} rx={1.5} fill="#0f172a" stroke="#64748b" strokeWidth={1} />
        <rect x={x + 6} y={microY + 3} width={Math.max(4, w - 16)} height={Math.max(3, microH - 6)} fill="#1e293b" />
        <rect x={x + 3} y={ovenY} width={w - 6} height={ovenH} rx={1.5} fill="#0f172a" stroke="#64748b" strokeWidth={1} />
        <rect x={x + 6} y={ovenY + 6} width={Math.max(4, w - 12)} height={Math.max(4, ovenH - 10)} fill="#1e293b" />
        <line x1={x + 7} y1={ovenY + 3} x2={x + w - 7} y2={ovenY + 3} stroke="#e2e8f0" strokeWidth={1.5} />
        {renderDoorFaces(x + 2, lowY, w - 4, Math.max(8, bodyH - (lowY - bodyY)), 'drawers', 2, false, 'tov_b')}
        {renderFooterBase()}
      </g>
    );
  }

  // ۶. رندر زیرسینک (تک‌لگن یا دولگن)
  if (uType === 'base_sink') {
    const faucets = traits.doubleSink ? [x + w * 0.3, x + w * 0.7] : [x + w / 2];
    return (
      <g>
        <rect x={x} y={bodyY} width={w} height={bodyH} fill={carcassHex} />
        <rect x={x - 1} y={bodyY - 2} width={w + 2} height={3.5} fill={ctHex} />
        {faucets.map((fx, fi) => (
          <path key={`sf_${fi}`} d={`M ${fx} ${bodyY - 2} L ${fx} ${bodyY - 10} Q ${fx + 5} ${bodyY - 12} ${fx + 7} ${bodyY - 7}`} fill="none" stroke="#cbd5e1" strokeWidth={1.8} />
        ))}
        {renderDoorFaces(x + 2, bodyY + 2, w - 4, bodyH - 3, 'door_double', 1, false, 'bsk')}
        {renderFooterBase()}
        {renderUtilities()}
      </g>
    );
  }

  // ۷. رندر میز کار، مدیریت و ال-شکل (پایه‌های متنوع، باکس برق، آبشاری ۴۵°، اسلت پیشانی، دو-رنگ، LED)
  if (uType === 'desk_office' || uType === 'desk_executive' || uType === 'desk_l_shaped') {
    const topH = Math.max(4.5, h * 0.095);
    const pedW = Math.max(16, w * 0.32);
    const legW = Math.max(3.5, w * 0.048);
    const modH = (h - topH) * (uType === 'desk_executive' ? 0.65 : 0.46);
    const topCol = spec.countertopColorHex || doorHex;
    const modCol = traits.isTwoTone ? twoToneAlt : doorHex;
    return (
      <g>
        <rect x={x} y={y} width={w} height={topH} rx={hasWaterfall ? 0.5 : 1.5} fill={topCol} stroke="#0f172a" strokeWidth={0.8} />
        {traits.hasPowerBox || uType === 'desk_executive' ? (
          renderPowerBox(x + (w - pedW) * 0.52, y, w - pedW, 'dsk_pb')
        ) : (
          <circle cx={x + w * 0.25} cy={y + topH / 2} r={2} fill="#0f172a" />
        )}
        {/* پیشانی میز + اسلت عمودی */}
        <rect x={x + legW} y={y + topH} width={Math.max(8, w - legW - pedW)} height={modH} fill={modCol} fillOpacity={0.86} stroke="#0f172a" strokeWidth={0.5} />
        {(uType === 'desk_executive' || traits.slatBackdrop || isFluted) &&
          Array.from({ length: Math.max(4, Math.floor((w - pedW - legW) / 6)) }).map((_, fi) => (
            <line key={`dsk_sl_${fi}`} x1={x + legW + 4 + fi * 6} y1={y + topH + 2} x2={x + legW + 4 + fi * 6} y2={y + topH + modH - 2} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={1} />
          ))}
        {/* پایه چپ بر اساس legStyle یا آبشاری */}
        {traits.legStyle === 'metal_slim' || traits.legStyle === 'sled' || traits.legStyle === 'cross_x' || traits.legStyle === 'wood_taper' ? (
          renderTableOrCabinetLegs(traits.legStyle, x, y + topH, Math.max(20, w - pedW + 4), h - topH, doorHex, accentHex, hasLed, 'dsk_l')
        ) : (
          <rect x={x} y={y + topH} width={hasWaterfall ? topH : legW} height={h - topH} fill={hasWaterfall ? topCol : doorHex} stroke="#0f172a" strokeWidth={0.6} />
        )}
        {/* فایل کشو یا باکس باز کناری */}
        <rect x={x + w - pedW} y={y + topH} width={pedW} height={h - topH} fill={carcassHex} stroke="#0f172a" strokeWidth={0.7} />
        {traits.openBayPos === 'right'
          ? renderOpenDisplayBay(x + w - pedW + 1.5, y + topH + 1.5, pedW - 3, h - topH - 3, accentHex, hasLed, 'dsk_ob')
          : renderDoorFaces(x + w - pedW + 1, y + topH + 1, pedW - 2, h - topH - 2, 'drawers', spec.drawerCount || 3, false, 'dsk')}
        {hasWaterfall && renderWaterfallCorners(x, y, w, topH, topH, 'dsk_wf')}
        {hasLed && renderLedLine(x + legW + 3, y + topH + 1.5, x + w - pedW - 3, y + topH + 1.5, 'dsk_led')}
      </g>
    );
  }

  // ۸. رندر میز ناهارخوری، جلسه، بار و جلو مبلی (تمامی legStyle ها + آبشاری ۴۵° + باکس برق + رویه شیشه‌ای/مرمر)
  if (uType === 'table_dining' || uType === 'table_meeting' || uType === 'table_bar' || uType === 'table_coffee') {
    const topH = Math.max(4.5, h * (uType === 'table_coffee' ? 0.15 : 0.1));
    const topCol = spec.countertopColorHex || (traits.marbleBackdrop ? '#e2e8f0' : doorHex);
    const legCol = traits.isTwoTone ? twoToneAlt : doorHex;
    const tblLegH = Math.max(8, h - topH);
    const hasGlassTop = Boolean(traits.glassTint || traits.glassPanes);
    return (
      <g>
        {/* صفحه میز */}
        {hasGlassTop ? (
          renderGlassPane(x, y, w, topH + 1, 1, traits.glassTint || 'smoked', '#1e293b', 'tbl_gt')
        ) : (
          <rect x={x} y={y} width={w} height={topH} rx={hasWaterfall ? 0.5 : 1.5} fill={topCol} stroke="#0f172a" strokeWidth={0.8} />
        )}
        {traits.marbleBackdrop && (
          <line x1={x + w * 0.15} y1={y + 1.5} x2={x + w * 0.78} y2={y + topH - 1.2} stroke="#94a3b8" strokeOpacity={0.55} strokeWidth={0.8} />
        )}
        {(traits.hasPowerBox || uType === 'table_meeting') && renderPowerBox(x + w / 2, y, w, 'tbl_pb')}

        {/* سبک پایه‌ها: اگر legStyle مشخص باشد دقیقاً همان، وگرنه پیش‌فرض هر نوع میز */}
        {hasWaterfall ? (
          <>
            <rect x={x} y={y + topH} width={topH} height={tblLegH} fill={topCol} stroke="#0f172a" strokeWidth={0.7} />
            <rect x={x + w - topH} y={y + topH} width={topH} height={tblLegH} fill={topCol} stroke="#0f172a" strokeWidth={0.7} />
            {renderWaterfallCorners(x, y, w, topH, topH, 'tbl_wf')}
            {uType === 'table_bar' && (
              <line x1={x + topH} y1={y + h * 0.72} x2={x + w - topH} y2={y + h * 0.72} stroke="#cbd5e1" strokeWidth={2.4} />
            )}
          </>
        ) : traits.legStyle ? (
          <>
            {renderTableOrCabinetLegs(traits.legStyle, x, y + topH, w, tblLegH, legCol, accentHex, hasLed, 'tbl_ls')}
            {uType === 'table_bar' && (
              <line x1={x + 8} y1={y + h * 0.72} x2={x + w - 8} y2={y + h * 0.72} stroke="#cbd5e1" strokeWidth={2.2} />
            )}
            {uType === 'table_coffee' && (
              <rect x={x + 8} y={y + topH + tblLegH * 0.55} width={Math.max(8, w - 16)} height={3} fill={accentHex} />
            )}
          </>
        ) : uType === 'table_meeting' ? (
          <>
            <rect x={x + w * 0.16} y={y + topH} width={w * 0.14} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.7} />
            <rect x={x + w * 0.7} y={y + topH} width={w * 0.14} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.7} />
            <rect x={x + w * 0.3} y={y + topH} width={w * 0.4} height={topH * 1.4} fill="#334155" />
          </>
        ) : uType === 'table_bar' ? (
          <>
            <rect x={x} y={y + topH} width={5} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.6} />
            <rect x={x + w - 5} y={y + topH} width={5} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.6} />
            <line x1={x + 5} y1={y + h * 0.72} x2={x + w - 5} y2={y + h * 0.72} stroke="#cbd5e1" strokeWidth={2.5} />
          </>
        ) : uType === 'table_coffee' ? (
          <>
            <rect x={x} y={y + topH} width={4} height={tblLegH} fill={legCol} />
            <rect x={x + w - 4} y={y + topH} width={4} height={tblLegH} fill={legCol} />
            <rect x={x + 4} y={y + topH + 1} width={(w - 10) / 2} height={tblLegH * 0.55} fill={doorHex} stroke="#0f172a" strokeWidth={0.6} />
            <rect x={x + w / 2 + 1} y={y + topH + 1} width={(w - 10) / 2} height={tblLegH * 0.55} fill={twoToneAlt} stroke="#0f172a" strokeWidth={0.6} />
            <rect x={x + 4} y={y + h - 6} width={w - 8} height={3} fill={accentHex} />
          </>
        ) : (
          <>
            <rect x={x + 6} y={y + topH} width={w - 12} height={4} fill={legCol} fillOpacity={0.8} />
            <rect x={x + 6} y={y + topH} width={5} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.6} />
            <rect x={x + w - 11} y={y + topH} width={5} height={tblLegH} fill={legCol} stroke="#0f172a" strokeWidth={0.6} />
          </>
        )}
        {hasLed && renderLedLine(x + 8, y + topH + 1.4, x + w - 8, y + topH + 1.4, 'tbl_led')}
      </g>
    );
  }

  // ۹. رندر میز TV و تی‌وی‌وال کامل (شومینه برقی، اسلت/مرمر بک‌گراند، نور LED، ویترین شیشه، باکس باز، آرک)
  if (uType === 'tv_console' || uType === 'tv_wall') {
    if (uType === 'tv_wall') {
      const consoleH = Math.max(12, h * 0.17);
      const upperH = Math.max(10, h * 0.14);
      const consoleY = y + h - consoleH - 3;
      const showLed = traits.hasLed !== false;
      return (
        <g>
          {traits.hasCrown && renderCrownMolding(x, y, w, doorHex, 'tvw')}
          {/* پس‌زمینه کناری (اسلت عمودی یا ساده) */}
          <rect x={x} y={y} width={w} height={h} rx={2} fill={doorHex} stroke="#1e293b" strokeWidth={0.8} />
          {(traits.slatBackdrop || isFluted) && (
            <>
              {renderBackdropTexture(x + 1, y + 1, w * 0.21, h - 2, true, false, accentHex, ctHex, 'tvw_sl')}
              {renderBackdropTexture(x + w * 0.78, y + 1, w * 0.21, h - 2, true, false, accentHex, ctHex, 'tvw_sr')}
            </>
          )}
          {/* پنل میانی (مرمر رگه‌دار یا اسلب تیره) */}
          {traits.marbleBackdrop ? (
            renderBackdropTexture(x + w * 0.22, y + 1, w * 0.56, h - 2, false, true, accentHex, ctHex, 'tvw_mb')
          ) : (
            <rect x={x + w * 0.22} y={y} width={w * 0.56} height={h} fill={ctHex === '#f3f1ec' ? '#e2e8f0' : '#1e293b'} />
          )}
          {traits.hasArch && renderArchValance(x + w * 0.22, y + 1, w * 0.56, h * 0.18, traits.hasArch, doorHex, 'tvw_ar')}
          {showLed && (
            <>
              {renderLedLine(x + w * 0.22, y + 3, x + w * 0.22, y + h - 3, 'tvw_l1')}
              {renderLedLine(x + w * 0.78, y + 3, x + w * 0.78, y + h - 3, 'tvw_l2')}
            </>
          )}
          {/* باکس نمایشی بالا یا قفسه باز */}
          {traits.openBayPos === 'top' ? (
            renderOpenDisplayBay(x + w * 0.24, y + 4, w * 0.52, upperH, accentHex, showLed, 'tvw_ob')
          ) : hasGlassTrait ? (
            renderGlassPane(x + w * 0.24, y + 4, w * 0.52, upperH, traits.glassPanes || 1, traits.glassTint || 'bronze', doorHex, 'tvw_ugl')
          ) : (
            <rect x={x + w * 0.24} y={y + 4} width={w * 0.52} height={upperH} rx={1.5} fill={twoToneAlt} stroke="#0f172a" strokeWidth={0.7} />
          )}
          {/* نمایشگر تلویزیون */}
          <rect x={x + w * 0.28} y={y + h * 0.34} width={w * 0.44} height={h * 0.29} rx={2} fill="#020617" stroke="#475569" strokeWidth={1} />
          <line x1={x + w * 0.32} y1={y + h * 0.38} x2={x + w * 0.46} y2={y + h * 0.58} stroke="#38bdf8" strokeOpacity={0.22} strokeWidth={1.6} />
          {/* شومینه برقی یا کنسول پایین */}
          <rect x={x + w * 0.08} y={consoleY} width={w * 0.84} height={consoleH} rx={1.5} fill={doorHex} stroke="#0f172a" strokeWidth={0.8} />
          {traits.hasFireplace ? (
            renderFireplace(x + w * 0.32, consoleY + 2, w * 0.36, consoleH - 4, 'tvw_fp')
          ) : (
            <rect x={x + w * 0.36} y={consoleY + 3} width={w * 0.28} height={consoleH - 6} fill="#0f172a" />
          )}
          {showLed && renderLedLine(x + w * 0.1, consoleY + consoleH + 1.4, x + w * 0.9, consoleY + consoleH + 1.4, 'tvw_bled')}
        </g>
      );
    }
    // میز TV افقی
    const bayPos = traits.openBayPos || 'center';
    return (
      <g>
        <rect x={x} y={bodyY} width={w} height={bodyH} rx={1.5} fill={carcassHex} stroke="#0f172a" strokeWidth={0.8} />
        {spec.countertopColorHex && <rect x={x - 1} y={bodyY - 1.5} width={w + 2} height={3} fill={ctHex} />}
        {traits.hasFireplace ? (
          <>
            {renderDoorFaces(x + 2, bodyY + 2, w * 0.28, bodyH - 4, 'door_single', 1, false, 'tvc_fl')}
            {renderFireplace(x + w * 0.32, bodyY + 2.5, w * 0.36, bodyH - 5, 'tvc_fp')}
            {renderDoorFaces(x + w * 0.7, bodyY + 2, w * 0.28, bodyH - 4, 'door_single', 1, false, 'tvc_fr')}
          </>
        ) : bayPos === 'left' ? (
          <>
            {renderOpenDisplayBay(x + 2, bodyY + 2, w * 0.3, bodyH - 4, accentHex, hasLed, 'tvc_bl')}
            {renderDoorFaces(x + w * 0.34, bodyY + 2, w * 0.64, bodyH - 4, 'drawers', 2, hasGlassTrait, 'tvc_rl')}
          </>
        ) : bayPos === 'right' ? (
          <>
            {renderDoorFaces(x + 2, bodyY + 2, w * 0.64, bodyH - 4, 'drawers', 2, hasGlassTrait, 'tvc_lr')}
            {renderOpenDisplayBay(x + w * 0.68, bodyY + 2, w * 0.3, bodyH - 4, accentHex, hasLed, 'tvc_br')}
          </>
        ) : (
          <>
            {renderDoorFaces(x + 2, bodyY + 2, w * 0.3, bodyH - 4, 'door_single', 1, hasGlassTrait, 'tvc_l')}
            {renderOpenDisplayBay(x + w * 0.34, bodyY + 2.5, w * 0.32, bodyH - 5, accentHex, hasLed, 'tvc_c')}
            {renderDoorFaces(x + w * 0.68, bodyY + 2, w * 0.3, bodyH - 4, 'door_single', 1, hasGlassTrait, 'tvc_r')}
          </>
        )}
        {hasWaterfall && renderWaterfallCorners(x, bodyY, w, 4, 4, 'tvc_wf')}
        {renderFooterBase()}
      </g>
    );
  }

  // ۱۰. رندر روشویی ضدآب (تک‌لگن / دولگن، آینه گرد/آرک/مستطیل + هالو LED، قفسه باز، دو-رنگ، فلوت، پایه‌دار/معلق)
  if (uType === 'bathroom_vanity') {
    const basinCenters = traits.doubleSink ? [x + w * 0.28, x + w * 0.72] : [x + w / 2];
    const basinW = traits.doubleSink ? w * 0.3 : w * 0.48;
    const mirrorTopAvail = Math.max(20, bodyY - 8);
    return (
      <g>
        {traits.hasMirror && renderMirrorAbove(x + w / 2, bodyY - 8, w, mirrorTopAvail, traits.hasMirror, hasLed, accentHex, 'bv_m')}
        {basinCenters.map((bcx, bi) => (
          <g key={`bv_sink_${bi}`}>
            <path d={`M ${bcx} ${bodyY - 4} L ${bcx} ${bodyY - 11} Q ${bcx + 4} ${bodyY - 13} ${bcx + 6} ${bodyY - 8}`} fill="none" stroke="#cbd5e1" strokeWidth={1.6} />
            <rect x={bcx - basinW / 2} y={bodyY - 5.5} width={basinW} height={5.5} rx={2.2} fill="#ffffff" stroke="#94a3b8" strokeWidth={0.8} />
          </g>
        ))}
        <rect x={x - 1.5} y={bodyY - 1} width={w + 3} height={3.5} rx={0.6} fill={spec.countertopColorHex || '#f8fafc'} stroke="#94a3b8" strokeOpacity={0.5} strokeWidth={0.5} />
        <rect x={x} y={bodyY + 2} width={w} height={Math.max(10, bodyH - 2)} rx={1.5} fill={carcassHex} stroke="#0891b2" strokeOpacity={0.6} strokeWidth={0.8} />
        {traits.openBayPos === 'bottom' ? (
          <>
            {renderDoorFaces(x + 2, bodyY + 3, w - 4, (bodyH - 5) * 0.64, 'drawers', Math.max(1, (spec.drawerCount || 2) - 1), false, 'bvan_t')}
            {renderOpenDisplayBay(x + 2, bodyY + 3 + (bodyH - 5) * 0.66, w - 4, (bodyH - 5) * 0.32, accentHex, hasLed, 'bvan_b')}
          </>
        ) : traits.openBayPos === 'left' || traits.openBayPos === 'right' ? (
          traits.openBayPos === 'left' ? (
            <>
              {renderOpenDisplayBay(x + 2, bodyY + 3, (w - 5) * 0.3, bodyH - 5, accentHex, hasLed, 'bvan_ol')}
              {renderDoorFaces(x + 3 + (w - 5) * 0.3, bodyY + 3, (w - 5) * 0.7, bodyH - 5, 'drawers', spec.drawerCount || 2, false, 'bvan_dr')}
            </>
          ) : (
            <>
              {renderDoorFaces(x + 2, bodyY + 3, (w - 5) * 0.7, bodyH - 5, 'drawers', spec.drawerCount || 2, false, 'bvan_dl')}
              {renderOpenDisplayBay(x + 3 + (w - 5) * 0.7, bodyY + 3, (w - 5) * 0.3, bodyH - 5, accentHex, hasLed, 'bvan_or')}
            </>
          )
        ) : (
          renderDoorFaces(x + 2, bodyY + 3, w - 4, Math.max(8, bodyH - 4), spec.frontType || 'drawers', spec.drawerCount || 2, false, 'bvan')
        )}
        {traits.hasArch && renderArchValance(x + 2, bodyY + 3, w - 4, Math.min(10, bodyH * 0.25), traits.hasArch, doorHex, 'bvan_ar')}
        {renderFooterBase()}
      </g>
    );
  }

  // ۱۱. رندر کنسول آرایش آینه‌دار (آینه گرد/آرک/مستطیل + هالو LED، انواع پایه‌ها، آرک، دو-رنگ)
  if (uType === 'console_vanity') {
    const boxH = Math.max(12, h * 0.26);
    const boxY = y + h * 0.38;
    const legH = Math.max(10, y + h - (boxY + boxH));
    const mirrorMode = traits.hasMirror || 'round';
    const showLed = traits.hasLed !== false;
    return (
      <g>
        {renderMirrorAbove(x + w / 2, boxY - 2, w, boxY - y + 4, mirrorMode, showLed, accentHex, 'cv_m')}
        <rect x={x} y={boxY} width={w} height={boxH} rx={1.5} fill={doorHex} stroke="#0f172a" strokeWidth={0.8} />
        {renderDoorFaces(x + 1, boxY + 1, w - 2, boxH - 2, 'drawers', 1, false, 'cv_d')}
        <line x1={x + w / 2} y1={boxY + 1.5} x2={x + w / 2} y2={boxY + boxH - 1.5} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={0.8} />
        {traits.hasArch && renderArchValance(x + 2, boxY + boxH, w - 4, Math.min(9, legH * 0.35), traits.hasArch, doorHex, 'cv_ar')}
        {renderTableOrCabinetLegs(traits.legStyle || 'metal_slim', x, boxY + boxH, w, legH, doorHex, accentHex, showLed, 'cv_lg')}
      </g>
    );
  }

  // ۱۲. رندر اختصاصی جاکفشی و رخت‌کن ورودی (نیمکت با کوشن + قلاب لباس + آرک + آینه + اسلت + LED)
  if (uType === 'shoe_cabinet') {
    const hasBench = Boolean(traits.hasBench || (spec.height || 1850) >= 1650);
    if (hasBench) {
      const cabW = w * 0.54;
      const benchW = w - cabW;
      const seatH = Math.max(14, bodyH * 0.24);
      const topBoxH = Math.max(12, bodyH * 0.18);
      const midH = Math.max(16, bodyH - seatH - topBoxH);
      const bx = x + cabW;
      return (
        <g>
          {traits.hasCrown && renderCrownMolding(x, bodyY, w, doorHex, 'shc')}
          {/* بخش کمد جاکفشی چپ */}
          <rect x={x} y={bodyY} width={cabW} height={bodyH} rx={1.5} fill={carcassHex} stroke="#334155" strokeWidth={0.8} />
          {traits.hasMirror ? (
            renderMirrorAbove(x + cabW / 2, bodyY + bodyH - 4, cabW - 3, bodyH - 6, traits.hasMirror === 'round' ? 'rect' : traits.hasMirror, hasLed, doorHex, 'shc_dm')
          ) : (
            renderDoorFaces(x + 1.5, bodyY + 1.5, cabW - 3, bodyH - 3, 'door_double', 1, hasGlassTrait, 'shc_cab')
          )}
          {/* بخش نیمکت + رخت‌آویز راست */}
          <rect x={bx} y={bodyY} width={benchW} height={topBoxH} fill={traits.isTwoTone ? twoToneAlt : doorHex} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.7} />
          {/* پنل پشت رخت‌آویز (اسلت یا ساده) */}
          {traits.slatBackdrop ? (
            renderBackdropTexture(bx, bodyY + topBoxH, benchW, midH, true, false, accentHex, ctHex, 'shc_sl')
          ) : (
            <rect x={bx} y={bodyY + topBoxH} width={benchW} height={midH} fill="#1e293b" stroke="#334155" strokeWidth={0.6} />
          )}
          {traits.hasArch && renderArchValance(bx + 1, bodyY + topBoxH, benchW - 2, Math.min(12, midH * 0.32), traits.hasArch, doorHex, 'shc_ar')}
          {hasLed && renderLedLine(bx + 2.5, bodyY + topBoxH + 2, bx + benchW - 2.5, bodyY + topBoxH + 2, 'shc_led')}
          {/* قلاب‌های لباس */}
          {[0.25, 0.5, 0.75].map((fr, hi) => (
            <g key={`hk_${hi}`}>
              <circle cx={bx + benchW * fr} cy={bodyY + topBoxH + midH * 0.42} r={1.4} fill="#eab308" />
              <line x1={bx + benchW * fr} y1={bodyY + topBoxH + midH * 0.42} x2={bx + benchW * fr} y2={bodyY + topBoxH + midH * 0.42 + 3} stroke="#e2e8f0" strokeWidth={1} />
            </g>
          ))}
          {/* کوشن نشیمن */}
          <rect x={bx + 1} y={bottomY - seatH - 3.5} width={benchW - 2} height={4.5} rx={2} fill={accentHex !== doorHex ? accentHex : '#94a3b8'} stroke="#0f172a" strokeOpacity={0.45} strokeWidth={0.6} />
          <circle cx={bx + benchW * 0.35} cy={bottomY - seatH - 1.2} r={0.7} fill="#0f172a" fillOpacity={0.5} />
          <circle cx={bx + benchW * 0.65} cy={bottomY - seatH - 1.2} r={0.7} fill="#0f172a" fillOpacity={0.5} />
          {/* باکس کفش زیر نیمکت */}
          <rect x={bx} y={bottomY - seatH + 1} width={benchW} height={seatH - 1} fill={doorHex} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.7} />
          {renderDoorFaces(bx + 1, bottomY - seatH + 2, benchW - 2, seatH - 3, 'drawers', 1, false, 'shc_bd')}
          {renderFooterBase()}
        </g>
      );
    }
    return (
      <g>
        {traits.hasMirror && renderMirrorAbove(x + w / 2, bodyY - 2, w, Math.max(18, bodyY - 4), traits.hasMirror, hasLed, accentHex, 'shc_m')}
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, doorHex, 'shc_c')}
        <rect x={x} y={bodyY} width={w} height={bodyH} rx={1.5} fill={carcassHex} stroke="#334155" strokeWidth={0.8} />
        <rect x={x - 1} y={bodyY - 1.8} width={w + 2} height={3} fill={ctHex} />
        {traits.openBayPos === 'top' ? (
          <>
            {renderOpenDisplayBay(x + 2, bodyY + 2, w - 4, bodyH * 0.28, accentHex, hasLed, 'shc_ob')}
            {renderDoorFaces(x + 2, bodyY + 2 + bodyH * 0.3, w - 4, bodyH * 0.66, 'drawers', 3, false, 'shc_dr')}
          </>
        ) : (
          renderDoorFaces(x + 2, bodyY + 2, w - 4, bodyH - 4, spec.frontType || 'drawers', spec.drawerCount || 3, false, 'shc_std')
        )}
        {renderFooterBase()}
      </g>
    );
  }

  // ۱۳. رندر کانتر پذیرش و کافه (اسلت / مرمر / آرک / نور LED / آبشاری ۴۵° / باکس برق / دو-رنگ)
  if (uType === 'reception_counter') {
    const topH = Math.max(4.5, bodyH * 0.1);
    const sideW = hasWaterfall ? Math.max(4, topH) : 0;
    const useMarble = Boolean(traits.marbleBackdrop);
    const useSlat = Boolean(traits.slatBackdrop || !useMarble);
    return (
      <g>
        <rect x={hasWaterfall ? x : x - 2} y={bodyY} width={hasWaterfall ? w : w + 4} height={topH} rx={hasWaterfall ? 0.5 : 1.5} fill={ctHex} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.6} />
        {traits.hasPowerBox && renderPowerBox(x + w / 2, bodyY, w, 'rc_pb')}
        <rect x={x} y={bodyY + topH} width={w} height={Math.max(8, bodyH - topH)} fill={doorHex} stroke="#0f172a" strokeWidth={0.8} />
        {useMarble ? (
          renderBackdropTexture(x + sideW + 1, bodyY + topH + 1, Math.max(8, w - sideW * 2 - 2), Math.max(6, bodyH - topH - 2), false, true, accentHex, ctHex, 'rc_mb')
        ) : useSlat ? (
          Array.from({ length: Math.max(5, Math.floor((w - sideW * 2) / 6)) }).map((_, fi) => (
            <line key={`rc_sl_${fi}`} x1={x + sideW + 4 + fi * 6} y1={bodyY + topH + 2} x2={x + sideW + 4 + fi * 6} y2={bottomY - 2} stroke="#0f172a" strokeOpacity={0.34} strokeWidth={1.1} />
          ))
        ) : null}
        {/* پنل دکوراتیو دو-رنگ یا قفسه نمایشی جلوی کانتر */}
        {traits.isTwoTone && (
          <rect x={x + w * 0.2} y={bodyY + topH + 3} width={w * 0.6} height={(bodyH - topH) * 0.45} rx={1} fill={twoToneAlt} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={0.6} />
        )}
        {traits.openBayPos && (
          renderOpenDisplayBay(
            traits.openBayPos === 'left' ? x + 3 : traits.openBayPos === 'right' ? x + w * 0.68 : x + w * 0.34,
            bodyY + topH + 3,
            w * 0.28,
            Math.max(8, bodyH - topH - 6),
            accentHex,
            hasLed,
            'rc_ob'
          )
        )}
        {traits.hasArch && renderArchValance(x + 2, bodyY + topH, w - 4, Math.min(12, (bodyH - topH) * 0.3), traits.hasArch, twoToneAlt, 'rc_ar')}
        {hasWaterfall && (
          <>
            <rect x={x} y={bodyY + topH} width={sideW} height={bodyH - topH + plinthH} fill={ctHex} />
            <rect x={x + w - sideW} y={bodyY + topH} width={sideW} height={bodyH - topH + plinthH} fill={ctHex} />
            {renderWaterfallCorners(x, bodyY, w, topH, sideW, 'rc_wf')}
          </>
        )}
        {!hasWaterfall && (
          <>
            <rect x={x + 3} y={bottomY} width={Math.max(6, w - 6)} height={Math.max(4, plinthH)} fill="#0f172a" />
            {renderLedLine(x + 5, bottomY + 1.2, x + w - 5, bottomY + 1.2, 'rc_led')}
          </>
        )}
        {traits.hasLed && renderLedLine(x + 4, bodyY + topH + 1.4, x + w - 4, bodyY + topH + 1.4, 'rc_tled')}
      </g>
    );
  }

  // ۱۴. رندر کمد ریلی (۲ یا ۳ لنگه، درب آینه‌دار، شیشه دودی/برنز، دو-رنگ، قفسه باز جانبی، تاج و LED)
  if (uType === 'wardrobe_sliding' || traits.slidingDoors) {
    const doors = typeof traits.slidingDoors === 'number' ? traits.slidingDoors : (spec.width || 2000) >= 2100 ? 3 : 2;
    const hasSideBay = traits.openBayPos === 'left' || traits.openBayPos === 'right';
    const bayW = hasSideBay ? w * 0.25 : 0;
    const slX = traits.openBayPos === 'left' ? x + bayW : x;
    const slW = w - bayW;
    const dw = (slW - 4) / doors;
    const mirrorIdx = doors === 3 ? 1 : doors - 1;

    return (
      <g>
        {traits.hasCrown && renderCrownMolding(x, bodyY, w, doorHex, 'ws')}
        <rect x={x} y={bodyY} width={w} height={bodyH} fill={carcassHex} stroke="#334155" strokeWidth={0.9} />
        {traits.openBayPos === 'left' && renderOpenDisplayBay(x + 1.5, bodyY + 2, bayW - 2, bodyH - 4, accentHex, hasLed, 'ws_bl')}
        {traits.openBayPos === 'right' && renderOpenDisplayBay(x + slW + 0.5, bodyY + 2, bayW - 2, bodyH - 4, accentHex, hasLed, 'ws_br')}
        {/* ریل‌های آلومینیومی بالا و پایین */}
        <rect x={slX + 1} y={bodyY + 1} width={slW - 2} height={3} fill="#cbd5e1" />
        <rect x={slX + 1} y={bottomY - 3} width={slW - 2} height={2.5} fill="#cbd5e1" />
        {Array.from({ length: doors }).map((_, di) => {
          const dx = slX + 2 + di * dw;
          const leafW = dw + (di < doors - 1 ? 1.5 : 0);
          const leafH = Math.max(8, bodyH - 7);
          const isMirroredLeaf = Boolean(traits.hasMirrorDoor) && di === mirrorIdx;
          const isGlassLeaf = hasGlassTrait && !isMirroredLeaf;
          return (
            <g key={`ws_d_${di}`}>
              {isMirroredLeaf ? (
                <>
                  <rect x={dx} y={bodyY + 4} width={leafW} height={leafH} fill="#cbd5e1" stroke="#475569" strokeWidth={0.9} />
                  <line x1={dx + leafW * 0.2} y1={bodyY + 10} x2={dx + leafW * 0.78} y2={bodyY + leafH * 0.6} stroke="#f8fafc" strokeOpacity={0.72} strokeWidth={2.2} />
                  <line x1={dx + leafW * 0.24} y1={bodyY + leafH * 0.45} x2={dx + leafW * 0.72} y2={bodyY + leafH * 0.85} stroke="#f8fafc" strokeOpacity={0.45} strokeWidth={1.3} />
                </>
              ) : isGlassLeaf ? (
                renderGlassPane(dx, bodyY + 4, leafW, leafH, traits.glassPanes || 1, traits.glassTint || 'smoked', doorHex, `ws_gl_${di}`)
              ) : (
                <>
                  <rect
                    x={dx}
                    y={bodyY + 4}
                    width={leafW}
                    height={leafH}
                    fill={traits.isTwoTone && di % 2 === 1 ? twoToneAlt : doorHex}
                    fillOpacity={di % 2 === 0 ? 1 : 0.92}
                    stroke="#0f172a"
                    strokeWidth={0.7}
                  />
                  {traits.isTwoTone && di % 2 === 0 && (
                    <rect x={dx + 0.5} y={bodyY + 4 + leafH * 0.38} width={leafW - 1} height={leafH * 0.16} fill={twoToneAlt} />
                  )}
                </>
              )}
              {/* پروفیل دستگیره قدی آلومینیومی لبه درب */}
              <line x1={dx + 1.8} y1={bodyY + 5.5} x2={dx + 1.8} y2={bottomY - 4.5} stroke="#94a3b8" strokeWidth={1.4} />
            </g>
          );
        })}
        {hasLed && renderLedLine(slX + 4, bodyY + 4.5, slX + slW - 4, bodyY + 4.5, 'ws_led')}
        {renderFooterBase()}
      </g>
    );
  }

  // ۱۵. حالت استاندارد و انعطاف‌پذیر (زمینی، هوایی، هود، کمد، دوطبقه) با پشتیبانی کامل همه visualTraits
  const bayPos = traits.openBayPos;
  const renderStandardContent = () => {
    const cx = x + 1.2;
    const cy = bodyY + 1.2;
    const cw = Math.max(8, w - 2.4);
    const ch = Math.max(8, bodyH - 2.4);
    const defaultFront = spec.frontType || ((spec.width || 800) >= 600 ? 'door_double' : 'door_single');

    if (uType === 'hood_unit') {
      if (spec.hoodStyle === 'classic_mantle' || spec.templateId === 'ut_classic_mantle_hood') {
        const colW = Math.max(4.5, w * 0.14);
        const goldPatina = accentHex || '#c6a25c';
        return (
          <g>
            {renderCrownMolding(x, bodyY, w, doorHex, 'hd_cl')}
            <rect x={x} y={bodyY} width={w} height={bodyH * 0.56} fill={doorHex} stroke="#64748b" strokeWidth={0.7} />
            <rect x={x + colW + 2} y={bodyY + 3} width={Math.max(8, w - colW * 2 - 4)} height={bodyH * 0.42} fill={doorHex} stroke={goldPatina} strokeWidth={0.8} />
            {[x, x + w - colW].map((cx, ci) => (
              <g key={`hd_col_${ci}`}>
                <rect x={cx} y={bodyY} width={colW} height={bodyH} fill={doorHex} stroke="#64748b" strokeWidth={0.6} />
                <rect x={cx - 0.6} y={bodyY + 2} width={colW + 1.2} height={4.5} fill={goldPatina} />
              </g>
            ))}
            <line x1={x + colW + 2} y1={bodyY + bodyH * 0.58} x2={x + w - colW - 2} y2={bodyY + bodyH * 0.58} stroke="#fde047" strokeWidth={1.5} />
          </g>
        );
      }
      return (
        <g>
          {renderDoorFaces(cx, cy, cw, ch * 0.72, 'door_double', 1, isGlass, 'hd')}
          <rect x={x + 2} y={bodyY + bodyH * 0.76} width={w - 4} height={bodyH * 0.22} fill="#334155" stroke="#94a3b8" strokeWidth={0.7} />
          <line x1={x + 5} y1={bottomY - 2} x2={x + w - 5} y2={bottomY - 2} stroke="#fde047" strokeWidth={1.6} />
        </g>
      );
    }

    if (uType === 'wall_twotier') {
      const topH = ch * 0.42;
      return (
        <g>
          {renderDoorFaces(cx, cy, cw, topH, 'door_double', 1, false, 'wt_t', traits.isTwoTone ? twoToneAlt : doorHex)}
          {renderDoorFaces(cx, cy + topH + 1, cw, ch - topH - 1, 'door_double', 1, isGlass, 'wt_b')}
        </g>
      );
    }

    if (bayPos === 'left') {
      const bw = cw * 0.32;
      return (
        <g>
          {traits.hasWineRack ? renderWineRack(cx, cy, bw, ch, accentHex, 'st_wrl') : renderOpenDisplayBay(cx, cy, bw, ch, accentHex, hasLed, 'st_obl')}
          {renderDoorFaces(cx + bw + 1, cy, cw - bw - 1, ch, defaultFront, spec.drawerCount || 3, isGlass, 'st_rl')}
        </g>
      );
    }
    if (bayPos === 'right') {
      const bw = cw * 0.32;
      return (
        <g>
          {renderDoorFaces(cx, cy, cw - bw - 1, ch, defaultFront, spec.drawerCount || 3, isGlass, 'st_lr')}
          {traits.hasWineRack ? renderWineRack(cx + cw - bw, cy, bw, ch, accentHex, 'st_wrr') : renderOpenDisplayBay(cx + cw - bw, cy, bw, ch, accentHex, hasLed, 'st_obr')}
        </g>
      );
    }
    if (bayPos === 'center') {
      const sideW = cw * 0.32;
      return (
        <g>
          {renderDoorFaces(cx, cy, sideW, ch, 'door_single', 1, isGlass, 'st_cl')}
          {traits.hasWineRack ? renderWineRack(cx + sideW + 1, cy, cw - sideW * 2 - 2, ch, accentHex, 'st_wrc') : renderOpenDisplayBay(cx + sideW + 1, cy, cw - sideW * 2 - 2, ch, accentHex, hasLed, 'st_obc')}
          {renderDoorFaces(cx + cw - sideW, cy, sideW, ch, 'door_single', 1, isGlass, 'st_cr')}
        </g>
      );
    }
    if (bayPos === 'top') {
      const bh = ch * 0.3;
      return (
        <g>
          {renderOpenDisplayBay(cx, cy, cw, bh, accentHex, hasLed, 'st_obt')}
          {renderDoorFaces(cx, cy + bh + 1, cw, ch - bh - 1, defaultFront, spec.drawerCount || 3, isGlass, 'st_bt')}
        </g>
      );
    }
    if (bayPos === 'bottom') {
      const bh = ch * 0.28;
      return (
        <g>
          {renderDoorFaces(cx, cy, cw, ch - bh - 1, defaultFront, spec.drawerCount || 3, isGlass, 'st_tb')}
          {renderOpenDisplayBay(cx, cy + ch - bh, cw, bh, accentHex, hasLed, 'st_obb')}
        </g>
      );
    }

    if (traits.hasWineRack && ch >= 36) {
      const wrH = ch * 0.32;
      return (
        <g>
          {renderDoorFaces(cx, cy, cw, ch - wrH - 1, defaultFront, spec.drawerCount || 3, isGlass, 'st_wt')}
          {renderWineRack(cx + 1, cy + ch - wrH, cw - 2, wrH, accentHex, 'st_wrb')}
        </g>
      );
    }

    return renderDoorFaces(cx, cy, cw, ch, defaultFront, spec.drawerCount || 3, isGlass, 'st');
  };

  return (
    <g>
      {traits.hasMirror && renderMirrorAbove(x + w / 2, bodyY - 3, w, Math.max(18, bodyY - 5), traits.hasMirror, hasLed, accentHex, 'st_m')}
      {traits.hasCrown && renderCrownMolding(x, bodyY, w, traits.isTwoTone ? twoToneAlt : doorHex, 'st')}
      <rect x={x} y={bodyY} width={w} height={bodyH} rx={1.5} fill={carcassHex} stroke="#334155" strokeWidth={0.8} />
      {(spec.category === 'base' || spec.countertopColorHex) && (spec.countertopMaterialId || spec.countertopColorHex) && spec.category !== 'wall' && (
        <rect x={x - 1} y={bodyY - 2} width={w + 2} height={3.5} fill={ctHex} />
      )}
      {renderStandardContent()}
      {traits.hasArch && renderArchValance(x + 2, bodyY + 1.5, w - 4, Math.min(11, bodyH * 0.24), traits.hasArch, doorHex, 'st_ar')}
      {traits.hasStemware && renderStemwareRack(x + 4, bodyY + 5, w - 8, 'st_stem')}
      {hasWaterfall && renderWaterfallCorners(x, bodyY - 2, w, 4, 4, 'st_wf')}
      {(spec.hasUnderCabinetLed || (traits.hasLed && spec.category === 'wall')) &&
        renderLedLine(x + 4, bodyY + bodyH + 1.2, x + w - 4, bodyY + bodyH + 1.2, 'st_ucled')}
      {renderFooterBase()}
      {renderUtilities()}
    </g>
  );
}

function placeUnitsRow(units, startX, scale, gapPx) {
  let cursor = startX;
  return units.map((u) => {
    const uw = Math.max(14, (u.width || 600) * scale);
    const uh = Math.max(14, (u.height || (u.category === 'wall' ? 720 : 850)) * scale);
    const x = cursor;
    cursor += uw + gapPx;
    return { u, x, uw, uh };
  });
}

/**
 * تامبنیل واقعی تولیدشده از خود پروژه (تک‌یونیت یا نمای کامل آشپزخانه)
 * فوق‌العاده سبک (SVG خالص بدون فیلتر/blur برای اسکرول ۶۰fps روی ۲۴+ کارت)
 */
export function DesignRealThumb({ design, width = '100%', height = 108, radius = 8 }) {
  const vbW = 240;
  const vbH = 136;

  // حالت ۱: کل چیدمان آشپزخانه
  if (design?.scope === 'kitchen' && Array.isArray(design.units) && design.units.length > 0) {
    const kTraits = design.visualTraits || {};
    const enrichUnit = (u) => ({
      ...u,
      doorColorHex: u.doorColorHex || design.doorColorHex,
      accentColorHex: u.accentColorHex || design.accentColorHex,
      carcassColorHex: u.carcassColorHex || design.carcassColorHex,
      countertopColorHex: u.countertopColorHex || design.countertopColorHex,
      visualTraits: {
        ...(u.category === 'wall' ? { hasCrown: kTraits.hasCrown, hasLed: kTraits.hasLed } : {}),
        ...(u.category === 'island' ? { hasWaterfall: kTraits.hasWaterfall, isTwoTone: kTraits.isTwoTone, hasLed: kTraits.hasLed } : {}),
        ...(u.visualTraits || {}),
      },
    });
    const floorUnits = design.units.filter((u) => u.category !== 'wall' && u.category !== 'island').map(enrichUnit);
    const wallUnits = design.units.filter((u) => u.category === 'wall').map(enrichUnit);
    const islandUnits = design.units.filter((u) => u.category === 'island').map(enrichUnit);
    const ctHex =
      design.roomConfig?.countertopColorHex ||
      design.countertopColorHex ||
      resolveHex(design.roomConfig?.countertopMaterialId, '#1e293b');
    const bsHex =
      design.roomConfig?.backsplashColorHex ||
      design.backsplashColorHex ||
      resolveHex(design.roomConfig?.backsplashMaterialId, '#cbd5e1');

    const totalW = Math.max(2400, floorUnits.reduce((s, u) => s + (u.width || 600), 0));
    const scale = Math.min((vbW - 24) / totalW, (vbH - 24) / 2400);
    const baseLineY = vbH - 12;
    const startX = (vbW - totalW * scale) / 2;
    const placedFloor = placeUnitsRow(floorUnits, startX, scale, 1);
    const placedWall = placeUnitsRow(wallUnits, startX, scale, 1.5);

    return (
      <div style={{ width, height, borderRadius: radius, overflow: 'hidden', background: 'linear-gradient(180deg, #1e293b 0%, #0f172a 100%)', border: '1px solid rgba(148,163,184,0.2)' }}>
        <svg viewBox={`0 0 ${vbW} ${vbH}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
          {/* بین‌کابینتی پشت (با پشتیبانی رگه‌های مرمر در صورت فعال بودن) */}
          {kTraits.marbleBackdrop ? (
            renderBackdropTexture(12, baseLineY - 1450 * scale, vbW - 24, 600 * scale, false, true, bsHex, bsHex, 'k_bs')
          ) : (
            <rect x={12} y={baseLineY - 1450 * scale} width={vbW - 24} height={600 * scale} fill={bsHex} fillOpacity={0.35} />
          )}
          {/* ردیف زمینی و قدی */}
          {placedFloor.map(({ u, x, uw, uh }, idx) => (
            <g key={`fu_${idx}`}>
              <UnitElevationBody spec={u} x={x} y={baseLineY - uh} w={uw} h={uh} />
              {u.category === 'base' && (
                <rect x={x} y={baseLineY - uh - 2} width={uw + 1} height={2.5} fill={ctHex} />
              )}
            </g>
          ))}
          {/* ردیف هوایی */}
          {placedWall.map(({ u, x, uw, uh }, idx) => (
            <UnitElevationBody key={`wu_${idx}`} spec={{ ...u, category: 'wall' }} x={x} y={baseLineY - (1450 * scale + uh)} w={uw} h={uh} />
          ))}
          {/* جزیره در پیش‌زمینه (در صورت وجود) */}
          {islandUnits.slice(0, 1).map((u, idx) => {
            const uw = Math.min(vbW * 0.56, Math.max(40, (u.width || 1600) * scale * 0.9));
            const uh = Math.max(20, (u.height || 900) * scale * 0.85);
            return (
              <g key={`iu_${idx}`} opacity={0.96}>
                <UnitElevationBody spec={u} x={(vbW - uw) / 2} y={baseLineY - uh + 4} w={uw} h={uh} />
              </g>
            );
          })}
          <line x1={6} y1={baseLineY} x2={vbW - 6} y2={baseLineY} stroke="#475569" strokeWidth={1.2} />
        </svg>
      </div>
    );
  }

  // حالت ۲: یک یونیت منفرد (نمای واقعی بر اساس ابعاد، رنگ‌بندی سفارشی و ویژگی‌های بصری طرح)
  const baseSpec = design?.unitSpec || design || {};
  const spec = {
    ...baseSpec,
    doorColorHex: baseSpec.doorColorHex || design?.doorColorHex,
    accentColorHex: baseSpec.accentColorHex || design?.accentColorHex,
    carcassColorHex: baseSpec.carcassColorHex || design?.carcassColorHex,
    countertopColorHex: baseSpec.countertopColorHex || design?.countertopColorHex,
    visualTraits: {
      ...(design?.visualTraits || {}),
      ...(baseSpec.visualTraits || {}),
    },
  };
  const traits = spec.visualTraits || {};
  const uType = spec.unitType || 'base_standard';
  const realW = Math.max(300, spec.width || 800);
  const realH = Math.max(300, spec.height || 850);

  const needsMirrorRoom =
    Boolean(traits.hasMirror) &&
    uType !== 'console_vanity' &&
    uType !== 'tv_wall' &&
    !(uType === 'shoe_cabinet' && (traits.hasBench || realH >= 1650));
  const needsFaucetRoom = uType === 'bathroom_vanity' || uType === 'base_sink';
  const topReserve = needsMirrorRoom ? 38 : needsFaucetRoom ? 18 : traits.hasCrown ? 15 : 13;
  const bottomReserve = 14;

  const scale = Math.min((vbW - 42) / realW, Math.max(40, vbH - topReserve - bottomReserve) / realH);
  const drawW = Math.max(26, realW * scale);
  const drawH = Math.max(24, realH * scale);
  const startX = (vbW - drawW) / 2;
  const startY = vbH - bottomReserve - drawH;

  return (
    <div style={{ width, height, borderRadius: radius, overflow: 'hidden', background: 'linear-gradient(180deg, #1e293b 0%, #0f172a 100%)', border: '1px solid rgba(148,163,184,0.2)' }}>
      <svg viewBox={`0 0 ${vbW} ${vbH}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
        <ellipse cx={vbW / 2} cy={vbH - 11} rx={drawW * 0.55} ry={3.5} fill="rgba(0,0,0,0.4)" />
        <UnitElevationBody spec={spec} x={startX} y={startY} w={drawW} h={drawH} />
      </svg>
    </div>
  );
}

export default DesignRealThumb;
