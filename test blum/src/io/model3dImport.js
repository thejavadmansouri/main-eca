/**
 * ایمپورت هوشمند مدل سه‌بعدی از 3ds Max (OBJ / FBX / 3DS) با تشخیص خودکار مقیاس،
 * خوشه‌بندی فضایی یونیت‌ها (کافی‌بار، هود، یخچال، جزیره، کشو...) و تفکیک نقش هر قطعه
 * (درب، نمای کشو، دیواره، کف/سقف، طبقه، فیبر پشت، صفحه سنگ، پاخور) حتی بدون نام‌گذاری مش‌ها!
 */

import * as THREE from 'three';
import {
  classifyUnitSemanticsAndGeometry,
  UNIT_TYPE_META_MAP,
} from '../utils/importClassifier.js';

const MIN_PART_MM = 80;
const MAX_THIN_RATIO = 0.16;

// نگهداری صحنهٔ زنده سه‌بعدی در حافظه موقت برای رندر مش دقیق اصلی در Model3DViewer
let lastLoadedSceneCache = { key: null, scene: null };
export function getCached3dScene(key) {
  return lastLoadedSceneCache.key === key ? lastLoadedSceneCache.scene : null;
}

/**
 * بارگذاری مدل سه‌بعدی بر اساس پسوند فایل
 */
export async function load3dModel(source, ext) {
  const buffer = source instanceof ArrayBuffer ? source : await source.arrayBuffer();
  const e = (ext || '').toLowerCase();

  if (e === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    return loader.parse(text);
  }
  if (e === 'fbx') {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    const loader = new FBXLoader();
    return loader.parse(buffer, '');
  }
  if (e === '3ds') {
    const { TDSLoader } = await import('three/examples/jsm/loaders/TDSLoader.js');
    const loader = new TDSLoader();
    return loader.parse(buffer);
  }
  throw new Error(`فرمت «${e}» پشتیبانی نمی‌شود — از OBJ یا FBX یا 3DS استفاده کنید`);
}

/**
 * تشخیص هوشمند واحد خروجی 3ds Max (متر، سانتی‌متر یا میلی‌متر)
 */
function inferSmart3dScale(scene, explicitScale = null) {
  if (explicitScale && explicitScale !== 1) {
    return { scale: explicitScale, unitLabel: `ضریب دستی ×${explicitScale}` };
  }
  const rootBox = new THREE.Box3().setFromObject(scene);
  if (rootBox.isEmpty()) return { scale: 1, unitLabel: 'mm' };
  const sz = new THREE.Vector3();
  rootBox.getSize(sz);
  const maxSpan = Math.max(sz.x, sz.y, sz.z);

  if (maxSpan > 0.25 && maxSpan <= 14) {
    return { scale: 1000, unitLabel: 'm → mm (تشخیص خودکار متر)' };
  }
  if (maxSpan > 14 && maxSpan <= 520) {
    return { scale: 10, unitLabel: 'cm → mm (تشخیص خودکار سانتی‌متر مکس)' };
  }
  return { scale: 1, unitLabel: 'mm (میلی‌متر)' };
}

function aabbIntersectsExpanded(a, b, gap = 42) {
  return (
    a.minX <= b.maxX + gap &&
    a.maxX >= b.minX - gap &&
    a.minY <= b.maxY + gap &&
    a.maxY >= b.minY - gap &&
    a.minZ <= b.maxZ + gap &&
    a.maxZ >= b.minZ - gap
  );
}

/**
 * خوشه‌بندی فضایی مش‌های چسبیده به هم برای کشف یونیت‌های مجزا در صحنه ۳D
 */
