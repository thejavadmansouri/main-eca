export interface TrimPoint2D {
  xMm: number;
  yMm: number;
}
type Point2D = TrimPoint2D;
import type {
  LinearTrimSpec,
  TrimBodyProfile,
  TrimTopCapProfile,
} from './trim-schema.js';

export interface TrimBodyProfileMeta {
  profile: TrimBodyProfile;
  labelFa: string;
  defaultDepthMm: number;
  bitCode: string;
  hasUndercut: boolean;
}

export const TRIM_BODY_PROFILES: Readonly<Record<TrimBodyProfile, TrimBodyProfileMeta>> = {
  FLAT: {
    profile: 'FLAT',
    labelFa: 'ساده تخت',
    defaultDepthMm: 0,
    bitCode: 'FLAT_0',
    hasUndercut: false,
  },
  TWO_STEP: {
    profile: 'TWO_STEP',
    labelFa: 'دو پله‌ای',
    defaultDepthMm: 6,
    bitCode: 'STEP_2_R6',
    hasUndercut: false,
  },
  THREE_STEP: {
    profile: 'THREE_STEP',
    labelFa: 'سه پله‌ای',
    defaultDepthMm: 9,
    bitCode: 'STEP_3_R9',
    hasUndercut: false,
  },
  ARCHED: {
    profile: 'ARCHED',
    labelFa: 'قوسی / هلالی',
    defaultDepthMm: 8,
    bitCode: 'COVE_R18',
    hasUndercut: false,
  },
  CLASSIC_OGEE: {
    profile: 'CLASSIC_OGEE',
    labelFa: 'ابزار کلاسیک (Ogee)',
    defaultDepthMm: 12,
    bitCode: 'OGEE_C12',
    hasUndercut: true,
  },
  FLUTED: {
    profile: 'FLUTED',
    labelFa: 'شیاردار / فلوت',
    defaultDepthMm: 5,
    bitCode: 'FLUTE_V5',
    hasUndercut: false,
  },
};

export interface TrimTopCapProfileMeta {
  profile: TrimTopCapProfile;
  labelFa: string;
  defaultBitCode: string;
}

export const TRIM_TOP_CAP_PROFILES: Readonly<Record<TrimTopCapProfile, TrimTopCapProfileMeta>> = {
  FLAT: {
    profile: 'FLAT',
    labelFa: 'تخت ساده',
    defaultBitCode: 'CAP_FLAT',
  },
  CHAMFER_45: {
    profile: 'CHAMFER_45',
    labelFa: 'پخ ۴۵ درجه',
    defaultBitCode: 'CAP_CHAMFER_45',
  },
  BULLNOSE: {
    profile: 'BULLNOSE',
    labelFa: 'گرد / بول‌نوز',
    defaultBitCode: 'CAP_BULLNOSE',
  },
  STEPPED: {
    profile: 'STEPPED',
    labelFa: 'پله‌دار',
    defaultBitCode: 'CAP_STEPPED',
  },
  CLASSIC_BIT: {
    profile: 'CLASSIC_BIT',
    labelFa: 'تیغه کلاسیک',
    defaultBitCode: 'CAP_OGEE_BIT',
  },
};

export interface MolderCutterheadMeta {
  code: string;
  labelFa: string;
  minWidthMm: number;
  maxWidthMm: number;
  minThicknessMm: number;
  maxThicknessMm: number;
  maxCutDepthMm: number;
  matchedBodyProfile?: TrimBodyProfile;
}

