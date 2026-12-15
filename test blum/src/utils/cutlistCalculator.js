/**
 * محاسبات مهندسی لیست برش قطعات، نوار PVC و یراق‌آلات (Cut List & BOM Engine)
 */
import { getPlusChoobDoorByCode } from './plusChoobCatalog.js';
import { computePolyboardFrontDimensions } from './unitTemplateEngine.js';
import { evaluatePartRouting } from './workflowGenerator.js';

export function calculateCabinetParts(state) {
  const W = state.cabWidth;
  const H = state.cabHeight;
  const D = state.cabDepth;
  const T = state.cabThickness;
  const G = state.insetGapMm ?? state.cabDoorGap ?? 2;
  const centerGap = state.centerGapMm ?? 3;
  const cabType = state.cabType || 'base';
  const topConstruction = state.topConstruction || (cabType === 'base' ? 'stretchers' : 'full_top');
  const topPriority = state.topPriority || 'between_sides';
  const bottomPriority = state.bottomPriority || 'between_sides';
  const backConstruction = state.backConstruction || 'grooved';
  const backGrooveDepthMm = state.backGrooveDepthMm ?? 8;
  const backGrooveOffsetMm = state.backGrooveOffsetMm ?? 16;
  const backThickness = state.cabBackThickness ?? 4;
  const shelfSetbackMm = state.shelfSetbackMm ?? 10;
  const overlayMode = state.overlayMode || state.cabDoorType || 'full_overlay';
  const plinthH = cabType === 'base' ? (state.plinthHeight ?? 100) : 0;
  const frontType = state.frontType || 'door_single';
  const drawerCount = state.drawerCount || 3;
  const shelvesCount = state.shelvesCount ?? 1;
  const hasPartition = !!state.hasPartition;

  // ارتفاع مفید یونیت بدون پاخور
  const carcassH = H - plinthH;
  const bottomW = W - 2 * T;
  const sideH = Math.max(
    100,
    carcassH - (topPriority === 'over_sides' ? T : 0) - (bottomPriority === 'under_sides' ? T : 0),
  );
  const bottomDeckW = bottomPriority === 'under_sides' ? W : bottomW;
  const topDeckW = topPriority === 'over_sides' ? W : bottomW;

  const needsBackGroove = backConstruction === 'grooved';
  const needsBackRebate = backConstruction === 'rebated';
  const hasBackCnc = needsBackGroove || needsBackRebate;
  const makeBackGroove = (spanLen, tag) => {
    if (needsBackGroove) {
      return [
        {
          id: `cab_back_groove_${tag}`,
          label: 'شیار فیبر پشت',
          type: 'GROOVE',
          face: 'BACK',
          path: [{ x: backGrooveOffsetMm, y: 0 }, { x: backGrooveOffsetMm, y: Math.round(spanLen) }],
          width: Math.max(4, backThickness),
          depth: backGrooveDepthMm,
        },
      ];
    }
    if (needsBackRebate) {
      return [
        {
          id: `cab_back_rebate_${tag}`,
          label: 'فاق پله فیبر پشت (CNC)',
          type: 'POCKET',
          face: 'BACK',
          path: [{ x: 0, y: 0 }, { x: 0, y: Math.round(spanLen) }],
          width: Math.max(4, backThickness + 1),
          depth: backGrooveDepthMm,
        },
      ];
    }
    return [];
  };

  const parts = [];

  // بررسی جهت رگه چوب برای مجاز بودن چرخش
  const isWoodDoor = state.materialType && state.materialType !== 'solid';

  // ۱. دیواره‌های چپ و راست (۲ عدد)
  parts.push({
    name: 'دیواره طرفین (Gables)',
    role: 'carcass',
    count: 2,
    length: sideH,
    width: D,
    thickness: T,
    material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
    materialId: 'white_16',
    materialType: 'melamine_mdf',
    finish: 'none',
    grooves: makeBackGroove(sideH, 'gable'),
    features: {
      hasCNC: hasBackCnc,
      cncType: hasBackCnc ? 'door_design' : null,
      pvcEdgesCount: 3,
      hasMiter45: false,
      hasBackGroove: hasBackCnc,
      hasHingeDrill: false,
    },
    pvc2mm: sideH, // لبه جلو
    pvc1mm: 2 * D, // لبه‌های بالا و پایین
    edges: { top: 1, bottom: 1, left: 2, right: 0 },
    allowRotation: true,
  });

  // ۲. کف یونیت (۱ عدد)
  parts.push({
    name: 'کف یونیت (Deck)',
    role: 'carcass',
    count: 1,
    width: bottomDeckW,
    height: D,
    length: D,
    thickness: T,
    material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
    materialId: 'white_16',
    materialType: 'melamine_mdf',
    finish: 'none',
    grooves: makeBackGroove(bottomDeckW, 'deck'),
    features: {
      hasCNC: hasBackCnc,
      cncType: hasBackCnc ? 'door_design' : null,
      pvcEdgesCount: 1,
      hasMiter45: false,
      hasBackGroove: hasBackCnc,
      hasHingeDrill: false,
    },
    pvc2mm: bottomDeckW, // لبه جلو
    pvc1mm: 0,
    edges: { top: true, bottom: false, left: false, right: false },
    edgeThickness: 2,
    allowRotation: true,
  });

  // ۳. سقف یونیت یا قیدهای دوبل
  if (topConstruction === 'full_top') {
    parts.push({
      name: 'سقف یونیت (Top Deck)',
      role: 'carcass',
      count: 1,
      width: topDeckW,
      height: D,
      length: D,
      thickness: T,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      grooves: makeBackGroove(topDeckW, 'top'),
      features: {
        hasCNC: hasBackCnc,
        cncType: hasBackCnc ? 'door_design' : null,
        pvcEdgesCount: 1,
        hasMiter45: false,
        hasBackGroove: hasBackCnc,
      },
      pvc2mm: topDeckW,
      pvc1mm: 0,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 2,
      allowRotation: true,
    });
  } else {
    // دو عدد قید ۱۰۰ میلیمتری برای کابینت زمینی
    parts.push({
      name: 'قیدهای سقف (Stretchers)',
      role: 'carcass',
      count: 2,
      width: topDeckW,
      height: 100,
      length: 100,
      thickness: T,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      grooves: [],
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
        hasBackGroove: false,
      },
      pvc2mm: 0,
      pvc1mm: topDeckW,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 1,
      allowRotation: true,
    });
  }

  // ۴. دیواره وسط (پارتیشن)
  const innerH = carcassH - (topConstruction === 'full_top' ? 2 * T : T);
  if (hasPartition) {
    parts.push({
      name: 'دیواره وسط (Partition)',
      role: 'carcass',
      count: 1,
      length: innerH,
      width: D - 20,
      thickness: T,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      grooves: [],
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
        hasBackGroove: false,
      },
      pvc2mm: innerH,
      pvc1mm: 0,
      edges: { top: false, bottom: false, left: true, right: false },
      edgeThickness: 2,
      allowRotation: true,
    });
  }

  // ۵. طبقات متحرک
  if (shelvesCount > 0) {
    const singleShelfW = hasPartition
      ? Math.round((bottomW - T) / 2) - 4
      : bottomW - 4;
    const totalShelves = hasPartition ? shelvesCount * 2 : shelvesCount;
    const backClearance = backConstruction === 'grooved' ? 20 : backConstruction === 'overlay_nailed' ? 0 : 10;
    const shelfDepth = Math.max(100, D - backClearance - shelfSetbackMm);

    parts.push({
      name: 'طبقات متحرک (Shelves)',
      role: 'carcass',
      count: totalShelves,
      width: singleShelfW,
      height: shelfDepth,
      length: shelfDepth,
      thickness: T,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      grooves: [],
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
        hasBackGroove: false,
      },
      pvc2mm: singleShelfW,
      pvc1mm: 0,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 2,
      allowRotation: true,
    });
  }

  // ۶. فیبر پشت (بدون نوار PVC و بدون CNC)
  let backPanelW;
  let backPanelH;
  let backPanelName;
  if (backConstruction === 'grooved') {
    backPanelW = bottomW + 2 * backGrooveDepthMm - 4;
    backPanelH = carcassH - 2 * T + 2 * backGrooveDepthMm - 4;
    backPanelName = `فیبر پشت ${backThickness} میل (شیارخورده)`;
  } else if (backConstruction === 'rebated') {
    backPanelW = bottomW + 2 * backGrooveDepthMm - 2;
    backPanelH = carcassH - 2 * T + 2 * backGrooveDepthMm - 2;
    backPanelName = `فیبر پشت ${backThickness} میل (فاق‌دار)`;
  } else if (backConstruction === 'inset') {
    backPanelW = bottomW - 2;
    backPanelH = innerH - 2;
    backPanelName = `فیبر پشت ${backThickness} میل (توکار)`;
  } else {
    backPanelW = W - 4;
    backPanelH = carcassH - 4;
    backPanelName = `فیبر پشت ${backThickness} میل (روکوب پشت)`;
  }
  parts.push({
    name: backPanelName,
    role: 'back_panel',
    count: 1,
    length: backPanelH,
    width: backPanelW,
    thickness: backThickness,
    material: 'فیبر پشت ۳ یا ۴ میل',
    materialId: 'fiber_4',
    materialType: 'hdf_back',
    finish: 'none',
    grooves: [],
    holes: [],
    isCnc: false,
    skipPvc: true,
    features: {
      hasCNC: false,
      pvcEdgesCount: 0,
      hasMiter45: false,
      hasBackGroove: false,
      hasHingeDrill: false,
    },
    pvc2mm: 0,
    pvc1mm: 0,
    edges: { top: false, bottom: false, left: false, right: false },
    allowRotation: true,
  });

  // ۷. پاخور جلو (در صورت زمینی بودن)
  const frontMatId = isWoodDoor ? (state.materialType === 'walnut' ? 'walnut_18' : 'oak_18') : 'white_16';
  const frontMatLabel = isWoodDoor ? (frontMatId === 'walnut_18' ? 'گردو طبیعی / روکش چوب (۱۸ میل)' : 'بلوط طبیعی / روکش چوب (۱۸ میل)') : 'ام‌دی‌اف سفید صابونی (۱۶ میل)';

  if (cabType === 'base' && plinthH > 0) {
    parts.push({
      name: 'پاخور جلو (Plinth)',
      role: 'filler',
      count: 1,
      width: W,
      height: plinthH,
      length: plinthH,
      thickness: T,
      material: frontMatLabel,
      materialId: frontMatId,
      materialType: 'melamine_mdf',
      finish: 'none',
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
      },
      pvc2mm: W,
      pvc1mm: 0,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 2,
      allowRotation: true,
    });
  }

  // ۸. درب‌ها یا کشوها (Fronts) — با محاسبات دقیق Polyboard Overlay
  const frontDims = computePolyboardFrontDimensions({
    outerW: W,
    outerH: carcassH,
    thickness: T,
    overlayMode,
    overlayLeftMm: state.overlayLeftMm,
    overlayRightMm: state.overlayRightMm,
    overlayTopMm: state.overlayTopMm,
    overlayBottomMm: state.overlayBottomMm,
    centerGapMm: centerGap,
    insetGapMm: G,
    doorCount: frontType === 'door_double' ? 2 : 1,
    hingeSide: state.hingeSide || 'left',
  });
  const totalFrontW = frontDims.totalFrontW;
  const totalFrontH = frontDims.totalFrontH;
  const hingeCranking = frontDims.hingeCranking;

  const doorModelCode = state.doorModelCode || '';
  const ralCode = state.ralCode || '';
  const ralNameFa = state.ralNameFa || '';
  const colorAssignMode = state.colorAssignMode || 'UNASSIGNED';
  const plusDoor = doorModelCode ? getPlusChoobDoorByCode(doorModelCode) : null;

  const doorHasCnc = Boolean(doorModelCode) || Boolean(state.style && state.style !== 'flat');
  const doorMatType = isWoodDoor ? 'wood_veneer' : (doorHasCnc ? 'raw_mdf' : 'melamine_mdf');
  const doorFinishType = isWoodDoor
    ? 'wood_coating'
    : plusDoor
      ? (plusDoor.supportsPolyurethane ? 'polyurethane' : 'membrane')
      : (doorHasCnc ? 'membrane' : 'none');
  const doorPvcCount = isWoodDoor || !doorHasCnc
    ? 4
    : plusDoor
      ? (plusDoor.supportsPolyurethane ? 4 : 0)
      : 0; // ممبران نوار نمی‌خورد

  const frontNotes = [
    doorModelCode ? `مدل: ${doorModelCode}` : '',
    ralCode ? `رنگ: ${ralCode}${ralNameFa ? ` (${ralNameFa})` : ''}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const frontMeta = {
    doorModelCode: doorModelCode || null,
    ralCode: ralCode || null,
    ralNameFa: ralNameFa || null,
    colorAssignMode,
    color: state.color,
    style: state.style,
    ...(frontNotes ? { notes: frontNotes } : {}),
  };
  const frontLabelSuffix = doorModelCode || state.style;

  if (frontType === 'door_single') {
    parts.push({
      name: `درب تک لنگه (${frontLabelSuffix})`,
      role: 'door',
      count: 1,
      length: totalFrontH,
      width: totalFrontW,
      thickness: state.thickness || 18,
      material: frontMatLabel,
      materialId: frontMatId,
      materialType: doorMatType,
      finish: doorFinishType,
      ...frontMeta,
      features: {
        hasCNC: doorHasCnc,
        cncType: 'door_design',
        pvcEdgesCount: doorPvcCount,
        hasMiter45: false,
        hasHingeDrill: true,
      },
      pvc2mm: doorPvcCount > 0 ? 2 * (totalFrontH + totalFrontW) : 0,
      pvc1mm: 0,
      edges: {
        top: doorPvcCount > 0,
        bottom: doorPvcCount > 0,
        left: doorPvcCount > 0,
        right: doorPvcCount > 0,
      },
      edgeThickness: 2,
      isDoor: true,
      allowRotation: !isWoodDoor,
    });
  } else if (frontType === 'door_double') {
    const singleDoorW = frontDims.singleDoorW;
    parts.push({
      name: `درب دو لنگه (${frontLabelSuffix})`,
      role: 'door',
      count: 2,
      length: totalFrontH,
      width: singleDoorW,
      thickness: state.thickness || 18,
      material: frontMatLabel,
      materialId: frontMatId,
      materialType: doorMatType,
      finish: doorFinishType,
      ...frontMeta,
      features: {
        hasCNC: doorHasCnc,
        cncType: 'door_design',
        pvcEdgesCount: doorPvcCount,
        hasMiter45: false,
        hasHingeDrill: true,
      },
      pvc2mm: doorPvcCount > 0 ? 2 * (totalFrontH + singleDoorW) : 0,
      pvc1mm: 0,
      edges: {
        top: doorPvcCount > 0,
        bottom: doorPvcCount > 0,
        left: doorPvcCount > 0,
        right: doorPvcCount > 0,
      },
      edgeThickness: 2,
      isDoor: true,
      allowRotation: !isWoodDoor,
    });
  } else if (frontType === 'drawers') {
    const drawerH = Math.round(((totalFrontH - (drawerCount - 1) * centerGap) / drawerCount) * 10) / 10;
    // نمای کشو
    parts.push({
      name: `نمای کشو (${frontLabelSuffix})`,
      role: 'drawer_front',
      count: drawerCount,
      length: drawerH,
      width: totalFrontW,
      thickness: state.thickness || 18,
      material: frontMatLabel,
      materialId: frontMatId,
      materialType: doorMatType,
      finish: doorFinishType,
      ...frontMeta,
      features: {
        hasCNC: doorHasCnc,
        cncType: 'door_design',
        pvcEdgesCount: doorPvcCount,
        hasMiter45: false,
      },
      pvc2mm: doorPvcCount > 0 ? 2 * (drawerH + totalFrontW) : 0,
      pvc1mm: 0,
      edges: {
        top: doorPvcCount > 0,
        bottom: doorPvcCount > 0,
        left: doorPvcCount > 0,
        right: doorPvcCount > 0,
      },
      edgeThickness: 2,
      isDoor: true,
      allowRotation: !isWoodDoor,
    });

    // قطعات بدنه باکس داخلی کشوها (دیواره‌ها، جلو، عقب، کف)
    const boxDepth = Math.min(500, D - 60);
    const boxInnerW = bottomW - 26; // کسر ۲۶ میلیمتر فضای ریل تاندم/ساچمه‌ای
    const boxH = Math.round(drawerH * 0.65);

    parts.push({
      name: 'دیواره کناری باکس کشو',
      role: 'carcass',
      count: drawerCount * 2,
      width: boxDepth,
      height: boxH,
      length: boxH,
      thickness: 16,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
      },
      pvc2mm: 0,
      pvc1mm: boxDepth,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 1,
      allowRotation: true,
    });

    parts.push({
      name: 'پشت و جلوی باکس کشو',
      role: 'carcass',
      count: drawerCount * 2,
      width: boxInnerW - 32,
      height: boxH,
      length: boxH,
      thickness: 16,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      features: {
        hasCNC: false,
        pvcEdgesCount: 1,
        hasMiter45: false,
      },
      pvc2mm: 0,
      pvc1mm: boxInnerW - 32,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 1,
      allowRotation: true,
    });

    parts.push({
      name: 'کف باکس کشو (فیبر ۱۶/۶mm)',
      role: 'carcass',
      count: drawerCount,
      length: boxDepth,
      width: boxInnerW,
      thickness: 16,
      material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
      materialId: 'white_16',
      materialType: 'melamine_mdf',
      finish: 'none',
      features: {
        hasCNC: false,
        pvcEdgesCount: 0,
        hasMiter45: false,
      },
      pvc2mm: 0,
      pvc1mm: 0,
      edges: { top: false, bottom: false, left: false, right: false },
      edgeThickness: 0,
      allowRotation: true,
    });
  }

  // محاسبه متراژ کل نوار PVC
  let totalPvc1mm = 0;
  let totalPvc2mm = 0;
  let totalCarcassArea = 0;
  let totalDoorArea = 0;

  parts.forEach((p) => {
    const evalRes = evaluatePartRouting(p);
    p.hasCNC = evalRes.hasCNC;
    p.isCnc = evalRes.hasCNC;
    p.cncReasons = evalRes.cncReasons;
    p.canonicalStationCodes = evalRes.canonicalStationCodes;
    p.productionRoute = evalRes.route;

    const pArea = ((p.length * p.width) / 1_000_000) * p.count;
    if (p.isDoor) {
      totalDoorArea += pArea;
    } else if (p.materialId !== 'fiber_4' && p.role !== 'back_panel' && p.material !== 'fiber_4mm') {
      totalCarcassArea += pArea;
    }
    totalPvc1mm += (p.pvc1mm * p.count) / 1000;
    totalPvc2mm += (p.pvc2mm * p.count) / 1000;
  });

  // محاسبه یراق‌آلات
  const hingesPerDoor = totalFrontH <= 900 ? 2 : totalFrontH <= 1600 ? 3 : totalFrontH <= 2100 ? 4 : 5;
  const totalHinges = frontType === 'door_single' ? hingesPerDoor : frontType === 'door_double' ? hingesPerDoor * 2 : 0;
  const totalDrawerSlides = frontType === 'drawers' ? drawerCount : 0;
  const totalLegs = cabType === 'base' ? 4 : 0;
  const totalShelfPins = shelvesCount * 4 * (hasPartition ? 2 : 1);
  const totalHandles = frontType === 'door_single' ? 1 : frontType === 'door_double' ? 2 : drawerCount;

  return {
    parts,
    totalPvc1mm: Math.round(totalPvc1mm * 10) / 10,
    totalPvc2mm: Math.round(totalPvc2mm * 10) / 10,
    totalCarcassArea: Math.round(totalCarcassArea * 100) / 100,
    totalDoorArea: Math.round(totalDoorArea * 100) / 100,
    totalArea: Math.round((totalCarcassArea + totalDoorArea) * 100) / 100,
    frontDimensions: frontDims,
    hardware: {
      hinges: totalHinges,
      hingeId: hingeCranking.id,
      hingeCranking,
      drawerSlides: totalDrawerSlides,
      legs: totalLegs,
      shelfPins: totalShelfPins,
      handles: totalHandles,
    },
  };
}
