import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileUp,
  Shapes,
  Box,
  Sheet,
  AlertTriangle,
  CheckCircle2,
  Layers,
  FolderTree,
  ArrowLeft,
  Camera,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { parseDxfFile } from '../io/dxfImport';
import { parseSvgFile } from '../io/svgImport';
import { import3dModelParts } from '../io/model3dImport';
import {
  readWorkbookFirstSheet,
  mapRowsToParts,
  DEFAULT_COLUMN_MAPPING,
} from '../io/excelImport';
import {
  IMPORT_UNIT_TYPES,
  IMPORT_PART_ROLES,
  UNIT_TYPE_META_MAP,
  PART_ROLE_META_MAP,
  generateBomForDetectedUnit,
} from '../utils/importClassifier';
import { computeCncParams } from '../utils/nestingCnc';
import { evaluatePartRouting, STATION_COLORS } from '../utils/workflowGenerator';
import { getPartRoute } from '../utils/routingEngine';
import { DxfBlueprintViewer } from './DxfBlueprintViewer';
import { NumericInput } from './NumericInput';

const Model3DViewer = lazy(() =>
  import('./Model3DViewer').then((m) => ({ default: m.Model3DViewer })),
);

const IMPORT_MODES = [
  { key: 'dxf', label: 'DXF (اتوکد / کورل)', icon: FileUp, accept: '.dxf' },
  { key: '3d', label: '3ds Max (OBJ / FBX / 3DS)', icon: Box, accept: '.obj,.fbx,.3ds' },
  { key: 'svg', label: 'SVG (کورل‌دراو)', icon: Shapes, accept: '.svg' },
  { key: 'excel', label: 'اکسل / CSV', icon: Sheet, accept: '.xlsx,.xls,.csv' },
];

/**
 * تشخیص جداکننده CSV از اولین خط غیرخالی بیرون از کوتیشن
 */
function detectCsvDelimiter(text) {
  let inQuotes = false;
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (counts[','] + counts[';'] + counts['\t'] > 0) break;
        continue;
      }
      if (ch === ',' || ch === ';' || ch === '\t') {
        counts[ch]++;
      }
    }
  }
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t';
  return ',';
}

/**
 * پارسر استاندارد RFC-4180 با پشتیبانی از کوتیشن، Escape ("")، جداکننده‌های , / ; / \t و خط جدید داخل کوتیشن
 */
function parseCsvText(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = detectCsvDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let cellWasQuoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.trim() === '') {
      cell = '';
      inQuotes = true;
      cellWasQuoted = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(cellWasQuoted ? cell.trim() : cell.trim());
      cell = '';
      cellWasQuoted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) {
        rows.push(row);
      }
      row = [];
      cell = '';
      cellWasQuoted = false;
      continue;
    }

    cell += ch;
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

function buildExcelImportResult(rows, mapping, thickness, metaText = '') {
  const mapped = mapRowsToParts(rows, mapping, { startRow: 1, defaultThickness: thickness });
  const partsWithMisc = (mapped.parts || []).map((p) => ({
    ...p,
    role: p.role || (p.isDoor ? 'door' : 'carcass'),
    parentUnitId: p.parentUnitId || 'misc',
    parentUnitTitle: p.parentUnitTitle || 'لیست اکسل / CSV',
    parentUnitType: p.parentUnitType || 'misc',
  }));
  return {
    parts: partsWithMisc,
    bomParts: [],
    detectedAssemblies: [],
    rawDrawing: null,
    boxes3d: null,
    isShopDrawing: false,
    meta: metaText || `${rows.length} ردیف`,
    errors: mapped.errors,
    warnings: mapped.warnings,
  };
}