export const MOLDER_CUTTERHEAD_CATALOG: Readonly<Record<string, MolderCutterheadMeta>> = {
  MLD_CROWN_3STEP: {
    code: 'MLD_CROWN_3STEP',
    labelFa: 'کله‌فرز تاج سه‌پله',
    minWidthMm: 60,
    maxWidthMm: 180,
    minThicknessMm: 16,
    maxThicknessMm: 45,
    maxCutDepthMm: 14,
    matchedBodyProfile: 'THREE_STEP',
  },
  MLD_CROWN_OGEE: {
    code: 'MLD_CROWN_OGEE',
    labelFa: 'کله‌فرز تاج ابزاری کلاسیک (Ogee)',
    minWidthMm: 70,
    maxWidthMm: 200,
    minThicknessMm: 18,
    maxThicknessMm: 50,
    maxCutDepthMm: 16,
    matchedBodyProfile: 'CLASSIC_OGEE',
  },
  MLD_CROWN_2STEP: {
    code: 'MLD_CROWN_2STEP',
    labelFa: 'کله‌فرز تاج دوپله مدرن',
    minWidthMm: 40,
    maxWidthMm: 160,
    minThicknessMm: 14,
    maxThicknessMm: 40,
    maxCutDepthMm: 10,
    matchedBodyProfile: 'TWO_STEP',
  },
  MLD_PLINTH_CLASSIC: {
    code: 'MLD_PLINTH_CLASSIC',
    labelFa: 'کله‌فرز پاخور ابزاردار',
    minWidthMm: 60,
    maxWidthMm: 180,
    minThicknessMm: 16,
    maxThicknessMm: 40,
    maxCutDepthMm: 10,
    matchedBodyProfile: 'TWO_STEP',
  },
  MLD_VALANCE_50: {
    code: 'MLD_VALANCE_50',
    labelFa: 'کله‌فرز زیرچراغی ۵ سانت',
    minWidthMm: 25,
    maxWidthMm: 80,
    minThicknessMm: 14,
    maxThicknessMm: 36,
    maxCutDepthMm: 8,
    matchedBodyProfile: 'TWO_STEP',
  },
  MLD_CAP_BULLNOSE: {
    code: 'MLD_CAP_BULLNOSE',
    labelFa: 'تیغه مولدر روتاجی بول‌نوز (گرد)',
    minWidthMm: 25,
    maxWidthMm: 120,
    minThicknessMm: 16,
    maxThicknessMm: 48,
    maxCutDepthMm: 12,
  },
  MLD_CAP_OGEE: {
    code: 'MLD_CAP_OGEE',
    labelFa: 'تیغه مولدر روتاجی کلاسیک',
    minWidthMm: 30,
    maxWidthMm: 140,
    minThicknessMm: 16,
    maxThicknessMm: 50,
    maxCutDepthMm: 14,
  },
};

export interface TrimCrossSectionPart2D {
  partKey: string;
  labelFa: string;
  role: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE' | 'LINER';
  /** Closed 2D polygon in section plane: +X forward from unit front, +Y upward. */
  polygon: Point2D[];
  widthMm: number;
  thicknessMm: number;
}