function cluster3dPanelsIntoUnits(rawPanels) {
  // صفحات رویه سرتاسری خیلی بلند را جدا نگه دار تا همه یونیت‌های زمینی را به هم نچسباند
  const spanningCounters = new Set(
    rawPanels
      .filter((p) => p.thinAxis === 'Y' && Math.max(p.sizeX, p.sizeZ) >= 1350 && p.thickness >= 22)
      .map((p) => p.id),
  );

  const clusterable = rawPanels.filter((p) => !spanningCounters.has(p.id));
  const visited = new Set();
  const clusters = [];

  for (let i = 0; i < clusterable.length; i++) {
    const seed = clusterable[i];
    if (visited.has(seed.id)) continue;

    // اگر مش نام گروه والد مشخصی در مکس دارد، اولویت با گروه والد است
    const groupTag = seed.groupHint;
    const queue = [seed];
    const members = [];
    visited.add(seed.id);

    while (queue.length > 0) {
      const curr = queue.shift();
      members.push(curr);

      for (let j = 0; j < clusterable.length; j++) {
        const cand = clusterable[j];
        if (visited.has(cand.id)) continue;
        const sameExplicitGroup = Boolean(groupTag && cand.groupHint && groupTag === cand.groupHint);
        const spatiallyTouching =
          (!groupTag || !cand.groupHint || groupTag === cand.groupHint) &&
          aabbIntersectsExpanded(curr.boxMm, cand.boxMm, 38);
        if (sameExplicitGroup || spatiallyTouching) {
          visited.add(cand.id);
          queue.push(cand);
        }
      }
    }

    clusters.push(members);
  }

  return { clusters, spanningCounters };
}

/**
 * تشخیص نقش قطعه در فضای ۳D بر اساس نام مش + جهت قرارگیری در باکس یونیت
 */
function infer3dPanelRole(panel, clusterBounds, clusterPanels) {
  const corpus = `${panel.meshName || ''} ${panel.groupHint || ''} ${panel.materialHint || ''}`;

  if (/\bDOOR\b|درب(?!\s*کشو)|FRONT\s*LEAF/i.test(corpus)) return 'door';
  if (/\bDRAWER\b|کشو/i.test(corpus)) return 'drawer_front';
  if (/BACK|HDF|FIBER|فیبر|پشت/i.test(corpus) || panel.thickness <= 6.5) return 'back_panel';
  if (/COUNTER|TOP\s*SLAB|MARBLE|QUARTZ|SINK|صفحه|سنگ|کوارتز/i.test(corpus)) return 'countertop';
  if (/SHELF|SHELVES|طبقه/i.test(corpus)) return 'shelf';
  if (/PLINTH|TOE\s*KICK|FILLER|پاخور|فیلر|تاج/i.test(corpus)) return 'filler';

  const shortSide = Math.min(panel.length, panel.width);
  const longSide = Math.max(panel.length, panel.width);
  if (shortSide <= 115 && longSide >= 480) return 'filler';

  if (!clusterBounds || clusterPanels.length <= 1) {
    if (panel.thinAxis === 'Y' && panel.thickness >= 25) return 'countertop';
    return 'carcass';
  }

  const unitW = clusterBounds.maxX - clusterBounds.minX;
  const unitH = clusterBounds.maxY - clusterBounds.minY;
  const unitD = clusterBounds.maxZ - clusterBounds.minZ;

  // تشخیص محور جلو-عقب یونیت (کوچک‌ترین از X یا Z اگر یونیت چرخیده باشد، در غیر این صورت Z)
  const depthIsZ = unitD <= unitW * 1.15;
  const frontBackAxis = depthIsZ ? 'Z' : 'X';

  if (panel.thinAxis === frontBackAxis) {
    const posAlongDepth = depthIsZ
      ? (panel.centerMm.z - clusterBounds.minZ) / Math.max(1, unitD)
      : (panel.centerMm.x - clusterBounds.minX) / Math.max(1, unitW);

    // پنل پشتی یونیت
    if (posAlongDepth <= 0.14) return 'back_panel';

    // پنل جلویی یونیت (درب یا نمای کشو)
    if (posAlongDepth >= 0.82) {
      const panelH = panel.sizeY;
      const panelSpanW = depthIsZ ? panel.sizeX : panel.sizeZ;
      if (panelH >= 110 && panelH <= 330 && panelSpanW >= (depthIsZ ? unitW : unitD) * 0.6) {
        return 'drawer_front';
      }
      return 'door';
    }
  }

  if (panel.thinAxis === 'Y') {
    if (panel.thickness >= 25) return 'countertop';
    const relY = (panel.centerMm.y - clusterBounds.minY) / Math.max(1, unitH);
    // بین کف و سقف با فاصله منطقی → طبقه میانی
    if (relY > 0.16 && relY < 0.86) return 'shelf';
    return 'carcass';
  }

  return 'carcass';
}

const ROLE_FA = {
  door: 'درب کابینت',
  drawer_front: 'نمای کشو',
  back_panel: 'فیبر پشت',
  shelf: 'طبقه متحرک',
  countertop: 'صفحه کابینت',
  filler: 'پاخور / فیلر',
  wood_blocking: 'کلاف زیرسازی',
  carcass: 'دیواره / بدنه',
};

