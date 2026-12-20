"use client";

import * as React from "react";
import type { WoodMaterialProfile } from "@warehouse-os/wood-engine";
import {
  CheckCircle2,
  Link2,
  Link2Off,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import {
  createWoodMaterial,
  listWoodMaterials,
  notifyWoodMaterialsUpdated,
  searchWarehouseProducts,
  seedDefaultWoodMaterials,
  updateWoodMaterial,
  type WarehouseProductSearchItem,
  type WoodMaterialBankItem,
} from "@/lib/studio-free-entry-api";
import { cn } from "@/lib/utils";
import { StudioNumberInput } from "./StudioNumberInput";

export interface MaterialBankPanelProps {
  canManage: boolean;
}

const MATERIAL_KIND_LABELS: Record<WoodMaterialProfile["materialKind"], string> = {
  MDF: "ام‌دی‌اف (MDF)",
  PARTICLEBOARD: "نئوپان",
  PLYWOOD: "تخته‌لایه (پلای‌وود)",
  HDF: "اچ‌دی‌اف (HDF)",
  SOLID_WOOD: "چوب طبیعی",
  PVC_FOAM: "پی‌وی‌سی فوم",
  GLASS: "شیشه",
  METAL_PROFILE: "پروفیل فلزی",
  OTHER: "سایر",
};

const MAPPING_STATUS_META: Record<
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

interface MaterialFormState {
  editingId: string | null;
  code: string;
  nameFa: string;
  materialKind: WoodMaterialProfile["materialKind"];
  nominalThicknessMm: number;
  actualThicknessMm?: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  defaultGrain: WoodMaterialProfile["grainDirection"];
  allowRotation: boolean;
  bendable: boolean;
  minBendRadiusMm?: number;
  productId: string | null;
  selectedProduct: WarehouseProductSearchItem | null;
}

function makeEmptyFormState(): MaterialFormState {
  return {
    editingId: null,
    code: "",
    nameFa: "",
    materialKind: "MDF",
    nominalThicknessMm: 18,
    actualThicknessMm: undefined,
    sheetWidthMm: 3660,
    sheetHeightMm: 1830,
    defaultGrain: "NONE",
    allowRotation: true,
    bendable: false,
    minBendRadiusMm: undefined,
    productId: null,
    selectedProduct: null,
  };
}

function makeEditFormState(mat: WoodMaterialBankItem): MaterialFormState {
  const firstSheet = mat.allowedSheetSizes?.[0];
  return {
    editingId: mat.id,
    code: mat.code,
    nameFa: mat.nameFa,
    materialKind: mat.materialKind,
    nominalThicknessMm: mat.nominalThicknessMm,
    actualThicknessMm:
      typeof mat.actualThicknessMm === "number" ? mat.actualThicknessMm : undefined,
    sheetWidthMm: firstSheet?.widthMm ?? 3660,
    sheetHeightMm: firstSheet?.heightMm ?? 1830,
    defaultGrain: mat.grainDirection ?? mat.defaultGrain ?? "NONE",
    allowRotation: mat.allowRotation ?? true,
    bendable: Boolean(mat.bendable),
    minBendRadiusMm:
      typeof mat.minBendRadiusMm === "number" ? mat.minBendRadiusMm : undefined,
    productId: mat.productId ?? mat.product?.id ?? null,
    selectedProduct: mat.product
      ? {
          id: mat.product.id,
          sku: mat.product.sku ?? null,
          name: mat.product.name,
          unit: mat.product.unit ?? null,
        }
      : null,
  };
}

export function MaterialBankPanel({ canManage }: MaterialBankPanelProps): React.JSX.Element {
  const [materials, setMaterials] = React.useState<WoodMaterialBankItem[]>([]);
  const [fromApi, setFromApi] = React.useState(true);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "ALL" | WoodMaterialProfile["mappingStatus"]
  >("ALL");

  const [formOpen, setFormOpen] = React.useState(false);
  const [form, setForm] = React.useState<MaterialFormState>(() => makeEmptyFormState());
  const [formError, setFormError] = React.useState<string | null>(null);
  const [formBusy, setFormBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [seedBusy, setSeedBusy] = React.useState(false);

  const [productQuery, setProductQuery] = React.useState("");
  const [productResults, setProductResults] = React.useState<WarehouseProductSearchItem[]>([]);
  const [productSearchBusy, setProductSearchBusy] = React.useState(false);
  const [productSearched, setProductSearched] = React.useState(false);

  const loadMaterials = React.useCallback(async () => {
    setLoading(true);
    const res = await listWoodMaterials();
    setMaterials(res.materials);
    setFromApi(res.fromApi);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void loadMaterials();
  }, [loadMaterials]);

  const filteredMaterials = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (statusFilter !== "ALL" && m.mappingStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        m.nameFa.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        String(m.nominalThicknessMm).includes(q) ||
        (m.product?.name ?? "").toLowerCase().includes(q) ||
        (m.product?.sku ?? "").toLowerCase().includes(q)
      );
    });
  }, [materials, searchQuery, statusFilter]);

  const openCreateForm = () => {
    setForm(makeEmptyFormState());
    setFormError(null);
    setProductQuery("");
    setProductResults([]);
    setProductSearched(false);
    setFormOpen(true);
  };

  const openEditForm = (mat: WoodMaterialBankItem) => {
    setForm(makeEditFormState(mat));
    setFormError(null);
    setProductQuery(mat.product?.name ?? "");
    setProductResults([]);
    setProductSearched(false);
    setFormOpen(true);
  };

  const handleSearchProducts = async () => {
    setProductSearchBusy(true);
    try {
      const items = await searchWarehouseProducts(productQuery);
      setProductResults(items);
      setProductSearched(true);
    } catch {
      setProductResults([]);
      setProductSearched(true);
    } finally {
      setProductSearchBusy(false);
    }
  };

  const handleSeedDefaults = async () => {
    if (!canManage) return;
    setSeedBusy(true);
    setFeedback(null);
    try {
      const res = await seedDefaultWoodMaterials();
      await loadMaterials();
      notifyWoodMaterialsUpdated();
      setFeedback(`متریال‌های پیش‌فرض بارگذاری شد (${res.seeded} جدید، ${res.skipped} موجود).`);
    } catch {
      setFeedback("خطا در بارگذاری متریال‌های پیش‌فرض.");
    } finally {
      setSeedBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError(null);

    const code = form.code.trim();
    const nameFa = form.nameFa.trim();
    if (!form.editingId && !code) {
      setFormError("کد متریال الزامی است.");
      return;
    }
    if (!nameFa) {
      setFormError("نام فارسی متریال الزامی است.");
      return;
    }
    if (!(form.nominalThicknessMm > 0) || !(form.sheetWidthMm > 0) || !(form.sheetHeightMm > 0)) {
      setFormError("ضخامت و ابعاد ورق باید بزرگ‌تر از صفر باشند.");
      return;
    }

    setFormBusy(true);
    try {
      const hasGrain = form.defaultGrain !== "NONE";
      const sheetSizes = [{ widthMm: form.sheetWidthMm, heightMm: form.sheetHeightMm }];

      if (form.editingId) {
        await updateWoodMaterial(form.editingId, {
          nameFa,
          materialKind: form.materialKind,
          nominalThicknessMm: form.nominalThicknessMm,
          actualThicknessMm: form.actualThicknessMm ?? null,
          allowedSheetSizes: sheetSizes,
          hasGrain,
          defaultGrain: form.defaultGrain,
          allowRotation: form.allowRotation,
          bendable: form.bendable,
          minBendRadiusMm: form.bendable ? (form.minBendRadiusMm ?? null) : null,
          productId: form.productId,
        });
        setFeedback(`متریال «${nameFa}» به‌روزرسانی شد.`);
      } else {
        await createWoodMaterial({
          code,
          nameFa,
          materialKind: form.materialKind,
          nominalThicknessMm: form.nominalThicknessMm,
          ...(form.actualThicknessMm ? { actualThicknessMm: form.actualThicknessMm } : {}),
          allowedSheetSizes: sheetSizes,
          hasGrain,
          defaultGrain: form.defaultGrain,
          allowRotation: form.allowRotation,
          bendable: form.bendable,
          ...(form.bendable && form.minBendRadiusMm
            ? { minBendRadiusMm: form.minBendRadiusMm }
            : {}),
          ...(form.productId ? { productId: form.productId } : {}),
        });
        setFeedback(`متریال «${nameFa}» در بانک متریال ثبت شد.`);
      }
      await loadMaterials();
      notifyWoodMaterialsUpdated();
      setFormOpen(false);
    } catch {
      setFormError("ذخیره متریال روی سرور با خطا مواجه شد.");
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div data-testid="material-bank-panel" className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-bold text-white">بانک متریال و اتصال به کالای انبار</div>
          <div className="text-[11px] text-[#9ca3af]">
            تعریف پروفیل ورق‌ها، ضخامت واقعی، جهت رگه و تطبیق با SKU انبار ({materials.length} مورد)
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={seedBusy}
              data-testid="material-bank-seed-btn"
              onClick={() => void handleSeedDefaults()}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2.5 text-[11px] text-[#e5e7eb] hover:border-[#38bdf8] disabled:opacity-50"
            >
              <Sparkles className="size-3.5 text-amber-300" />
              <span>تولید پیش‌فرض‌ها</span>
            </button>
            <button
              type="button"
              data-testid="material-bank-new-btn"
              onClick={openCreateForm}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#38bdf8]/50 bg-[#0284c7] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0ea5e9]"
            >
              <Plus className="size-3.5" />
              <span>+ متریال جدید</span>
            </button>
          </div>
        )}
      </div>

      {!canManage && (
        <div
          data-testid="material-bank-rbac-note"
          className="rounded border border-[#454a54] bg-[#1c1e22] px-3 py-2 text-[11px] text-[#c4c9d4]"
        >
          ایجاد و ویرایش بانک متریال یا اتصال به کالای انبار فقط برای مدیر یا مدیر تولید مجاز است (حالت فقط‌خواندنی).
        </div>
      )}

      {!fromApi && (
        <div className="rounded border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-[10.5px] text-amber-200">
          ارتباط با سرور متریال برقرار نشد؛ پروفیل‌های پیش‌فرض محلی نمایش داده می‌شوند.
        </div>
      )}

      {feedback && (
        <div
          data-testid="material-bank-feedback"
          className="flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-950/30 px-3 py-1.5 text-[11px] text-emerald-300"
        >
          <CheckCircle2 className="size-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1.5 right-2 size-3.5 text-[#9ca3af]" />
          <input
            type="text"
            data-testid="material-bank-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجوی نام، کد متریال، ضخامت یا SKU انبار..."
            className="h-7 w-full rounded border border-[#454a54] bg-[#1c1e22] pr-7 pl-2 text-[11px] text-white focus:border-[#38bdf8] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["ALL", "همه"],
              ["MAPPED", "تطبیق‌شده"],
              ["EXPERIMENTAL", "آزمایشی"],
              ["NEEDS_MAPPING", "نیازمند تطبیق"],
            ] as const
          ).map(([stKey, stLabel]) => (
            <button
              key={stKey}
              type="button"
              data-testid={`material-bank-filter-${stKey}`}
              onClick={() => setStatusFilter(stKey)}
              className={cn(
                "h-7 rounded border px-2 text-[10.5px] transition-colors",
                statusFilter === stKey
                  ? "border-[#38bdf8] bg-[#0284c7]/25 font-semibold text-white"
                  : "border-[#454a54] bg-[#1c1e22] text-[#c4c9d4] hover:text-white",
              )}
            >
              {stLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Create / Edit Form */}
      {formOpen && canManage && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-testid="material-bank-form"
          className="space-y-3 rounded-lg border border-[#38bdf8]/45 bg-[#1b1f26] p-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-white">
              {form.editingId ? `ویرایش متریال (${form.code})` : "ثبت متریال جدید در بانک"}
            </span>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-[11px] text-[#9ca3af] hover:text-white"
            >
              بستن
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">کد متریال (انگلیسی)</span>
              <input
                type="text"
                dir="ltr"
                disabled={Boolean(form.editingId)}
                data-testid="material-form-code"
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                placeholder="MAT-MDF-18-OAK"
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white disabled:opacity-60"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[10.5px] text-[#c4c9d4]">نام فارسی متریال</span>
              <input
                type="text"
                data-testid="material-form-nameFa"
                value={form.nameFa}
                onChange={(e) => setForm((prev) => ({ ...prev, nameFa: e.target.value }))}
                placeholder="ام‌دی‌اف ۱۸ میل روکش بلوط"
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">نوع متریال</span>
              <select
                data-testid="material-form-kind"
                value={form.materialKind}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    materialKind: e.target.value as WoodMaterialProfile["materialKind"],
                  }))
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {(Object.keys(MATERIAL_KIND_LABELS) as WoodMaterialProfile["materialKind"][]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {MATERIAL_KIND_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">ضخامت اسمی (mm)</span>
              <StudioNumberInput
                variant="raw"
                minExclusive={0}
                data-testid="material-form-thickness"
                value={form.nominalThicknessMm}
                onCommit={(v) => setForm((prev) => ({ ...prev, nominalThicknessMm: v }))}
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">ضخامت واقعی کولیس (mm)</span>
              <StudioNumberInput
                variant="raw"
                minExclusive={0}
                data-testid="material-form-actual-thickness"
                value={form.actualThicknessMm}
                onCommit={(v) => setForm((prev) => ({ ...prev, actualThicknessMm: v }))}
                onClear={() => setForm((prev) => ({ ...prev, actualThicknessMm: undefined }))}
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">جهت رگه پیش‌فرض</span>
              <select
                data-testid="material-form-grain"
                value={form.defaultGrain}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    defaultGrain: e.target.value as WoodMaterialProfile["grainDirection"],
                  }))
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                <option value="NONE">بدون رگه (آزاد)</option>
                <option value="LENGTHWISE">طولی</option>
                <option value="WIDTHWISE">عرضی</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">طول ورق (mm)</span>
              <StudioNumberInput
                variant="raw"
                minExclusive={0}
                data-testid="material-form-sheet-width"
                value={form.sheetWidthMm}
                onCommit={(v) => setForm((prev) => ({ ...prev, sheetWidthMm: v }))}
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] text-[#c4c9d4]">عرض ورق (mm)</span>
              <StudioNumberInput
                variant="raw"
                minExclusive={0}
                data-testid="material-form-sheet-height"
                value={form.sheetHeightMm}
                onCommit={(v) => setForm((prev) => ({ ...prev, sheetHeightMm: v }))}
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white"
              />
            </label>
            <div className="flex flex-col justify-end gap-1.5 pb-1">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#e5e7eb]">
                <input
                  type="checkbox"
                  data-testid="material-form-allow-rotation"
                  checked={form.allowRotation}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, allowRotation: e.target.checked }))
                  }
                />
                <span>مجاز به چرخش در چیدمان</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#e5e7eb]">
                <input
                  type="checkbox"
                  data-testid="material-form-bendable"
                  checked={form.bendable}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, bendable: e.target.checked }))
                  }
                />
                <span>قابل خمش (قوس)</span>
              </label>
            </div>
            {form.bendable && (
              <label className="space-y-1">
                <span className="text-[10.5px] text-[#c4c9d4]">حداقل شعاع خمش (mm)</span>
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  data-testid="material-form-min-radius"
                  value={form.minBendRadiusMm}
                  onCommit={(v) => setForm((prev) => ({ ...prev, minBendRadiusMm: v }))}
                  className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-[11px] text-white"
                />
              </label>
            )}
          </div>

          {/* Warehouse Product Mapping Section */}
          <div
            data-testid="material-form-product-mapper"
            className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <Package className="size-3.5 text-[#2dd4bf]" />
                <span>اتصال به کالای انبار (برای موجودی و بهای تمام‌شده)</span>
              </div>
              {form.productId && (
                <button
                  type="button"
                  data-testid="material-form-unlink-product"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, productId: null, selectedProduct: null }))
                  }
                  className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/25"
                >
                  <Link2Off className="size-3" />
                  <span>قطع اتصال کالا</span>
                </button>
              )}
            </div>

            {form.productId && (
              <div
                data-testid="material-form-selected-product"
                className="flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[10.5px] text-emerald-200"
              >
                <Link2 className="size-3 shrink-0 text-emerald-400" />
                <span>
                  متصل به:{" "}
                  <strong>{form.selectedProduct?.name ?? form.productId}</strong>
                  {form.selectedProduct?.sku ? ` (${form.selectedProduct.sku})` : ""}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="material-form-product-search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="جستجوی نام یا SKU کالای انبار..."
                className="h-7 flex-1 rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
              />
              <button
                type="button"
                disabled={productSearchBusy}
                data-testid="material-form-product-search-btn"
                onClick={() => void handleSearchProducts()}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-2.5 text-[11px] text-[#7dd3fc] hover:border-[#38bdf8] disabled:opacity-50"
              >
                {productSearchBusy ? "در حال جستجو..." : "جستجو در انبار"}
              </button>
            </div>

            {productSearched && productResults.length === 0 && (
              <div className="text-[10.5px] text-[#9ca3af]">کالایی در انبار یافت نشد.</div>
            )}

            {productResults.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {productResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`material-form-product-option-${p.id}`}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        productId: p.id,
                        selectedProduct: p,
                      }))
                    }
                    className={cn(
                      "flex w-full items-center justify-between rounded border px-2 py-1 text-right text-[10.5px] transition",
                      form.productId === p.id
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-200"
                        : "border-[#3a3d45] bg-[#24262b] text-[#e5e7eb] hover:border-[#38bdf8]",
                    )}
                  >
                    <span className="truncate font-medium">{p.name}</span>
                    <span dir="ltr" className="font-mono text-[10px] text-[#9ca3af]">
                      {p.sku ?? p.id}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {formError && (
            <div data-testid="material-form-error" className="text-[11px] text-rose-400">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-7 rounded border border-[#454a54] bg-[#24262b] px-3 text-[11px] text-[#e5e7eb]"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={formBusy}
              data-testid="material-form-submit"
              className="h-7 rounded bg-[#0f766e] px-3 text-[11px] font-semibold text-white hover:bg-[#14b8a6] disabled:opacity-50"
            >
              {formBusy
                ? "در حال ذخیره..."
                : form.editingId
                  ? "ذخیره تغییرات متریال"
                  : "ثبت متریال جدید"}
            </button>
          </div>
        </form>
      )}

      {/* Material List */}
      {loading ? (
        <div className="py-4 text-center text-[11px] text-[#9ca3af]">در حال بارگذاری متریال‌ها...</div>
      ) : filteredMaterials.length === 0 ? (
        <div className="rounded border border-dashed border-[#454a54] py-4 text-center text-[11px] text-[#9ca3af]">
          متریالی مطابق فیلتر فعلی یافت نشد.
        </div>
      ) : (
        <div className="max-h-72 space-y-1.5 overflow-y-auto">
          {filteredMaterials.map((mat) => {
            const badge = MAPPING_STATUS_META[mat.mappingStatus];
            const firstSheet = mat.allowedSheetSizes?.[0];
            return (
              <div
                key={mat.id}
                data-testid={`material-bank-row-${mat.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#1c1e22] px-2.5 py-2"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-white">{mat.nameFa}</span>
                    <span className={cn("rounded border px-1.5 py-0.2 text-[9.5px]", badge.cls)}>
                      {badge.labelFa}
                    </span>
                    <span dir="ltr" className="font-mono text-[10px] text-[#9ca3af]">
                      {mat.code}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#c4c9d4]">
                    <span>{MATERIAL_KIND_LABELS[mat.materialKind]}</span>
                    <span dir="ltr" className="font-mono text-[#7dd3fc]">
                      {mat.nominalThicknessMm}mm
                      {typeof mat.actualThicknessMm === "number"
                        ? ` (واقعی ${mat.actualThicknessMm}mm)`
                        : ""}
                      {firstSheet ? ` · ${firstSheet.widthMm}×${firstSheet.heightMm}` : ""}
                    </span>
                    <span
                      data-testid={`material-bank-product-${mat.id}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded border px-1.5 py-0.2 text-[9.5px]",
                        mat.product
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : "border-[#454a54] bg-[#24262b] text-[#9ca3af]",
                      )}
                    >
                      <Package className="size-2.5" />
                      {mat.product
                        ? `${mat.product.sku ?? mat.product.id} — ${mat.product.name}${
                            mat.product.inventorySummary
                              ? ` (موجودی: ${mat.product.inventorySummary.totalQuantity})`
                              : ""
                          }`
                        : "بدون اتصال به کالای انبار"}
                    </span>
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    data-testid={`material-bank-edit-${mat.id}`}
                    onClick={() => openEditForm(mat)}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#454a54] bg-[#24262b] px-2 text-[10.5px] text-[#e5e7eb] hover:border-[#38bdf8]"
                  >
                    <Pencil className="size-3" />
                    <span>ویرایش / اتصال انبار</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