export interface TrimCrossSection2D {
  /** Coordinate reference: X=0 unit front face, Y=0 unit top edge (for CROWN) or bottom edge (for PLINTH / UNDER_LIGHT). */
  parts: TrimCrossSectionPart2D[];
  unitGhostRect: { xMm: number; yMm: number; widthMm: number; heightMm: number };
  overallFaceHeightMm: number;
  overallProjectionMm: number;
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function makeRectPoly(xMin: number, yMin: number, xMax: number, yMax: number): Point2D[] {
  return [
    { xMm: r2(xMin), yMm: r2(yMin) },
    { xMm: r2(xMax), yMm: r2(yMin) },
    { xMm: r2(xMax), yMm: r2(yMax) },
    { xMm: r2(xMin), yMm: r2(yMax) },
  ];
}

function makeBodyProfilePoly(
  xBack: number,
  bodyThick: number,
  yBottom: number,
  bodyHeight: number,
  profile: TrimBodyProfile,
  depthMm: number,
): Point2D[] {
  const xFront = xBack + bodyThick;
  const d = Math.max(0, Math.min(depthMm, Math.max(0, bodyThick - 2)));
  const yTop = yBottom + bodyHeight;

  if (d <= 0.2 || profile === 'FLAT') {
    return makeRectPoly(xBack, yBottom, xFront, yTop);
  }

  if (profile === 'TWO_STEP') {
    const yMid = yBottom + bodyHeight * 0.5;
    return [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - d), yMm: r2(yBottom) },
      { xMm: r2(xFront - d), yMm: r2(yMid) },
      { xMm: r2(xFront), yMm: r2(yMid) },
      { xMm: r2(xFront), yMm: r2(yTop) },
      { xMm: r2(xBack), yMm: r2(yTop) },
    ];
  }

  if (profile === 'THREE_STEP') {
    const y1 = yBottom + bodyHeight * 0.34;
    const y2 = yBottom + bodyHeight * 0.68;
    const step1 = d;
    const step2 = d * 0.5;
    return [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - step1), yMm: r2(yBottom) },
      { xMm: r2(xFront - step1), yMm: r2(y1) },
      { xMm: r2(xFront - step2), yMm: r2(y1) },
      { xMm: r2(xFront - step2), yMm: r2(y2) },
      { xMm: r2(xFront), yMm: r2(y2) },
      { xMm: r2(xFront), yMm: r2(yTop) },
      { xMm: r2(xBack), yMm: r2(yTop) },
    ];
  }

  if (profile === 'ARCHED' || profile === 'CLASSIC_OGEE') {
    const segs = 6;
    const pts: Point2D[] = [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - d * 0.6), yMm: r2(yBottom) },
    ];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const y = yBottom + t * bodyHeight;
      const wave =
        profile === 'CLASSIC_OGEE'
          ? d * (0.5 - 0.5 * Math.cos(t * Math.PI))
          : d * Math.sin(t * Math.PI);
      pts.push({ xMm: r2(xFront - d + wave), yMm: r2(y) });
    }
    pts.push({ xMm: r2(xFront), yMm: r2(yTop) }, { xMm: r2(xBack), yMm: r2(yTop) });
    return pts;
  }

  // FLUTED: subtle front grooves representation
  return [
    { xMm: r2(xBack), yMm: r2(yBottom) },
    { xMm: r2(xFront), yMm: r2(yBottom) },
    { xMm: r2(xFront - d * 0.5), yMm: r2(yBottom + bodyHeight * 0.25) },
    { xMm: r2(xFront), yMm: r2(yBottom + bodyHeight * 0.5) },
    { xMm: r2(xFront - d * 0.5), yMm: r2(yBottom + bodyHeight * 0.75) },
    { xMm: r2(xFront), yMm: r2(yTop) },
    { xMm: r2(xBack), yMm: r2(yTop) },
  ];
}

function makeTopCapPoly(
  xBack: number,
  capDepth: number,
  yBottom: number,
  capThick: number,
  profile: TrimTopCapProfile,
): Point2D[] {
  const xFront = xBack + capDepth;
  const yTop = yBottom + capThick;
  if (profile === 'CHAMFER_45') {
    const ch = Math.min(capThick * 0.65, capDepth * 0.4);
    return [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - ch), yMm: r2(yBottom) },
      { xMm: r2(xFront), yMm: r2(yBottom + ch) },
      { xMm: r2(xFront), yMm: r2(yTop) },
      { xMm: r2(xBack), yMm: r2(yTop) },
    ];
  }
  if (profile === 'BULLNOSE') {
    const r = Math.min(capThick * 0.45, capDepth * 0.35);
    return [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - r), yMm: r2(yBottom) },
      { xMm: r2(xFront), yMm: r2(yBottom + capThick * 0.5) },
      { xMm: r2(xFront - r), yMm: r2(yTop) },
      { xMm: r2(xBack), yMm: r2(yTop) },
    ];
  }
  if (profile === 'STEPPED' || profile === 'CLASSIC_BIT') {
    const stepD = Math.min(10, capDepth * 0.35);
    const yMid = yBottom + capThick * 0.5;
    return [
      { xMm: r2(xBack), yMm: r2(yBottom) },
      { xMm: r2(xFront - stepD), yMm: r2(yBottom) },
      { xMm: r2(xFront - stepD), yMm: r2(yMid) },
      { xMm: r2(xFront), yMm: r2(yMid) },
      { xMm: r2(xFront), yMm: r2(yTop) },
      { xMm: r2(xBack), yMm: r2(yTop) },
    ];
  }
  return makeRectPoly(xBack, yBottom, xFront, yTop);
}