/**
 * استخراج هوشمند قطعات ورقی و یونیت‌های سه‌بعدی از صحنه 3ds Max
 */
export function extractPartsFrom3dScene(scene, options = {}) {
  const {
    minPartMm = MIN_PART_MM,
    maxThinRatio = MAX_THIN_RATIO,
    scaleMmPerUnit = null,
    cacheKey = `3d_${Date.now()}`,
  } = options;

  const { scale, unitLabel } = inferSmart3dScale(scene, scaleMmPerUnit);
  const rawPanels = [];
  let meshCount = 0;
  let skipped = 0;

  scene.updateMatrixWorld(true);

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshCount++;

    const geom = obj.geometry;
    if (!geom.attributes?.position) {
      skipped++;
      return;
    }

    // محاسبه Bounding Box در فضای جهانی تا جایگاه واقعی در آشپزخانه مشخص باشد
    const worldBox = new THREE.Box3().setFromObject(obj);
    if (worldBox.isEmpty()) {
      skipped++;
      return;
    }

    const sizeWorld = new THREE.Vector3();
    const centerWorld = new THREE.Vector3();
    worldBox.getSize(sizeWorld);
    worldBox.getCenter(centerWorld);

    const sx = sizeWorld.x * scale;
    const sy = sizeWorld.y * scale;
    const sz = sizeWorld.z * scale;

    const axisSizes = [
      { axis: 'X', val: sx },
      { axis: 'Y', val: sy },
      { axis: 'Z', val: sz },
    ].sort((a, b) => a.val - b.val);

    const thickness = axisSizes[0].val;
    const mid = axisSizes[1].val;
    const longest = axisSizes[2].val;
    const thinAxis = axisSizes[0].axis;

    if (longest < minPartMm || thickness > longest * maxThinRatio || thickness <= 0.5) {
      skipped++;
      return;
    }

    const partId = `max_${rawPanels.length + 1}`;
    obj.userData.kardoPartId = partId;

    const parentName =
      obj.parent && obj.parent !== scene && obj.parent.name ? obj.parent.name : '';

    rawPanels.push({
      id: partId,
      meshName: obj.name || `Mesh_${rawPanels.length + 1}`,
      groupHint: parentName,
      materialHint: Array.isArray(obj.material)
        ? obj.material.map((m) => m?.name).filter(Boolean).join(' ')
        : obj.material?.name || '',
      length: Number(longest.toFixed(1)),
      width: Number(mid.toFixed(1)),
      thickness: Math.max(3, Math.round(thickness)),
      thinAxis,
      sizeX: Number(sx.toFixed(1)),
      sizeY: Number(sy.toFixed(1)),
      sizeZ: Number(sz.toFixed(1)),
      centerMm: {
        x: Number((centerWorld.x * scale).toFixed(1)),
        y: Number((centerWorld.y * scale).toFixed(1)),
        z: Number((centerWorld.z * scale).toFixed(1)),
      },
      boxMm: {
        minX: worldBox.min.x * scale,
        maxX: worldBox.max.x * scale,
        minY: worldBox.min.y * scale,
        maxY: worldBox.max.y * scale,
        minZ: worldBox.min.z * scale,
        maxZ: worldBox.max.z * scale,
      },
    });
  });

  if (rawPanels.length === 0) {
    return {
      parts: [],
      detectedAssemblies: [],
      boxes3d: [],
      sceneKey: cacheKey,
      unit: unitLabel,
      meshCount,
      skipped,
    };
  }

  const globalMinY = Math.min(...rawPanels.map((p) => p.boxMm.minY));
  const globalMinZ = Math.min(...rawPanels.map((p) => p.boxMm.minZ));
  const { clusters, spanningCounters } = cluster3dPanelsIntoUnits(rawPanels);

  const detectedAssemblies = [];
  const parts = [];

  // پیش‌محاسبه ارتفاع میانگین یونیت‌های هوایی برای تشخیص یونیت کوتاه‌تر هود
  const clusterMetaList = clusters.map((members) => {
    const b = {
      minX: Math.min(...members.map((m) => m.boxMm.minX)),
      maxX: Math.max(...members.map((m) => m.boxMm.maxX)),
      minY: Math.min(...members.map((m) => m.boxMm.minY)),
      maxY: Math.max(...members.map((m) => m.boxMm.maxY)),
      minZ: Math.min(...members.map((m) => m.boxMm.minZ)),
      maxZ: Math.max(...members.map((m) => m.boxMm.maxZ)),
    };
    return { members, bounds: b, bottomFromFloor: b.minY - globalMinY };
  });

  const upperClusters = clusterMetaList.filter((c) => c.members.length >= 3 && c.bottomFromFloor >= 1100);
  const neighborUpperAvgHeight = upperClusters.length
    ? upperClusters.reduce((s, c) => s + (c.bounds.maxY - c.bounds.minY), 0) / upperClusters.length
    : 0;

  clusterMetaList
    .sort((a, b) => a.bounds.minX - b.bounds.minX)
    .forEach(({ members, bounds, bottomFromFloor }) => {
      const isRealAssembly = members.length >= 3;
      const w = Math.round(bounds.maxX - bounds.minX);
      const h = Math.round(bounds.maxY - bounds.minY);
      const d = Math.round(bounds.maxZ - bounds.minZ);
      const corpus = members
        .map((m) => `${m.groupHint} ${m.meshName} ${m.materialHint}`)
        .join(' | ');

      // استنتاج نقش تک‌تک پنل‌های داخل این خوشه
      const memberRoles = members.map((m) => infer3dPanelRole(m, isRealAssembly ? bounds : null, members));
      const drawerFrontsCount = memberRoles.filter((r) => r === 'drawer_front').length;

      // بررسی وجود نیش میانی در یونیت قدی (کافی‌بار)
      const hasMiddleShelfAtCounter =
        h >= 1720 &&
        members.some((m) => {
          const relY = m.centerMm.y - bounds.minY;
          return m.thinAxis === 'Y' && relY >= 680 && relY <= 1050;
        }) &&
        members.some((m) => {
          const relY = m.centerMm.y - bounds.minY;
          return m.thinAxis === 'Y' && relY >= 1250 && relY <= 1680;
        });

      const hasLargeBottomVoid =
        h >= 1720 &&
        members.filter((m) => m.thinAxis === 'Y' && m.centerMm.y - bounds.minY < 1300).length === 0;

      const isFreestanding = bounds.minZ - globalMinZ >= 850;

      let parentUnitId = 'misc';
      let parentUnitTitle = 'قطعات متفرقه / تک مدل ۳D';
      let parentUnitType = 'misc';
      let detectionReason = 'قطعه مستقل در صحنه ۳D';

      if (isRealAssembly) {
        const cls = classifyUnitSemanticsAndGeometry({
          textCorpus: corpus,
          widthMm: Math.max(w, d),
          heightMm: h,
          depthMm: Math.min(w, d),
          bottomFromFloorMm: bottomFromFloor,
          hasMiddleNiche: hasMiddleShelfAtCounter,
          hasLargeBottomVoid,
          horizontalSplitCount: drawerFrontsCount,
          isFreestanding,
          neighborUpperAvgHeight,
        });

        const uid = `max_asm_${detectedAssemblies.length + 1}`;
        parentUnitId = uid;
        parentUnitType = cls.unitType;
        parentUnitTitle = `${cls.labelFa} ${detectedAssemblies.length + 1} (${Math.max(w, d)}×${h})`;
        detectionReason = cls.reason;

        const unitParts = [];

        members.forEach((m, idx) => {
          const role = memberRoles[idx];
          const isDoor = role === 'door';
          const pvcEdgesCount =
            role === 'back_panel' || role === 'countertop'
              ? 0
              : role === 'door' || role === 'drawer_front'
                ? 4
                : role === 'shelf'
                  ? 1
                  : 2;

          const partObj = {
            id: m.id,
            name: `${parentUnitTitle} — ${ROLE_FA[role] || 'قطعه'} (${m.meshName})`,
            meshName: m.meshName,
            role,
            isDoor,
            parentUnitId,
            parentUnitTitle,
            parentUnitType,
            detectionReason,
            length: m.length,
            width: m.width,
            thickness: m.thickness,
            materialType:
              role === 'back_panel'
                ? 'hdf_back'
                : role === 'countertop'
                  ? 'stone_slab'
                  : 'melamine_mdf',
            materialHint: m.materialHint || null,
            features: {
              hasCNC:
                isDoor ||
                (cls.unitType === 'coffee_bar' && role === 'shelf') ||
                cls.unitType === 'hood_unit',
              cncType:
                cls.unitType === 'hood_unit'
                  ? 'duct_cutout'
                  : cls.unitType === 'coffee_bar' && role === 'shelf'
                    ? 'led_groove'
                    : 'nesting_drill',
              pvcEdgesCount,
              hasBackGroove: role === 'carcass',
              hasHingeDrill: isDoor,
            },
            box3d: {
              center: m.centerMm,
              size: { x: m.sizeX, y: m.sizeY, z: m.sizeZ },
            },
            source: '3dsmax',
            count: 1,
          };
          parts.push(partObj);
          unitParts.push(partObj);
        });

        detectedAssemblies.push({
          id: uid,
          code: members[0]?.groupHint || `3D-U${detectedAssemblies.length + 1}`,
          title: parentUnitTitle,
          unitType: cls.unitType,
          confidence: cls.confidence,
          detectionReason: cls.reason,
          width: Math.max(w, d),
          height: h,
          depth: Math.min(w, d) || UNIT_TYPE_META_MAP[cls.unitType]?.defaultD || 560,
          thickness: 18,
          isFrom3dParts: true,
          hardwareList: [],
          accessoriesList: [],
          productionSummary: [],
          parts: unitParts,
        });
      } else {
        members.forEach((m, idx) => {
          const role = memberRoles[idx];
          parts.push({
            id: m.id,
            name: `${ROLE_FA[role] || 'قطعه'} — ${m.meshName}`,
            meshName: m.meshName,
            role,
            isDoor: role === 'door',
            parentUnitId,
            parentUnitTitle,
            parentUnitType,
            detectionReason,
            length: m.length,
            width: m.width,
            thickness: m.thickness,
            materialType:
              role === 'back_panel'
                ? 'hdf_back'
                : role === 'countertop'
                  ? 'stone_slab'
                  : 'melamine_mdf',
            materialHint: m.materialHint || null,
            features: {
              hasCNC: role === 'door',
              cncType: 'nesting_drill',
              pvcEdgesCount: role === 'door' || role === 'drawer_front' ? 4 : role === 'back_panel' ? 0 : 1,
              hasHingeDrill: role === 'door',
            },
            box3d: {
              center: m.centerMm,
              size: { x: m.sizeX, y: m.sizeY, z: m.sizeZ },
            },
            source: '3dsmax',
            count: 1,
          });
        });
      }
    });

  // صفحات رویه سرتاسری
  rawPanels
    .filter((p) => spanningCounters.has(p.id))
    .forEach((m) => {
      parts.push({
        id: m.id,
        name: `صفحه سرتاسری کابینت — ${m.meshName}`,
        meshName: m.meshName,
        role: 'countertop',
        isDoor: false,
        parentUnitId: 'misc',
        parentUnitTitle: 'صفحه و قطعات سرتاسری',
        parentUnitType: 'misc',
        detectionReason: 'صفحه افقی سرتاسری روی یونیت‌ها',
        length: m.length,
        width: m.width,
        thickness: m.thickness,
        materialType: 'stone_slab',
        materialHint: m.materialHint || null,
        features: {
          hasCNC: true,
          cncType: 'stone_contour',
          pvcEdgesCount: 0,
          hasHingeDrill: false,
        },
        box3d: {
          center: m.centerMm,
          size: { x: m.sizeX, y: m.sizeY, z: m.sizeZ },
        },
        source: '3dsmax',
        count: 1,
      });
    });

  const boxes3d = parts
    .filter((p) => p.box3d)
    .map((p) => ({
      partId: p.id,
      name: p.name,
      role: p.role,
      parentUnitId: p.parentUnitId,
      parentUnitType: p.parentUnitType,
      center: p.box3d.center,
      size: p.box3d.size,
    }));

  lastLoadedSceneCache = { key: cacheKey, scene, scale };

  return {
    parts,
    detectedAssemblies,
    boxes3d,
    sceneKey: cacheKey,
    unit: unitLabel,
    meshCount,
    skipped,
  };
}

/**
 * ورودی سطح بالا: فایل → قطعات، یونیت‌ها و داده ویوئر سه‌بعدی
 */
export async function import3dModelParts(source, ext, options = {}) {
  const scene = await load3dModel(source, ext);
  return extractPartsFrom3dScene(scene, options);
}
