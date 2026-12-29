"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  resolveMaterialReference,
  validateMaterialThickness,
  type WoodMaterialProfile,
} from "@warehouse-os/wood-engine";
import { AlertTriangle, CheckCircle2, ChevronDown, Search } from "lucide-react";
import {
  getFallbackMaterialProfiles,
  listWoodMaterials,
  WOOD_MATERIALS_UPDATED_EVENT,
} from "@/lib/studio-free-entry-api";
import { cn } from "@/lib/utils";
import { CAD_THEME } from "./cad-theme";

export interface MaterialPickerProps {
  valueMaterialId?: string | null;
  valueMaterialType?: string | null;
  requiredThicknessMm?: number;
  materials?: WoodMaterialProfile[];
  onChange: (profile: WoodMaterialProfile) => void;
  disabled?: boolean;
  compact?: boolean;
  inline?: boolean;
  label?: string;
  className?: string;
  "data-testid"?: string;
}

const MAPPING_BADGE: Record<
  WoodMaterialProfile["mappingStatus"],
  { labelFa: string; cls: string }
> = {
  MAPPED: {
    labelFa: "تطبیق‌شده",
    cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  EXPERIMENTAL: {
    labelFa: "آزمایشی",
    cls: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  NEEDS_MAPPING: {
    labelFa: "نیازمند تطبیق",
    cls: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

export function MaterialPicker({
  valueMaterialId,
  valueMaterialType,
  requiredThicknessMm,
  materials: controlledMaterials,
  onChange,
  disabled = false,
  compact = false,
  inline = false,
  label = "متریال ورق",
  className,
  "data-testid": testId = "material-picker",
}: MaterialPickerProps): React.JSX.Element {
  const [loadedMaterials, setLoadedMaterials] = React.useState<WoodMaterialProfile[]>(() =>
    controlledMaterials ?? getFallbackMaterialProfiles(),
  );
  const [open, setOpen] = React.useState(inline);
  const [query, setQuery] = React.useState("");
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = React.useState<{ top: number; right: number }>({
    top: 64,
    right: 16,
  });

  const updateDropdownCoords = React.useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === "undefined") return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = triggerEl.getBoundingClientRect();
    const dropdownW = 288;
    const dropdownH = 260;

    let top = rect.bottom > 0 ? rect.bottom + 4 : 64;
    if (rect.bottom + dropdownH + 8 > vh && rect.top > dropdownH + 8) {
      top = Math.max(8, rect.top - dropdownH - 4);
    }
    const rawRight = rect.right > 0 ? vw - rect.right : 16;
    const right = Math.max(8, Math.min(vw - dropdownW - 8, rawRight));
    setCoords({ top: Math.round(top), right: Math.round(right) });
  }, []);

  React.useEffect(() => {
    if (!open || inline) return;
    updateDropdownCoords();
    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || dropdownRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateDropdownCoords);
    window.addEventListener("scroll", updateDropdownCoords, true);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateDropdownCoords);
      window.removeEventListener("scroll", updateDropdownCoords, true);
    };
  }, [open, inline, updateDropdownCoords]);

  React.useEffect(() => {
    if (controlledMaterials) {
      setLoadedMaterials(controlledMaterials);
      return;
    }
    if (!open) return;
    let cancelled = false;
    void listWoodMaterials().then(({ materials }) => {
      if (!cancelled && materials.length > 0) {
        setLoadedMaterials(materials);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [controlledMaterials, open]);

  React.useEffect(() => {
    if (controlledMaterials || typeof window === "undefined") return;
    let cancelled = false;
    const handleMaterialsUpdated = () => {
      void listWoodMaterials().then(({ materials }) => {
        if (!cancelled && materials.length > 0) {
          setLoadedMaterials(materials);
        }
      });
    };
    window.addEventListener(WOOD_MATERIALS_UPDATED_EVENT, handleMaterialsUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(WOOD_MATERIALS_UPDATED_EVENT, handleMaterialsUpdated);
    };
  }, [controlledMaterials]);

  const materials = controlledMaterials ?? loadedMaterials;

  const resolved = React.useMemo(() => {
    if (!valueMaterialId) return null;
    const direct = materials.find(
      (m) => m.id === valueMaterialId || m.code === valueMaterialId,
    );
    if (direct) return { profile: direct, isExact: true, status: direct.mappingStatus };
    const engineRes = resolveMaterialReference(valueMaterialId, materials);
    return {
      profile: engineRes.profile,
      isExact: Boolean(engineRes.profile),
      status: engineRes.profile?.mappingStatus ?? ("NEEDS_MAPPING" as const),
    };
  }, [valueMaterialId, materials]);

  const thicknessErrorFa = React.useMemo(() => {
    if (!resolved?.profile || typeof requiredThicknessMm !== "number" || requiredThicknessMm <= 0) {
      return null;
    }
    const issue = validateMaterialThickness(resolved.profile, requiredThicknessMm);
    if (!issue) return null;
    return `ضخامت متریال (${resolved.profile.nominalThicknessMm}mm) با ضخامت مورد نیاز قطعه (${requiredThicknessMm}mm) سازگار نیست.`;
  }, [resolved, requiredThicknessMm]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.nameFa.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        String(m.nominalThicknessMm).includes(q) ||
        m.materialKind.toLowerCase().includes(q),
    );
  }, [materials, query]);

  const activeBadge = resolved?.profile
    ? MAPPING_BADGE[resolved.profile.mappingStatus]
    : valueMaterialId
      ? MAPPING_BADGE.NEEDS_MAPPING
      : null;

  const dropdownNode = open ? (
    <div
      ref={dropdownRef}
      dir="rtl"
      data-testid={`${testId}-dropdown`}
      style={inline ? undefined : { top: `${coords.top}px`, right: `${coords.right}px` }}
      className={cn(
        inline ? "w-full" : "fixed z-[240] w-72 rounded-[2px] border border-[#4a4d55] p-1.5 shadow-2xl",
        CAD_THEME.panelBg,
      )}
    >
      <div className="relative mb-1.5">
        <Search className="pointer-events-none absolute top-1.5 right-2 size-3 text-[#9ca3af]" />
        <input
          type="text"
          data-testid={`${testId}-search`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جستجوی نام، کد یا ضخامت..."
          className={cn(
            "w-full rounded-[2px] border border-[#454a54] bg-[#1c1e22] pr-7 pl-2 text-white focus:border-[#38bdf8] focus:outline-none",
            compact ? "h-6 text-[10px]" : "h-7 text-[11px]",
          )}
        />
      </div>
      <div className="max-h-56 space-y-1 overflow-auto">
        {filtered.length === 0 ? (
          <div className="py-3 text-center text-[10px] text-[#9ca3af]">متریالی یافت نشد.</div>
        ) : (
          filtered.map((mat) => {
            const badge = MAPPING_BADGE[mat.mappingStatus];
            const isSelected = resolved?.profile?.id === mat.id;
            const mismatch =
              typeof requiredThicknessMm === "number" &&
              requiredThicknessMm > 0 &&
              Boolean(validateMaterialThickness(mat, requiredThicknessMm));
            const firstSheet = mat.allowedSheetSizes?.[0];
            return (
              <button
                key={mat.id}
                type="button"
                disabled={disabled}
                data-testid={`${testId}-option-${mat.id}`}
                onClick={() => {
                  onChange(mat);
                  if (!inline) setOpen(false);
                }}
                className={cn(
                  "flex w-full flex-col gap-0.5 rounded-[2px] border px-2 py-1 text-right transition",
                  compact ? "text-[10px]" : "text-[11px]",
                  isSelected
                    ? "border-[#38bdf8] bg-[#0284c7]/20 text-white"
                    : "border-transparent bg-[#1c1e22] text-[#e5e7eb] hover:border-[#454a54]",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-medium">{mat.nameFa}</span>
                  <span className={cn("rounded border px-1 text-[8.5px]", badge.cls)}>
                    {badge.labelFa}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9px] text-[#9ca3af]">
                  <span dir="ltr" style={{ unicodeBidi: "isolate" }}>
                    {mat.nominalThicknessMm}mm
                    {firstSheet ? ` · ${firstSheet.widthMm}×${firstSheet.heightMm}` : ""}
                  </span>
                  <span>
                    {mat.grainDirection !== "NONE" && !mat.allowRotation
                      ? "رگه‌دار (قفل چرخش)"
                      : "چرخش آزاد"}
                  </span>
                </div>
                {mismatch && (
                  <span className="text-[9px] text-rose-300">
                    اختلاف ضخامت با قطعه ({requiredThicknessMm}mm)
                  </span>
                )}
                {isSelected && (
                  <span className="inline-flex items-center gap-1 text-[9px] text-emerald-300">
                    <CheckCircle2 className="size-3" /> انتخاب فعلی
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  ) : null;

  if (inline && dropdownNode) return dropdownNode;
  return (
    <div dir="rtl" data-testid={testId} className={cn("relative", !compact && "space-y-1", className)}>
      {label && !compact && <div className="text-[10px] text-[#c4c9d4]">{label}</div>}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={`${testId}-trigger`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          compact
            ? "flex h-[20px] w-full items-center justify-between gap-1 rounded-[2px] border-0 bg-transparent px-1 py-0 text-right text-[9.5px] text-[#e8e9ec] hover:text-white focus-visible:outline-none"
            : "flex w-full items-center justify-between gap-2 rounded border border-[#454a54] bg-[#1c1e22] px-2 py-1 text-right text-[10.5px] text-[#f3f4f6] hover:border-[#38bdf8] focus-visible:outline-2 focus-visible:outline-[#38bdf8]",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate font-medium">
            {resolved?.profile?.nameFa ??
              valueMaterialType ??
              (valueMaterialId ? `متریال نامشخص (${valueMaterialId})` : "انتخاب متریال...")}
          </span>
          {activeBadge && (
            <span
              className={cn(
                "shrink-0 rounded border px-1 leading-tight",
                compact ? "py-0 text-[8.5px]" : "py-0.2 text-[9px]",
                activeBadge.cls,
              )}
            >
              {activeBadge.labelFa}
            </span>
          )}
        </div>
        <ChevronDown className={cn("shrink-0 text-[#9ca3af]", compact ? "size-3" : "size-3.5")} />
      </button>

      {!compact && valueMaterialId && !resolved?.profile && (
        <div
          data-testid={`${testId}-unknown-warning`}
          className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/40 px-2 py-1 text-[9.5px] text-rose-200"
        >
          <AlertTriangle className="size-3 shrink-0 text-rose-400" />
          <span>شناسه متریال «{valueMaterialId}» در کاتالوگ کارگاه تطبیق داده نشده است.</span>
        </div>
      )}

      {!compact && thicknessErrorFa && (
        <div
          data-testid={`${testId}-thickness-error`}
          className="flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/40 px-2 py-1 text-[9.5px] text-rose-200"
        >
          <AlertTriangle className="size-3 shrink-0 text-rose-400" />
          <span>{thicknessErrorFa}</span>
        </div>
      )}

      {dropdownNode && (typeof document !== "undefined" ? createPortal(dropdownNode, document.body) : dropdownNode)}
    </div>
  );
}