/**
 * Builds canonical 2D cross-section polygons relative to cabinet unit boundary.
 * Used identically for 2D CAD view, 3D ExtrudeGeometry, and DFM clearance inspection.
 */
export function buildTrimCrossSection2D(params: {
  spec: LinearTrimSpec;
  bodyCutHeightMm: number;
  bodyEffectiveThicknessMm: number;
  topCapEffectiveThicknessMm: number;
}): TrimCrossSection2D {
  const { spec, bodyCutHeightMm, bodyEffectiveThicknessMm, topCapEffectiveThicknessMm } = params;
  const parts: TrimCrossSectionPart2D[] = [];

  if (spec.trimCategory === 'UNDER_LIGHT_COVER') {
    const cov = spec.coverPanel;
    const covD = cov?.depthMm ?? 320;
    const covT = cov?.thicknessMm ?? spec.mainBody.thicknessMm;
    const frontX =
      cov?.frontFlushMode === 'FLUSH_DOOR'
        ? 18
        : cov?.frontFlushMode === 'OFFSET'
          ? (cov?.frontOffsetMm ?? 0)
          : 0;
    const backClear = cov?.backClearanceMm ?? 0;
    const effectiveCovD = r2(Math.max(10, covD + frontX - backClear));
    const xBack = frontX - effectiveCovD;
    const yBottom = -covT;
    parts.push({
      partKey: 'cover-panel',
      labelFa: 'پنل کفی‌پوش زیرکابینت',
      role: 'VISIBLE_FACADE',
      polygon: makeRectPoly(xBack, yBottom, frontX, 0),
      widthMm: effectiveCovD,
      thicknessMm: r2(covT),
    });

    if (spec.linerChannel?.enabled && spec.linerChannel.mountMode === 'RECESSED') {
      const ch = spec.linerChannel;
      const centerX =
        ch.anchorRef === 'FROM_BACK'
          ? xBack + ch.offsetMm
          : ch.anchorRef === 'CENTER'
            ? xBack + effectiveCovD / 2
            : frontX - ch.offsetMm;
      const chW = ch.widthMm;
      const chD = Math.min(covT - 1, ch.depthMm);
      let channelPoly: Point2D[];
      if (ch.sectionKind === 'FLANGED_FLUSH') {
        const fw = Math.max(chW, ch.flangeWidthMm ?? chW + 6);
        const fDepth = Math.min(Math.max(0.5, chD - 0.5), ch.flangeDepthMm ?? 2);
        channelPoly = [
          { xMm: r2(centerX - fw / 2), yMm: r2(yBottom) },
          { xMm: r2(centerX - fw / 2), yMm: r2(yBottom + fDepth) },
          { xMm: r2(centerX - chW / 2), yMm: r2(yBottom + fDepth) },
          { xMm: r2(centerX - chW / 2), yMm: r2(yBottom + chD) },
          { xMm: r2(centerX + chW / 2), yMm: r2(yBottom + chD) },
          { xMm: r2(centerX + chW / 2), yMm: r2(yBottom + fDepth) },
          { xMm: r2(centerX + fw / 2), yMm: r2(yBottom + fDepth) },
          { xMm: r2(centerX + fw / 2), yMm: r2(yBottom) },
        ];
      } else if (ch.sectionKind === 'ANGLED_45') {
        channelPoly = [
          { xMm: r2(centerX - chW / 2), yMm: r2(yBottom) },
          { xMm: r2(centerX - chW / 2 + chD * 0.5), yMm: r2(yBottom + chD) },
          { xMm: r2(centerX + chW / 2 + chD * 0.5), yMm: r2(yBottom + chD) },
          { xMm: r2(centerX + chW / 2), yMm: r2(yBottom) },
        ];
      } else {
        channelPoly = makeRectPoly(centerX - chW / 2, yBottom, centerX + chW / 2, yBottom + chD);
      }
      parts.push({
        partKey: 'liner-channel',
        labelFa: 'کانال لاینر نوری',
        role: 'LINER',
        polygon: channelPoly,
        widthMm: r2(chW),
        thicknessMm: r2(chD),
      });
    }

    if (cov && cov.frontReturnLipMm > 0 && cov.frontReturnJoin !== 'NONE') {
      const lipT = spec.mainBody.thicknessMm;
      parts.push({
        partKey: 'front-return-lip',
        labelFa: 'لبه برگشت جلوی کفی‌پوش',
        role: 'VISIBLE_FACADE',
        polygon: makeRectPoly(frontX - lipT, yBottom - cov.frontReturnLipMm, frontX, yBottom),
        widthMm: r2(cov.frontReturnLipMm),
        thicknessMm: r2(lipT),
      });
    }

    return {
      parts,
      unitGhostRect: { xMm: -covD, yMm: 0, widthMm: covD, heightMm: 180 },
      overallFaceHeightMm: r2(covT + (cov?.frontReturnLipMm ?? 0)),
      overallProjectionMm: r2(Math.max(0, frontX)),
    };
  }

  if (spec.trimCategory === 'PLINTH' || spec.trimCategory === 'UNDER_LIGHT_STRIP') {
    const isHoriz =
      spec.trimCategory === 'UNDER_LIGHT_STRIP' &&
      spec.underLightOrientation === 'HORIZONTAL_STRIP';
    const xFront = spec.setbackFromUnitFrontMm;
    const xBack = xFront - (isHoriz ? bodyCutHeightMm : bodyEffectiveThicknessMm);
    const yBottom = isHoriz ? -bodyEffectiveThicknessMm : -bodyCutHeightMm;
    const yTop = 0;

    parts.push({
      partKey: 'main-body',
      labelFa: spec.trimCategory === 'PLINTH' ? 'بدنه پاخور' : 'بدنه زیرچراغی',
      role: 'VISIBLE_FACADE',
      polygon: isHoriz
        ? makeRectPoly(xBack, yBottom, xFront, yTop)
        : makeBodyProfilePoly(
            xBack,
            bodyEffectiveThicknessMm,
            yBottom,
            bodyCutHeightMm,
            spec.mainBody.profile,
            spec.mainBody.profileDepthMm ?? TRIM_BODY_PROFILES[spec.mainBody.profile].defaultDepthMm,
          ),
      widthMm: r2(bodyCutHeightMm),
      thicknessMm: r2(bodyEffectiveThicknessMm),
    });

    if (spec.backer.mode !== 'NONE') {
      const bW = spec.backer.widthMm;
      const bT = spec.backer.thicknessMm;
      parts.push({
        partKey: 'backer',
        labelFa: 'پشت‌کار / قید اتصال',
        role: spec.backer.visibleToFinish ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        polygon: makeRectPoly(xBack - bW, yTop - bT, xBack, yTop),
        widthMm: r2(bW),
        thicknessMm: r2(bT),
      });
    }

    if (spec.linerChannel?.enabled) {
      const ch = spec.linerChannel;
      const yLinerTop =
        ch.anchorRef === 'BOTTOM'
          ? yBottom + ch.offsetMm + ch.widthMm
          : yTop - ch.offsetMm;
      const chD = ch.mountMode === 'RECESSED' ? Math.max(2, ch.depthMm) : 4;
      parts.push({
        partKey: 'liner-channel',
        labelFa: 'لاینر نوری',
        role: 'LINER',
        polygon: makeRectPoly(xFront - (ch.mountMode === 'RECESSED' ? chD : 0), yLinerTop - ch.widthMm, xFront + (ch.mountMode === 'SURFACE' ? chD : 0), yLinerTop),
        widthMm: r2(ch.widthMm),
        thicknessMm: r2(chD),
      });
    }

    const minY = Math.min(...parts.flatMap(p => p.polygon.map(pt => pt.yMm)));
    const maxY = Math.max(...parts.flatMap(p => p.polygon.map(pt => pt.yMm)));
    const maxX = Math.max(0, ...parts.flatMap(p => p.polygon.map(pt => pt.xMm)));
    return {
      parts,
      unitGhostRect:
        spec.trimCategory === 'PLINTH'
          ? { xMm: -320, yMm: 0, widthMm: 320, heightMm: 220 }
          : { xMm: -320, yMm: 0, widthMm: 320, heightMm: 200 },
      overallFaceHeightMm: r2(maxY - minY),
      overallProjectionMm: r2(maxX),
    };
  }

  // CROWN
  const xBack = spec.setbackFromUnitFrontMm - bodyEffectiveThicknessMm;
  const xFront = spec.setbackFromUnitFrontMm;
  const hasUnderCrown = spec.underCrown.mode !== 'NONE';
  const underOffsetY = hasUnderCrown ? spec.underCrown.thicknessMm : 0;
  const yBodyBottom = underOffsetY;
  const yBodyTop = yBodyBottom + bodyCutHeightMm;
  const depthMm =
    spec.mainBody.profileDepthMm ?? TRIM_BODY_PROFILES[spec.mainBody.profile].defaultDepthMm;

  parts.push({
    partKey: 'main-body',
    labelFa: 'بدنه اصلی تاج',
    role: 'VISIBLE_FACADE',
    polygon: makeBodyProfilePoly(
      xBack,
      bodyEffectiveThicknessMm,
      yBodyBottom,
      bodyCutHeightMm,
      spec.mainBody.profile,
      depthMm,
    ),
    widthMm: r2(bodyCutHeightMm),
    thicknessMm: r2(bodyEffectiveThicknessMm),
  });

  if (spec.topCap.mode !== 'NONE') {
    const capXBack = xFront + spec.topCap.overhangFrontMm - spec.topCap.depthMm;
    parts.push({
      partKey: 'top-cap',
      labelFa: 'روتاجی',
      role: 'VISIBLE_FACADE',
      polygon: makeTopCapPoly(
        capXBack,
        spec.topCap.depthMm,
        yBodyTop,
        topCapEffectiveThicknessMm,
        spec.topCap.profile,
      ),
      widthMm: r2(spec.topCap.depthMm),
      thicknessMm: r2(topCapEffectiveThicknessMm),
    });
  }

  if (spec.underCrown.mode !== 'NONE') {
    const uW = spec.underCrown.widthMm;
    const uT = spec.underCrown.thicknessMm;
    const uXBack = spec.underCrown.mode === 'COMBINED_L_BACKER' ? Math.min(-uW, xFront - uW) : xBack - (uW - bodyEffectiveThicknessMm);
    parts.push({
      partKey: 'under-crown',
      labelFa: spec.underCrown.mode === 'COMBINED_L_BACKER' ? 'زیرتاجی و پشت‌تاجی L' : 'زیرتاجی',
      role: spec.underCrown.visibleToFinish ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
      polygon: makeRectPoly(uXBack, 0, xFront, uT),
      widthMm: r2(xFront - uXBack),
      thicknessMm: r2(uT),
    });
  }

  if (spec.backer.mode !== 'NONE' && spec.underCrown.mode !== 'COMBINED_L_BACKER') {
    const bW = spec.backer.widthMm;
    const bT = spec.backer.thicknessMm;
    const bPoly =
      spec.backer.mode === 'GLUED_UNDER'
        ? makeRectPoly(xBack - bW, 0, xBack, bT)
        : makeRectPoly(xBack - bW, yBodyTop - bT, xBack, yBodyTop);
    parts.push({
      partKey: 'backer',
      labelFa: 'پشت‌تاجی',
      role: spec.backer.visibleToFinish ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
      polygon: bPoly,
      widthMm: r2(bW),
      thicknessMm: r2(bT),
    });
  }

  const minY = Math.min(...parts.flatMap(p => p.polygon.map(pt => pt.yMm)));
  const maxY = Math.max(...parts.flatMap(p => p.polygon.map(pt => pt.yMm)));
  const maxX = Math.max(0, ...parts.flatMap(p => p.polygon.map(pt => pt.xMm)));

  return {
    parts,
    unitGhostRect: { xMm: -320, yMm: -220, widthMm: 320, heightMm: 220 },
    overallFaceHeightMm: r2(maxY - minY),
    overallProjectionMm: r2(maxX),
  };
}
