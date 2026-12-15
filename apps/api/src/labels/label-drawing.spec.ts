import {
  buildCncDrawingSvg,
  deriveCncDrawingSpec,
  rasterizeCncSvgToBitmap,
  renderCncDrawingBitmap,
} from './label-drawing';

describe('label-drawing (monochrome 2D CNC drawing & sharp rasterization)', () => {
  const sampleVGrooveSnapshot = {
    templateCode: 'KD-DOOR-GROOVE-V',
    templateVersion: '1.0.0',
    style: 'GROOVE_V',
    params: {
      width: 396,
      height: 716,
      grooveCount: 5,
      grooveMargin: 45,
      grooveProfile: 'V',
    },
    geometry: {
      widthMm: 396,
      heightMm: 716,
      unit: 'mm',
      origin: 'TOP_LEFT',
      axes: 'X_RIGHT_Y_DOWN',
      primitives: [
        { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 396, h: 716 },
        { id: 'g1', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 45, y1: 45, x2: 45, y2: 671 },
        { id: 'g2', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 121.5, y1: 45, x2: 121.5, y2: 671 },
        { id: 'g3', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 198, y1: 45, x2: 198, y2: 671 },
        { id: 'g4', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 274.5, y1: 45, x2: 274.5, y2: 671 },
        { id: 'g5', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 351, y1: 45, x2: 351, y2: 671 },
      ],
    },
    cncOps: [
      {
        id: 'cnc-leaf',
        partKey: 'leaf',
        face: 'FRONT',
        type: 'GROOVE',
        label: 'شیار روی لنگه',
        geometryIds: ['g1', 'g2', 'g3', 'g4', 'g5'],
        depthMm: 6,
        depthSource: 'TECH_APPROVED',
        toolFamily: 'V_BIT',
      },
    ],
  };

  it('derives groove type, count, margin, pitch, approved depth, toolFamily, and Persian spec', () => {
    const spec = deriveCncDrawingSpec(sampleVGrooveSnapshot);

    expect(spec.widthMm).toBe(396);
    expect(spec.heightMm).toBe(716);
    expect(spec.grooveTypeLabel).toBe('V');
    expect(spec.direction).toBe('V');
    expect(spec.count).toBe(5);
    expect(spec.edgeMarginMm).toBe(45);
    expect(spec.pitchMm).toBe(76.5);
    expect(spec.frameOffsets).toBeNull();
    expect(spec.depthMm).toBe(6);
    expect(spec.toolFamily).toBe('V_BIT');
    expect(spec.specLine).toBe('شیار V ×۵ · لبه ۴۵ · گام ۷۶٫۵ · عمق ۶');
  });

  it('extracts horizontal U grooves with SOURCE_FILE depth and omits depth when UNSET or MODEL_FORMULA', () => {
    const uGrooveSourceFile = {
      style: 'GROOVE_H',
      geometry: {
        widthMm: 800,
        heightMm: 400,
        primitives: [
          { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 800, h: 400 },
          { id: 'g1', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 40, y1: 60, x2: 760, y2: 60 },
          { id: 'g2', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 40, y1: 200, x2: 760, y2: 200 },
          { id: 'g3', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 40, y1: 340, x2: 760, y2: 340 },
        ],
      },
      cncOps: [
        {
          id: 'op-1',
          type: 'GROOVE',
          depthMm: 4.5,
          depthSource: 'SOURCE_FILE',
          toolFamily: 'BALL_NOSE',
        },
      ],
    };

    const uSpec = deriveCncDrawingSpec(uGrooveSourceFile);
    expect(uSpec.grooveTypeLabel).toBe('U');
    expect(uSpec.direction).toBe('H');
    expect(uSpec.count).toBe(3);
    expect(uSpec.edgeMarginMm).toBe(60);
    expect(uSpec.pitchMm).toBe(140);
    expect(uSpec.depthMm).toBe(4.5);
    expect(uSpec.specLine).toBe('شیار U ×۳ · لبه ۶۰ · گام ۱۴۰ · عمق ۴٫۵');

    // UNSET or MODEL_FORMULA depth must NOT be displayed
    const flatUnset = {
      ...uGrooveSourceFile,
      cncOps: [
        {
          id: 'op-1',
          type: 'GROOVE',
          depthMm: 5,
          depthSource: 'UNSET',
          toolFamily: 'END_MILL',
        },
      ],
    };
    const flatSpec = deriveCncDrawingSpec(flatUnset);
    expect(flatSpec.grooveTypeLabel).toBe('flat');
    expect(flatSpec.depthMm).toBeNull();
    expect(flatSpec.specLine).toBe('شیار flat ×۳ · لبه ۶۰ · گام ۱۴۰');

    const formulaOnly = {
      ...uGrooveSourceFile,
      cncOps: [
        {
          id: 'op-1',
          type: 'GROOVE',
          depthMm: 8,
          depthSource: 'MODEL_FORMULA',
          toolFamily: 'END_MILL',
        },
      ],
    };
    expect(deriveCncDrawingSpec(formulaOnly).depthMm).toBeNull();
  });

  it('extracts frameOffsets for SHAKER_CNC and asymmetric frames, and distinguishes pockets and profiles', () => {
    const shakerCnc = {
      style: 'SHAKER_CNC',
      geometry: {
        widthMm: 400,
        heightMm: 716,
        primitives: [
          { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 400, h: 716 },
          { id: 'pkt', kind: 'rect', layer: 'POCKET', role: 'pocket', x: 65, y: 65, w: 270, h: 586 },
        ],
      },
      cncOps: [
        {
          id: 'cnc-shaker-pocket',
          type: 'POCKET',
          label: 'پاکت‌تراشی قاب یک‌تکه CNC',
          depthMm: 5,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'END_MILL',
        },
      ],
    };
    const shakerSpec = deriveCncDrawingSpec(shakerCnc);
    expect(shakerSpec.grooveTypeLabel).toBe('frame');
    expect(shakerSpec.frameOffsets).toEqual({ left: 65, top: 65, right: 65, bottom: 65 });
    expect(shakerSpec.depthMm).toBe(5);
    expect(shakerSpec.specLine).toBe('قاب ۶۵ · عمق ۵');

    const asymFrame = {
      style: 'SHAKER',
      geometry: {
        widthMm: 450,
        heightMm: 720,
        primitives: [
          { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 450, h: 720 },
          {
            id: 'inner',
            kind: 'polyline',
            layer: 'INNER',
            role: 'cut',
            closed: true,
            points: [
              [60, 70],
              [390, 70],
              [390, 630],
              [60, 630],
            ],
          },
        ],
      },
      cncOps: [],
    };
    const asymSpec = deriveCncDrawingSpec(asymFrame);
    expect(asymSpec.grooveTypeLabel).toBe('frame');
    expect(asymSpec.frameOffsets).toEqual({ left: 60, top: 70, right: 60, bottom: 90 });
    expect(asymSpec.specLine).toBe('قاب ۶۰/۷۰/۶۰/۹۰');

    const localizedPocket = {
      style: 'FLAT',
      geometry: {
        widthMm: 400,
        heightMm: 720,
        primitives: [
          { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 400, h: 720 },
          { id: 'lock-pkt', kind: 'rect', layer: 'POCKET', role: 'pocket', x: 18, y: 300, w: 36, h: 120 },
        ],
      },
      cncOps: [
        {
          id: 'pkt-op',
          type: 'POCKET',
          label: 'پاکت قفل',
          depthMm: 12,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'END_MILL',
        },
      ],
    };
    const pocketSpec = deriveCncDrawingSpec(localizedPocket);
    expect(pocketSpec.grooveTypeLabel).toBe('pocket');
    expect(pocketSpec.frameOffsets).toBeNull();
    expect(pocketSpec.specLine).toBe('پاکت · لبه ۱۸ · عمق ۱۲');

    const archProfile = {
      style: 'ARCH_CROWN',
      geometry: {
        widthMm: 600,
        heightMm: 900,
        primitives: [
          {
            id: 'out',
            kind: 'polyline',
            layer: 'OUTLINE',
            role: 'cut',
            closed: true,
            points: [
              [0, 900],
              [0, 120],
              [300, 0],
              [600, 120],
              [600, 900],
            ],
          },
        ],
      },
      cncOps: [
        {
          id: 'cnc-crown',
          type: 'PROFILE',
          label: 'دوربری قوس تاج',
          depthMm: 18,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'FORM_CUTTER',
        },
      ],
    };
    const profileSpec = deriveCncDrawingSpec(archProfile);
    expect(profileSpec.grooveTypeLabel).toBe('profile');
    expect(profileSpec.specLine).toBe('پروفیل · عمق ۱۸');
  });

  it('builds pure black & white SVG with W/H and placement dimensions in LTR monospace', () => {
    const spec = deriveCncDrawingSpec(sampleVGrooveSnapshot);
    const svg = buildCncDrawingSvg(spec, { widthDots: 208, heightDots: 192 });

    expect(svg).toContain('<svg ');
    expect(svg).toContain('width="208" height="192"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('stroke="#000000"');

    // Pure monochrome check: only #ffffff and #000000 hex colors allowed
    const hexColors = Array.from(
      new Set((svg.match(/#[0-9a-fA-F]{3,8}/g) ?? []).map((c) => c.toLowerCase())),
    );
    expect(hexColors.sort()).toEqual(['#000000', '#ffffff']);

    // Dimension labels in clean LTR monospace numbers
    expect(svg).toContain('font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace"');
    expect(svg).toContain('>396</text>');
    expect(svg).toContain('>716</text>');
    expect(svg).toContain('>45</text>');
    expect(svg).toContain('>76.5</text>');
  });

  it('rasterizes the B&W SVG via sharp to a valid 1-bit TSPL BITMAP buffer', async () => {
    const { bitmap, svg } = await renderCncDrawingBitmap(sampleVGrooveSnapshot, {
      widthDots: 208,
      heightDots: 192,
    });

    expect(bitmap.widthBytes).toBe(26); // Math.ceil(208 / 8)
    expect(bitmap.height).toBe(192);
    expect(bitmap.data.length).toBe(26 * 192);

    // Top-left corner pixel is white background -> bit 7 of byte 0 is 1
    expect((bitmap.data[0]! & 0x80) !== 0).toBe(true);

    // Verify buffer contains both white (0xff) and black-ink (bits cleared) bytes
    let whiteBytes = 0;
    let inkedBytes = 0;
    for (const byte of bitmap.data) {
      if (byte === 0xff) whiteBytes++;
      if (byte < 0xff) inkedBytes++;
    }
    expect(whiteBytes).toBeGreaterThan(100);
    expect(inkedBytes).toBeGreaterThan(100);

    // Direct rasterizeCncSvgToBitmap matches dimensions
    const direct = await rasterizeCncSvgToBitmap(svg, 208, 192);
    expect(direct.data.equals(bitmap.data)).toBe(true);
  });
});