export function ImportPanel({ onClose, embedded = false, onAfterImport, onJumpToKitchen, onOpenPhotoAnalyzer }) {
  const {
    addImportedPartsToOrder,
    addImportedProjectToOrder,
    importDxfAssembliesToKitchen,
    importedBlueprint,
    setImportedBlueprint,
    catalogs,
  } = useDoorStore();

  const [mode, setMode] = useState(importedBlueprint?.mode || 'dxf');
  const [fileName, setFileName] = useState(importedBlueprint?.fileName || '');
  const [result, setResult] = useState(importedBlueprint?.result || null);
  const [dxfViewMode, setDxfViewMode] = useState(importedBlueprint?.dxfViewMode || 'bom'); // 'bom' | 'contours'
  const [visualMode, setVisualMode] = useState(
    importedBlueprint?.mode === '3d' ? '3d' : 'cad',
  ); // 'cad' | '3d' | 'parts'
  const [selectedPartId, setSelectedPartId] = useState(null);
  const [unitFilterId, setUnitFilterId] = useState('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mapping, setMapping] = useState(DEFAULT_COLUMN_MAPPING);
  const [headerRow, setHeaderRow] = useState([]);
  const [rawWorkbookRows, setRawWorkbookRows] = useState([]);
  const [rawWorkbookMeta, setRawWorkbookMeta] = useState('');
  const [thickness, setThickness] = useState(18);
  const fileRef = useRef(null);

  const modeDef = IMPORT_MODES.find((m) => m.key === mode) || IMPORT_MODES[0];

  const syncResult = (nextResult, nextMode = mode, nextDxfMode = dxfViewMode, fName = fileName) => {
    setResult(nextResult);
    setImportedBlueprint({
      fileName: fName,
      mode: nextMode,
      dxfViewMode: nextDxfMode,
      result: nextResult,
    });
  };

  const applyExcelMapping = (rows, nextMapping, nextThickness, metaText = rawWorkbookMeta, fName = fileName) => {
    if (mode !== 'excel' || !rows.length) return;
    const nextResult = buildExcelImportResult(rows, nextMapping, nextThickness, metaText);
    syncResult(nextResult, 'excel', 'contours', fName);
  };

  const handleFile = async (file) => {
    if (!file) return;
    setFileName(file.name);
    setError('');
    setResult(null);
    setUnitFilterId('all');
    setSelectedPartId(null);
    setLoading(true);

    try {
      const ext = (file.name.split('.').pop() || '').toLowerCase();

      if (mode === 'dxf') {
        setRawWorkbookRows([]);
        setRawWorkbookMeta('');
        setHeaderRow([]);
        if (ext === 'dwg') {
          throw new Error(
            'فایل DWG باینری است؛ لطفاً در اتوکد Save As DXF بگیرید تا یونیت‌ها (کافی‌بار، هود، سینک...) و قطعات استخراج شوند.',
          );
        }
        const text = await file.text();
        const parsed = parseDxfFile(text, { thickness });
        const warnings = [];
        if (!parsed.parts.length && !parsed.detectedAssemblies?.length) {
          warnings.push('هیچ کانتور برش بسته‌ای پیدا نشد — لایه برش را بررسی کنید');
        }
        if (parsed.skippedFrames > 0) {
          warnings.push(`${parsed.skippedFrames} کادر شیت بزرگ‌تر از ورق استاندارد حذف شد`);
        }
        if (parsed.filteredArchCount > 0) {
          warnings.push(`${parsed.filteredArchCount} خط/دیوار معماری غیرتولیدی از لیست MDF کنار گذاشته شد`);
        }
        if (parsed.detectedAssemblies?.length > 0) {
          warnings.push(
            `${parsed.detectedAssemblies.length} یونیت/گروه (${parsed.detectedAssemblies
              .slice(0, 4)
              .map((a) => a.title)
              .join('، ')}) شناسایی و مرحله‌بندی شد — می‌توانید نوع هر یونیت یا نقش قطعات را در جدول زیر تغییر دهید.`,
          );
        }

        const nonGroupAssemblies = (parsed.detectedAssemblies || []).filter((a) => !a.isPartGroup);
        const bomParts = nonGroupAssemblies.flatMap((asm) => asm.parts);
        const nextDxfMode = parsed.isShopDrawing && bomParts.length ? 'bom' : 'contours';
        const nextVisual = parsed.rawDrawing?.islands?.length ? 'cad' : 'parts';

        const nextResult = {
          parts: parsed.parts,
          bomParts,
          detectedAssemblies: parsed.detectedAssemblies || [],
          rawDrawing: parsed.rawDrawing || null,
          boxes3d: null,
          isShopDrawing: parsed.isShopDrawing,
          meta: `${parsed.entityCount} المان CAD • لایه‌ها: ${parsed.layersUsed.slice(0, 6).join('، ') || '—'} • واحد: ${parsed.unit}`,
          errors: [],
          warnings,
        };

        setDxfViewMode(nextDxfMode);
        setVisualMode(nextVisual);
        syncResult(nextResult, 'dxf', nextDxfMode, file.name);
      } else if (mode === '3d') {
        setRawWorkbookRows([]);
        setRawWorkbookMeta('');
        setHeaderRow([]);
        const parsed = await import3dModelParts(file, ext, { thickness });
        const warnings = [];
        if (!parsed.parts.length) {
          warnings.push('مش ورقی‌ای با حداقل ابعاد کابینت پیدا نشد.');
        } else if (parsed.detectedAssemblies?.length > 0) {
          warnings.push(
            `مدل ۳D تحلیل شد: ${parsed.detectedAssemblies.length} یونیت (${parsed.detectedAssemblies
              .slice(0, 4)
              .map((a) => a.title)
              .join('، ')}) از چیدمان فضایی مش‌ها تشخیص داده شد.`,
          );
        }

        const nextResult = {
          parts: parsed.parts,
          bomParts: [],
          detectedAssemblies: parsed.detectedAssemblies || [],
          rawDrawing: null,
          boxes3d: parsed.boxes3d || [],
          isShopDrawing: false,
          meta: `${parsed.meshCount} مش سه‌بعدی بررسی شد (${parsed.skipped} یراق/مش غیرورقی فیلتر شد) • مقیاس: ${parsed.unit}`,
          errors: [],
          warnings,
        };

        setDxfViewMode('contours');
        setVisualMode('3d');
        syncResult(nextResult, '3d', 'contours', file.name);
      } else if (mode === 'svg') {
        setRawWorkbookRows([]);
        setRawWorkbookMeta('');
        setHeaderRow([]);
        const text = await file.text();
        const parsed = parseSvgFile(text, { thickness });
        const partsWithMisc = (parsed.parts || []).map((p) => ({
          ...p,
          parentUnitId: p.parentUnitId || 'misc',
          parentUnitTitle: p.parentUnitTitle || 'قطعات فایل SVG',
          parentUnitType: p.parentUnitType || 'misc',
        }));
        const nextResult = {
          parts: partsWithMisc,
          bomParts: [],
          detectedAssemblies: [],
          rawDrawing: null,
          boxes3d: null,
          isShopDrawing: false,
          meta: `${parsed.entityCount} شکل برداری (viewBox: ${parsed.viewBox || '—'})`,
          errors: [],
          warnings: partsWithMisc.length ? [] : ['کانتور برش پیدا نشد — استروک قرمز یا گروه cut را بررسی کنید'],
        };
        setVisualMode('parts');
        syncResult(nextResult, 'svg', 'contours', file.name);
      } else if (mode === 'excel') {
        let rows = [];
        let metaText = '';
        if (ext === 'csv') {
          const text = await file.text();
          rows = parseCsvText(text);
          metaText = `${rows.length} ردیف CSV`;
        } else {
          const buf = await file.arrayBuffer();
          const wbData = readWorkbookFirstSheet(buf);
          rows = wbData.rows || [];
          metaText = `شیت «${wbData.sheetName}» — ${rows.length} ردیف`;
        }
        setHeaderRow((rows[0] || []).map((c) => String(c ?? '')));
        setRawWorkbookRows(rows);
        setRawWorkbookMeta(metaText);
        const nextResult = buildExcelImportResult(rows, mapping, thickness, metaText);
        setVisualMode('parts');
        syncResult(nextResult, 'excel', 'contours', file.name);
      }
    } catch (e) {
      setError(e.message || 'خطا در خواندن فایل');
    } finally {
      setLoading(false);
    }
  };

  const usingGeneratedBom = Boolean(
    result?.isShopDrawing && dxfViewMode === 'bom' && result?.bomParts?.length > 0,
  );

  const activeParts = useMemo(
    () => (usingGeneratedBom ? result.bomParts : result?.parts || []),
    [usingGeneratedBom, result],
  );

  const filteredParts = useMemo(() => {
    if (unitFilterId === 'all') return activeParts;
    return activeParts.filter((p) => (p.parentUnitId || 'misc') === unitFilterId);
  }, [activeParts, unitFilterId]);

  /* ── تغییر سریع نوع یونیت توسط کاربر (مثلاً تبدیل کمد فر به کافی‌بار یا هود) ── */
  const handleChangeAssemblyType = (asmId, nextUnitType) => {
    if (!result) return;
    const meta = UNIT_TYPE_META_MAP[nextUnitType] || UNIT_TYPE_META_MAP.base_standard;

    const nextAssemblies = (result.detectedAssemblies || []).map((asm) => {
      if (asm.id !== asmId) return asm;
      const nextTitle = `${meta.label} (${asm.width}×${asm.height})`;

      if (!asm.isPartGroup && !asm.isFrom3dParts) {
        const rebuilt = generateBomForDetectedUnit({
          id: asm.id,
          unitType: nextUnitType,
          title: nextTitle,
          width: asm.width,
          height: asm.height,
          depth: meta.defaultD,
          thickness: asm.thickness || thickness,
          source: 'dxf',
        });
        return {
          ...asm,
          unitType: nextUnitType,
          title: nextTitle,
          depth: meta.defaultD,
          detectionReason: 'تعیین‌شده توسط کاربر',
          confidence: 'high',
          parts: rebuilt.parts,
          hardwareList: rebuilt.hardwareList,
          accessoriesList: rebuilt.accessoriesList,
          productionSummary: rebuilt.productionSummary,
        };
      }

      const updatedGroupParts = (asm.parts || []).map((p) => ({
        ...p,
        parentUnitType: nextUnitType,
        parentUnitTitle: nextTitle,
      }));
      return {
        ...asm,
        unitType: nextUnitType,
        title: nextTitle,
        detectionReason: 'تعیین‌شده توسط کاربر',
        confidence: 'high',
        parts: updatedGroupParts,
      };
    });

    const targetAsm = nextAssemblies.find((a) => a.id === asmId);
    const nextParts = (result.parts || []).map((p) =>
      p.parentUnitId === asmId && targetAsm
        ? { ...p, parentUnitType: nextUnitType, parentUnitTitle: targetAsm.title }
        : p,
    );
    const nextBomParts = nextAssemblies.filter((a) => !a.isPartGroup && !a.isFrom3dParts).flatMap((a) => a.parts);

    syncResult({
      ...result,
      detectedAssemblies: nextAssemblies,
      parts: nextParts,
      bomParts: nextBomParts,
    });
  };

  /* ── تغییر سریع نقش قطعه (درب / بدنه / کشو / فیبر / صفحه...) یا یونیت مادر ── */
  const handleUpdatePartField = (partId, patch) => {
    if (!result) return;
    const applyPatch = (p) => {
      if (p.id !== partId) return p;
      const nextRole = patch.role ?? p.role;
      const isDoor = nextRole === 'door';
      const hasRealCncOps = Boolean(
        nextRole === 'countertop' ||
        p.grooves?.length ||
        p.holes?.length ||
        p.pockets?.length ||
        p.cutouts?.length ||
        p.isNonRectangular ||
        p.cncOps?.length,
      );
      const nextFeatures = {
        ...(p.features || {}),
        pvcEdgesCount:
          nextRole === 'back_panel' || nextRole === 'countertop' || nextRole === 'wood_blocking'
            ? 0
            : nextRole === 'door' || nextRole === 'drawer_front'
              ? 4
              : nextRole === 'shelf'
                ? 1
                : 2,
        hasHingeDrill: Boolean(p.holes?.some((h) => h.d >= 30 && h.d <= 40)),
        hasCNC: hasRealCncOps,
        cncType: !hasRealCncOps
          ? null
          : nextRole === 'countertop'
            ? 'stone_contour'
            : p.grooves?.length
              ? 'door_design'
              : 'nesting_drill',
      };
      const updated = {
        ...p,
        ...patch,
        role: nextRole,
        isDoor,
        isCnc: hasRealCncOps,
        hasCNC: hasRealCncOps,
        skipPvc: nextFeatures.pvcEdgesCount === 0,
        edges: nextFeatures.pvcEdgesCount === 0 ? [] : p.edges,
        thickness:
          patch.role === 'back_panel' && p.thickness > 8
            ? 4
            : patch.role && patch.role !== 'back_panel' && p.thickness <= 6
              ? thickness
              : p.thickness,
        materialType:
          nextRole === 'back_panel'
            ? 'hdf_back'
            : nextRole === 'countertop'
              ? 'stone_slab'
              : p.materialType === 'hdf_back' || p.materialType === 'stone_slab'
                ? 'melamine_mdf'
                : p.materialType,
        features: nextFeatures,
      };
      const evalRes = evaluatePartRouting(updated);
      const routed = getPartRoute(updated);
      return {
        ...updated,
        hasCNC: evalRes.hasCNC,
        isCnc: evalRes.hasCNC,
        cncReasons: evalRes.cncReasons,
        canonicalStationCodes: evalRes.canonicalStationCodes,
        productionRoute: evalRes.route,
        route: routed.route,
      };
    };

    const nextParts = (result.parts || []).map(applyPatch);
    const nextBomParts = (result.bomParts || []).map(applyPatch);
    const nextAssemblies = (result.detectedAssemblies || []).map((asm) => ({
      ...asm,
      parts: (asm.parts || []).map(applyPatch),
    }));

    syncResult({
      ...result,
      parts: nextParts,
      bomParts: nextBomParts,
      detectedAssemblies: nextAssemblies,
    });
  };

  /* ── ثبت درختی در سفارش (بر اساس یونیت مادر + مرحله‌بندی کارگاه) ── */
  const injectToOrder = () => {
    if (!activeParts.length) return;
    if (typeof addImportedProjectToOrder === 'function') {
      addImportedProjectToOrder({
        parts: activeParts,
        assemblies: result?.detectedAssemblies || [],
        usingGeneratedBom,
        fileName,
        mode,
        thickness,
      });
    } else {
      addImportedPartsToOrder(activeParts, { thickness });
    }
    if (onAfterImport) onAfterImport();
    else if (onClose) onClose();
  };

  const injectAssembliesToKitchen = (replace = true) => {
    const validUnits = (result?.detectedAssemblies || []).filter((a) => a.unitType && a.unitType !== 'misc');
    if (!validUnits.length) return;
    importDxfAssembliesToKitchen(validUnits, { replace });
    if (onJumpToKitchen) onJumpToKitchen();
    else if (onClose) onClose();
  };

  const partPrice = (p) => {
    const area = ((p.length || 0) * (p.width || 0)) / 1_000_000;
    const mat =
      catalogs.materials.find((m) => m.thickness === (p.thickness || 18)) || catalogs.materials[0];
    return Math.round(area * (mat?.pricePerSqm || 3500000) * (p.count || 1));
  };

  // گروه‌بندی درختی جهت خلاصه بالای جدول
  const unitGroupsSummary = useMemo(() => {
    const map = new Map();
    activeParts.forEach((p) => {
      const uid = p.parentUnitId || 'misc';
      const prev = map.get(uid) || {
        id: uid,
        title: p.parentUnitTitle || 'قطعات متفرقه / تک',
        unitType: p.parentUnitType || 'misc',
        count: 0,
      };
      prev.count += p.count || 1;
      map.set(uid, prev);
    });
    return [...map.values()];
  }, [activeParts]);

  const cardContent = (
    <div style={embedded ? embeddedCard : modal} onClick={(e) => e.stopPropagation()}>
      {/* هدر */}
      <div style={header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={headerBadge}>
            <Upload size={18} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              ورود هوشمند فایل اتوکد (DXF) و 3ds Max — تشخیص یونیت، نقش قطعه و مراحل تولید
            </h3>
            <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
              تشخیص خودکار کافی‌بار، هود، یخچال، جزیره، سینک، درب و بدنه (با متن یا بدون متن از روی هندسه) + نمایش زنده ۲D/۳D
            </span>
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} style={iconBtn}>
            <X size={16} />
          </button>
        )}
      </div>

      {/* انتخاب نوع فایل */}
      <div style={modeRow}>
        {IMPORT_MODES.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.key}
              onClick={() => {
                setMode(m.key);
                setResult(null);
                setRawWorkbookRows([]);
                setRawWorkbookMeta('');
                setHeaderRow([]);
                setError('');
                setVisualMode(m.key === '3d' ? '3d' : 'cad');
              }}
              style={{
                ...modeBtn,
                background: mode === m.key ? 'var(--t-accent)' : 'var(--t-bg-panel)',
                color: mode === m.key ? '#fff' : 'var(--t-text-soft)',
              }}
            >
              <Icon size={14} />
              {m.label}
            </button>
          );
        })}
        {typeof onOpenPhotoAnalyzer === 'function' && (
          <button
            type="button"
            onClick={onOpenPhotoAnalyzer}
            style={{
              ...modeBtn,
              background: 'linear-gradient(135deg, rgba(2,132,199,0.22), rgba(124,58,237,0.22))',
              borderColor: 'rgba(56,189,248,0.45)',
              color: 'var(--t-accent-light, #38bdf8)',
            }}
          >
            <Camera size={14} />
            تحلیل عکس (هوشمند)
          </button>
        )}
        <label style={thicknessWrap}>
          <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>ضخامت پیش‌فرض ورق:</span>
          <NumericInput
            value={thickness}
            min={4}
            max={40}
            onChange={(nextThickness) => {
              setThickness(nextThickness);
              applyExcelMapping(rawWorkbookRows, mapping, nextThickness);
            }}
            style={numInput}
          />
          <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>mm</span>
        </label>
      </div>

      {/* ناحیه رها کردن فایل */}
      <div
        style={dropZone}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFile(e.dataTransfer.files[0]);
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept={modeDef.accept}
          style={{ display: 'none' }}
          onChange={(e) => handleFile(e.target.files[0])}
        />
        {loading ? (
          <span style={{ color: 'var(--t-accent-light)', fontSize: 13 }}>
            در حال تحلیل هندسه و تشخیص یونیت‌ها…
          </span>
        ) : (
          <>
            <Upload size={22} color="var(--t-text-faint2)" />
            <span style={{ fontSize: 13, color: 'var(--t-text-mute)' }}>
              فایل اتوکد یا مکس را اینجا رها کنید یا
            </span>
            <button onClick={() => fileRef.current?.click()} style={primaryBtn}>
              انتخاب فایل ({modeDef.accept})
            </button>
            {fileName && (
              <span style={{ fontSize: 12, color: 'var(--t-accent-light)', fontWeight: 700 }}>
                {fileName}
              </span>
            )}
          </>
        )}
      </div>

      {/* مپینگ ستون‌ها برای اکسل */}
      {mode === 'excel' && headerRow.length > 0 && (
        <div style={mappingBox}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-text-soft)', marginBottom: 8 }}>
            مپینگ ستون‌ها (اندیس ستون از ۰ — خالی = استفاده نشده)
          </div>
          <div style={mappingGrid}>
            {[
              { key: 'length', label: 'طول' },
              { key: 'width', label: 'عرض' },
              { key: 'count', label: 'تعداد' },
              { key: 'name', label: 'نام قطعه' },
              { key: 'material', label: 'متریال' },
              { key: 'pvcSides', label: 'ضلع‌های نوار' },
              { key: 'pvc2mm', label: 'نوار ۲میل؟' },
            ].map((f) => (
              <label key={f.key} style={fieldWrap}>
                <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>{f.label}</span>
                <NumericInput
                  min={0}
                  emptyValue={null}
                  placeholder="—"
                  value={mapping[f.key] ?? ''}
                  onChange={(val) => {
                    const nextMapping = {
                      ...mapping,
                      [f.key]: val === null || val === '' ? null : val,
                    };
                    setMapping(nextMapping);
                    applyExcelMapping(rawWorkbookRows, nextMapping, thickness);
                  }}
                  style={numInput}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* خطاها و هشدارها */}
      {error && (
        <div style={errorBox}>
          <AlertTriangle size={14} color="var(--t-danger-light)" /> {error}
        </div>
      )}
      {result?.errors?.map((e, i) => (
        <div key={`e${i}`} style={errorBox}>
          <AlertTriangle size={14} color="var(--t-danger-light)" /> {e}
        </div>
      ))}
      {result?.warnings?.map((w, i) => (
        <div key={`w${i}`} style={warnBox}>
          <AlertTriangle size={14} color="#fbbf24" /> {w}
        </div>
      ))}

      {/* ۱. کارت‌های یونیت‌های شناسایی‌شده (کافی‌بار، هود، یخچال، جزیره، سینک...) با قابلیت تغییر فوری نوع یونیت */}
      {result?.detectedAssemblies?.length > 0 && (
        <div style={assemblyBox}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, color: 'var(--t-text)' }}>
              <FolderTree size={16} color="#a78bfa" />
              <span>
                {result.detectedAssemblies.length} یونیت / گروه مادر شناسایی شد (می‌توانید نوع هر یونیت را اصلاح کنید)
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {result.isShopDrawing && result.bomParts?.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setDxfViewMode('bom')}
                    style={{
                      ...modeBtn,
                      padding: '5px 10px',
                      background: dxfViewMode === 'bom' ? '#7c3aed' : 'var(--t-bg-app)',
                      color: dxfViewMode === 'bom' ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    ریزقطعات کامل ساخت یونیت‌ها ({result.bomParts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDxfViewMode('contours')}
                    style={{
                      ...modeBtn,
                      padding: '5px 10px',
                      background: dxfViewMode === 'contours' ? '#7c3aed' : 'var(--t-bg-app)',
                      color: dxfViewMode === 'contours' ? '#fff' : 'var(--t-text-soft)',
                    }}
                  >
                    فقط خطوط/کانتورهای خام نقشه ({result.parts.length})
                  </button>
                </>
              )}
              <button type="button" onClick={() => injectAssembliesToKitchen(true)} style={primaryBtn}>
                انتقال یونیت‌ها به نمای ۳D آشپزخانه کاردو
              </button>
              <button
                type="button"
                onClick={() => injectAssembliesToKitchen(false)}
                style={{
                  ...modeBtn,
                  padding: '5px 10px',
                  background: 'var(--t-bg-app)',
                  color: 'var(--t-text-soft)',
                  border: '1px solid var(--t-border-strong)',
                }}
              >
                + افزودن به آشپزخانه فعلی
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(255px, 1fr))', gap: 8 }}>
            {result.detectedAssemblies.map((asm) => {
              const uMeta = UNIT_TYPE_META_MAP[asm.unitType] || UNIT_TYPE_META_MAP.base_standard;
              const isFiltered = unitFilterId === asm.id;
              return (
                <div
                  key={asm.id}
                  onClick={() => setUnitFilterId(isFiltered ? 'all' : asm.id)}
                  style={{
                    background: isFiltered ? 'rgba(124,58,237,0.16)' : 'var(--t-bg-app)',
                    border: `1px solid ${isFiltered ? '#a78bfa' : 'var(--t-border-strong)'}`,
                    borderRight: `4px solid ${uMeta.color}`,
                    borderRadius: 9,
                    padding: '8px 10px',
                    fontSize: 11.5,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                    <strong style={{ color: 'var(--t-text)', fontSize: 12 }}>{asm.title}</strong>
                    <span style={{ fontSize: 10.5, color: 'var(--t-accent-light)', whiteSpace: 'nowrap' }}>
                      {asm.parts?.length || 0} قطعه
                    </span>
                  </div>

                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span style={{ fontSize: 10.5, color: 'var(--t-text-faint)' }}>نوع یونیت:</span>
                    <select
                      value={asm.unitType || 'base_standard'}
                      onChange={(e) => handleChangeAssemblyType(asm.id, e.target.value)}
                      style={inlineSelect}
                    >
                      {IMPORT_UNIT_TYPES.filter((u) => u.id !== 'misc').map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ color: 'var(--t-text-faint)', fontSize: 10.5, display: 'flex', justifyContent: 'space-between' }}>
                    <span dir="ltr">
                      {asm.width}×{asm.height}×{asm.depth}mm
                    </span>
                    <span title={asm.detectionReason} style={{ color: 'var(--t-text-mute)' }}>
                      {asm.detectionReason?.slice(0, 28)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ۲. نمایشگر زنده و تعاملی فایل واردشده (۳D چرخشی برای 3ds Max / ۲D CAD برای اتوکد) */}
      {(result?.boxes3d?.length > 0 || result?.rawDrawing?.islands?.length > 0 || activeParts.length > 0) && (
        <div>
          <div style={{ display: 'flex', gap: 6, margin: '10px 18px 0', alignItems: 'center', flexWrap: 'wrap' }}>
            {result?.boxes3d?.length > 0 && (
              <button
                type="button"
                onClick={() => setVisualMode('3d')}
                style={{
                  ...modeBtn,
                  padding: '5px 10px',
                  background: visualMode === '3d' ? '#7c3aed' : 'var(--t-bg-panel)',
                  color: visualMode === '3d' ? '#fff' : 'var(--t-text-soft)',
                }}
              >
                <Box size={13} /> نمای سه‌بعدی تعاملی 3ds Max ({fileName})
              </button>
            )}
            {result?.rawDrawing?.islands?.length > 0 && (
              <button
                type="button"
                onClick={() => setVisualMode('cad')}
                style={{
                  ...modeBtn,
                  padding: '5px 10px',
                  background: visualMode === 'cad' ? '#0284c7' : 'var(--t-bg-panel)',
                  color: visualMode === 'cad' ? '#fff' : 'var(--t-text-soft)',
                }}
              >
                <Layers size={13} /> نمای کامل نقشه اتوکد ({fileName})
              </button>
            )}
            <button
              type="button"
              onClick={() => setVisualMode('parts')}
              style={{
                ...modeBtn,
                padding: '5px 10px',
                background: visualMode === 'parts' ? '#0284c7' : 'var(--t-bg-panel)',
                color: visualMode === 'parts' ? '#fff' : 'var(--t-text-soft)',
              }}
            >
              چیدمان تفکیکی قطعات ({activeParts.length})
            </button>
            <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
              روی هر قطعه در تصویر یا جدول کلیک کنید تا همزمان هایلایت شود
            </span>
          </div>

          {visualMode === '3d' && result?.boxes3d?.length > 0 ? (
            <div style={{ margin: '10px 18px 0' }}>
              <Suspense
                fallback={
                  <div style={{ height: 390, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#090f1d', borderRadius: 10, color: '#94a3b8', fontSize: 12 }}>
                    در حال بارگذاری ویوئر سه‌بعدی…
                  </div>
                }
              >
                <Model3DViewer
                  parts={activeParts}
                  boxes3d={result.boxes3d}
                  selectedPartId={selectedPartId}
                  onSelectPart={(id) => setSelectedPartId(id)}
                  height={400}
                />
              </Suspense>
            </div>
          ) : (
            <DxfBlueprintViewer
              rawDrawing={visualMode === 'cad' ? result?.rawDrawing : null}
              parts={visualMode === 'cad' ? result?.parts || [] : activeParts}
              assemblies={visualMode === 'cad' ? result?.detectedAssemblies || [] : []}
              selectedPartId={selectedPartId}
              onSelectPart={(p) => setSelectedPartId(p?.id || null)}
              height={390}
            />
          )}
        </div>
      )}

      {/* ۳. جدول درختی بازبینی سریع قطعات، منشأ یونیت، نقش قطعه و مراحل استاندارد تولید */}
      {activeParts.length > 0 && (
        <div style={previewBox}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: 'var(--t-success-light)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <CheckCircle2 size={15} /> {activeParts.length} ردیف قطعه در {unitGroupsSummary.length} گروه یونیتی
              </span>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>{result.meta}</span>
            </div>

            <button onClick={injectToOrder} style={{ ...primaryBtn, background: 'var(--t-success)', padding: '8px 16px' }}>
              <span>ثبت درختی در سفارش و شروع مرحله‌بندی تولید</span>
              <ArrowLeft size={14} />
            </button>
          </div>

          {/* نوار فیلتر درخت یونیت‌ها */}
          {unitGroupsSummary.length > 1 && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => setUnitFilterId('all')}
                style={{
                  ...filterChip,
                  background: unitFilterId === 'all' ? 'var(--t-accent)' : 'var(--t-bg-app)',
                  color: unitFilterId === 'all' ? '#fff' : 'var(--t-text-soft)',
                }}
              >
                همه یونیت‌ها ({activeParts.length})
              </button>
              {unitGroupsSummary.map((ug) => (
                <button
                  key={ug.id}
                  type="button"
                  onClick={() => setUnitFilterId(ug.id)}
                  style={{
                    ...filterChip,
                    background: unitFilterId === ug.id ? '#7c3aed' : 'var(--t-bg-app)',
                    color: unitFilterId === ug.id ? '#fff' : 'var(--t-text-soft)',
                  }}
                >
                  {ug.title} ({ug.count})
                </button>
              ))}
            </div>
          )}

          <div style={{ overflowX: 'auto' }}>
            <table style={table}>
              <thead>
                <tr>
                  <th style={th}>#</th>
                  <th style={th}>نام قطعه</th>
                  <th style={th}>از کجا آمده (یونیت مادر)</th>
                  <th style={th}>نقش قطعه (قابل تغییر)</th>
                  <th style={th}>طول×عرض×ضخامت (تعداد)</th>
                  <th style={th}>مرحله بعدی و مسیر کارگاه MDF</th>
                  <th style={th}>تخمین قیمت</th>
                </tr>
              </thead>
              <tbody>
                {filteredParts.slice(0, 80).map((p, idx) => {
                  const cnc = computeCncParams(p, { thickness });
                  const evalRes = evaluatePartRouting(p);
                  const route = evalRes.route.filter((s) => s.active);
                  const cncReasons = evalRes.cncReasons || [];
                  const hasCNC = Boolean(evalRes.hasCNC);
                  const roleMeta = PART_ROLE_META_MAP[p.role] || PART_ROLE_META_MAP.carcass;
                  const extraInfo = [
                    p.holes?.length ? `${p.holes.length} سوراخ` : null,
                    p.grooves?.length ? `${p.grooves.length} شیار (${cnc.cutDepthMm}mm)` : null,
                    p.pockets?.length ? `${p.pockets.length} پاکت/برش داخلی` : null,
                  ].filter(Boolean);

                  return (
                    <tr
                      key={`${p.id}_${idx}`}
                      onClick={() => setSelectedPartId(p.id)}
                      style={{
                        ...tr,
                        cursor: 'pointer',
                        background: p.id === selectedPartId ? 'rgba(124,58,237,0.16)' : 'transparent',
                      }}
                    >
                      <td style={td}>{idx + 1}</td>
                      <td style={td}>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: 10, color: 'var(--t-text-faint)' }}>
                          {[p.materialLabel, p.layer ? `لایه: ${p.layer}` : null, ...extraInfo]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </td>

                      {/* یونیت مادر */}
                      <td style={td} onClick={(e) => e.stopPropagation()}>
                        {result?.detectedAssemblies?.length > 0 ? (
                          <select
                            value={p.parentUnitId || 'misc'}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              if (nextId === 'misc') {
                                handleUpdatePartField(p.id, {
                                  parentUnitId: 'misc',
                                  parentUnitTitle: 'قطعات متفرقه / تک',
                                  parentUnitType: 'misc',
                                });
                              } else {
                                const asm = result.detectedAssemblies.find((a) => a.id === nextId);
                                if (asm) {
                                  handleUpdatePartField(p.id, {
                                    parentUnitId: asm.id,
                                    parentUnitTitle: asm.title,
                                    parentUnitType: asm.unitType,
                                  });
                                }
                              }
                            }}
                            style={inlineSelect}
                          >
                            {result.detectedAssemblies.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.title}
                              </option>
                            ))}
                            <option value="misc">قطعات متفرقه / تک</option>
                          </select>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                            {p.parentUnitTitle || 'قطعات متفرقه'}
                          </span>
                        )}
                      </td>

                      {/* تغییر سریع نقش قطعه */}
                      <td style={td} onClick={(e) => e.stopPropagation()}>
                        <select
                          value={p.role || 'carcass'}
                          onChange={(e) => handleUpdatePartField(p.id, { role: e.target.value })}
                          style={{
                            ...inlineSelect,
                            background: roleMeta.bg,
                            color: roleMeta.color,
                            borderColor: `${roleMeta.color}55`,
                            fontWeight: 700,
                          }}
                        >
                          {IMPORT_PART_ROLES.map((r) => (
                            <option key={r.id} value={r.id} style={{ background: '#0f172a', color: '#f8fafc' }}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td style={td} dir="ltr">
                        {Math.round(p.length)}×{Math.round(p.width)}×{p.thickness}{' '}
                        {p.count > 1 ? `(×${p.count})` : ''}
                      </td>

                      {/* زنجیره گام‌به‌گام ایستگاه‌های کارگاه + دلایل CNC */}
                      <td style={td}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center' }}>
                          {route.map((st, sIdx) => {
                            const stColor = STATION_COLORS[st.category] || STATION_COLORS[st.id] || '#38bdf8';
                            const isFirst = sIdx === 0;
                            const tooltipText =
                              st.category === 'cnc' && cncReasons.length
                                ? `${st.title} — دلایل CNC: ${cncReasons.join('، ')}`
                                : `${st.title} — ${st.description || ''}`;
                            return (
                              <React.Fragment key={`${st.id}_${sIdx}`}>
                                <span
                                  title={tooltipText}
                                  style={{
                                    fontSize: 9.5,
                                    padding: '2px 6px',
                                    borderRadius: 4,
                                    background: isFirst ? stColor : `${stColor}20`,
                                    color: isFirst ? '#fff' : stColor,
                                    border: `1px solid ${stColor}55`,
                                    fontWeight: isFirst ? 800 : 600,
                                  }}
                                >
                                  {sIdx + 1}. {st.code}
                                </span>
                                {sIdx < route.length - 1 && (
                                  <span style={{ fontSize: 9, color: 'var(--t-text-faint)' }}>←</span>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                          {hasCNC && cncReasons.length > 0 ? (
                            cncReasons.slice(0, 3).map((reason, rIdx) => (
                              <span
                                key={`cnc_r_${rIdx}`}
                                title={`دلیل ارجاع به ایستگاه CNC: ${reason}`}
                                style={{
                                  fontSize: 9,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background: 'rgba(124, 58, 237, 0.16)',
                                  color: '#c4b5fd',
                                  border: '1px solid rgba(124, 58, 237, 0.4)',
                                  fontWeight: 600,
                                }}
                              >
                                CNC: {reason}
                              </span>
                            ))
                          ) : (
                            <span
                              title="این قطعه هیچ عملیات CNC (شیار، سوراخ، پاکت یا کانتور غیرمستطیلی) ندارد و مستقیم از مسیر بدون CNC عبور می‌کند"
                              style={{
                                fontSize: 9,
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'rgba(16, 185, 129, 0.14)',
                                color: '#34d399',
                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                fontWeight: 600,
                              }}
                            >
                              بدون نیاز به CNC
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={td}>{partPrice(p).toLocaleString('fa-IR')} ت</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div
        style={{
          padding: 20,
          height: '100%',
          overflowY: 'auto',
          background: 'var(--t-bg-deep)',
          direction: 'rtl',
        }}
      >
        {cardContent}
      </div>
    );
  }

  return (
    <div style={overlay} onClick={onClose}>
      {cardContent}
    </div>
  );
}

/* ── استایل‌ها ── */
const embeddedCard = {
  maxWidth: 1180,
  margin: '0 auto',
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)',
  borderRadius: 14,
  display: 'flex',
  flexDirection: 'column',
  paddingBottom: 16,
  boxShadow: '0 8px 28px rgba(0,0,0,0.08)',
};
const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(2,6,23,0.75)',
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  direction: 'rtl',
};
const modal = {
  width: 'min(1080px, 95vw)',
  maxHeight: '90vh',
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border)',
  borderRadius: 14,
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
  overflowY: 'auto',
  padding: '0 0 16px',
};
const header = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '14px 18px',
  borderBottom: '1px solid var(--t-border)',
  position: 'sticky',
  top: 0,
  background: 'var(--t-bg-modal)',
  zIndex: 5,
};
const headerBadge = {
  width: 34,
  height: 34,
  borderRadius: 8,
  background: '#7c3aed',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
};
const modeRow = { display: 'flex', gap: 6, padding: '12px 18px 0', flexWrap: 'wrap', alignItems: 'center' };
const modeBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  border: 'none',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--t-text-soft)',
  padding: '7px 12px',
  borderRadius: 7,
};
const thicknessWrap = { display: 'flex', alignItems: 'center', gap: 6, marginRight: 'auto' };
const numInput = {
  width: 64,
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  color: 'var(--t-accent-light)',
  padding: '5px 8px',
  fontSize: 12,
  outline: 'none',
};
const dropZone = {
  margin: '12px 18px 0',
  padding: 22,
  border: '2px dashed var(--t-border-strong)',
  borderRadius: 10,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  flexWrap: 'wrap',
};
const primaryBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: 'var(--t-accent)',
  color: '#fff',
  border: 'none',
  borderRadius: 7,
  padding: '7px 14px',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};
const mappingBox = {
  margin: '10px 18px 0',
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 10,
  padding: 12,
};
const mappingGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 };
const fieldWrap = { display: 'flex', flexDirection: 'column', gap: 3 };
const errorBox = {
  margin: '8px 18px 0',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  background: 'rgba(239,68,68,0.1)',
  border: '1px solid rgba(239,68,68,0.3)',
  borderRadius: 8,
  padding: '8px 12px',
  fontSize: 12,
  color: 'var(--t-danger-light)',
};
const warnBox = {
  margin: '8px 18px 0',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  background: 'rgba(245,158,11,0.08)',
  border: '1px solid rgba(245,158,11,0.3)',
  borderRadius: 8,
  padding: '8px 12px',
  fontSize: 12,
  color: '#fcd34d',
};
const previewBox = {
  margin: '10px 18px 0',
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 10,
  padding: 12,
};
const assemblyBox = {
  margin: '10px 18px 0',
  background: 'rgba(124,58,237,0.08)',
  border: '1px solid rgba(124,58,237,0.3)',
  borderRadius: 10,
  padding: 12,
};
const inlineSelect = {
  background: 'var(--t-bg-deep)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 5,
  color: 'var(--t-text)',
  padding: '3px 6px',
  fontSize: 11,
  cursor: 'pointer',
  maxWidth: 175,
};
const filterChip = {
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
};
const table = { width: '100%', borderCollapse: 'collapse', fontSize: 11.5 };
const th = {
  textAlign: 'right',
  color: 'var(--t-text-faint)',
  fontWeight: 600,
  padding: '6px 7px',
  borderBottom: '1px solid var(--t-border)',
  whiteSpace: 'nowrap',
};
const tr = { borderBottom: '1px solid var(--t-border-soft)' };
const td = { color: 'var(--t-text-soft)', padding: '6px 7px' };
const iconBtn = {
  background: 'var(--t-border)',
  border: '1px solid var(--t-border-strong)',
  color: 'var(--t-text-soft2)',
  width: 30,
  height: 30,
  borderRadius: 6,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export default ImportPanel;
