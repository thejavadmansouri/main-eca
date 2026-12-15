"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  FileEdit,
  FolderOpen,
  Layers,
  Loader2,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";

import { unitLabel } from "@/lib/currency";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Role, WoodOrderDraftSummary } from "@/lib/types";

export const LEGACY_WIZARD_DRAFT_PREFIX = "kardo_wood_wizard_draft_v3:";
export const EMERGENCY_WIZARD_AUTOSAVE_PREFIX = "kardo_wood_wizard_autosave_v4:";
export const ACTIVE_WIZARD_SESSION_PREFIX = "kardo_wood_active_wizard_session_v1:";
const STALE_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ActiveWizardSessionState {
  open: boolean;
  draftId: string | null;
  scopeKey: string;
  updatedAt: string;
}

export function getActiveWizardSessionKey(pageKey: string, userId?: string | null): string {
  return `${ACTIVE_WIZARD_SESSION_PREFIX}${userId || "anon"}:${pageKey || "wood-industry"}`;
}

export function writeActiveWizardSession(
  pageKey: string,
  session: ActiveWizardSessionState,
  userId?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      getActiveWizardSessionKey(pageKey, userId),
      JSON.stringify(session),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readActiveWizardSession(
  pageKey: string,
  userId?: string | null,
): ActiveWizardSessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(getActiveWizardSessionKey(pageKey, userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.open !== true) return null;
    return {
      open: true,
      draftId: typeof parsed.draftId === "string" && parsed.draftId.trim() ? parsed.draftId.trim() : null,
      scopeKey: typeof parsed.scopeKey === "string" && parsed.scopeKey.trim() ? parsed.scopeKey.trim() : "new",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

export function clearActiveWizardSession(pageKey: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(getActiveWizardSessionKey(pageKey, userId));
  } catch {}
}

export interface LocalEmergencyDraftEntry {
  storageKey: string;
  source: "autosave_v4" | "legacy_v3";
  scopeKey: string;
  savedAt: string | null;
  currentStep: number;
  customerName: string | null;
  customerPhone: string | null;
  projectTitle: string | null;
  productType: string | null;
  partsCount: number;
  payload: Record<string, any>;
}

const STEP_LABELS: Record<number, string> = {
  1: "مرحله ۱: مشتری و پروژه",
  2: "مرحله ۲: مشخصات ساخت",
  3: "مرحله ۳: قیمت و ثبت سفارش",
};

const ROLE_LABELS_FA: Record<Role | string, string> = {
  ADMIN: "مدیر کل",
  MANAGER: "مدیر کارگاه",
  STAFF: "پرسنل",
  SALES: "فروش",
};

function formatDraftTime(iso?: string | null): string {
  if (!iso) return "اخیراً";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "اخیراً";
  const timePart = d.toLocaleTimeString("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${faDate(iso)} · ${timePart}`;
}

function isDraftStale(iso?: string | null): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t <= 0) return false;
  return Date.now() - t >= STALE_DRAFT_AGE_MS;
}

function countPopulatedQuickEntryRows(snapshot: unknown): number {
  if (!snapshot || typeof snapshot !== "object") return 0;
  const rows = (snapshot as { rows?: unknown }).rows;
  if (!Array.isArray(rows)) return 0;
  return rows.filter((r) => {
    if (!r || typeof r !== "object") return false;
    const row = r as Record<string, unknown>;
    return Boolean(
      (typeof row.name === "string" && row.name.trim()) ||
        (typeof row.width === "string" && row.width.trim()) ||
        (typeof row.height === "string" && row.height.trim()) ||
        (typeof row.designCode === "string" && row.designCode.trim()) ||
        (typeof row.ralCode === "string" && row.ralCode.trim()) ||
        (typeof row.notes === "string" && row.notes.trim()),
    );
  }).length;
}

export function hasMeaningfulQuickEntrySnapshot(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  const s = snapshot as Record<string, unknown>;
  if (s.unit === "cm") return true;
  return countPopulatedQuickEntryRows(snapshot) > 0;
}

export function hasMeaningfulStudioSnapshot(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  const store = (snapshot as { store?: unknown }).store;
  if (!store || typeof store !== "object") return false;
  const st = store as Record<string, unknown>;
  if (Array.isArray(st.wallUnits) && st.wallUnits.length > 0) return true;
  if (Array.isArray(st.orderList) && st.orderList.length > 0) return true;
  if (Array.isArray(st.quickEntryParts) && st.quickEntryParts.length > 0) return true;
  if (Array.isArray(st.cadEntities) && st.cadEntities.length > 0) return true;
  if (typeof st.selectedWallUnitId === "string" && st.selectedWallUnitId.trim()) return true;
  if (typeof st.activeTab === "string" && st.activeTab !== "wall_layout") return true;
  if (st.mode === "door") return true;
  if (typeof st.doorModelCode === "string" && st.doorModelCode.trim()) return true;
  if (typeof st.ralCode === "string" && st.ralCode.trim()) return true;
  if (st.cabWidth !== undefined && Number(st.cabWidth) !== 600) return true;
  if (st.cabHeight !== undefined && Number(st.cabHeight) !== 850) return true;
  if (st.cabDepth !== undefined && Number(st.cabDepth) !== 560) return true;
  if (st.width !== undefined && Number(st.width) !== 450) return true;
  if (st.height !== undefined && Number(st.height) !== 720) return true;
  if (st.thickness !== undefined && Number(st.thickness) !== 18) return true;
  if (typeof st.frontType === "string" && st.frontType !== "door_single") return true;
  if (st.drawerCount !== undefined && Number(st.drawerCount) !== 3) return true;
  if (st.shelvesCount !== undefined && Number(st.shelvesCount) !== 1) return true;
  if (st.hasPartition === true) return true;
  return false;
}

function hasMeaningfulDraftData(parsed: unknown): parsed is Record<string, any> {
  if (!parsed || typeof parsed !== "object") return false;
  const p = parsed as Record<string, any>;
  if (
    p.projectOrigin ||
    p.customerName ||
    p.customerPhone ||
    p.projectTitle ||
    p.projectAddress ||
    p.referrerName ||
    p.referrerPhone ||
    p.productType ||
    p.technicalReadinessStatus ||
    p.orderNotes ||
    p.dueDate ||
    p.bomId
  ) {
    return true;
  }
  if (
    Number(p.baseLengthM) > 0 ||
    Number(p.wallLengthM) > 0 ||
    Number(p.doorCount) > 0 ||
    Number(p.closetLengthM) > 0 ||
    Number(p.deskLengthCm) > 0
  ) {
    return true;
  }
  if (typeof p.step2Mode === "string" && p.step2Mode && p.step2Mode !== "question") return true;
  if (hasMeaningfulStudioSnapshot(p.studioSnapshot)) return true;
  if (hasMeaningfulQuickEntrySnapshot(p.quickEntryDraftState)) return true;
  if (p.step2UiState && typeof p.step2UiState === "object") {
    const ui = p.step2UiState as Record<string, any>;
    if (
      (typeof ui.collaboratorRefNote === "string" && ui.collaboratorRefNote.trim()) ||
      (ui.pendingStep2Ral && typeof ui.pendingStep2Ral.ralCode === "string" && ui.pendingStep2Ral.ralCode.trim())
    ) {
      return true;
    }
  }
  if (Array.isArray(p.customUnits) && p.customUnits.length > 0) return true;
  if (Array.isArray(p.testBlumParts) && p.testBlumParts.length > 0) return true;
  if (Array.isArray(p.serviceLines) && p.serviceLines.length > 0) return true;
  if (p.orderRates && typeof p.orderRates === "object" && Object.keys(p.orderRates).length > 0) {
    return true;
  }
  if (p.projectSite && typeof p.projectSite === "object") {
    if (Object.values(p.projectSite).some((v) => typeof v === "string" && v.trim())) {
      return true;
    }
  }
  return false;
}

export function getAutoSaveStorageKey(scopeKey: string, userId?: string | null): string {
  return `${EMERGENCY_WIZARD_AUTOSAVE_PREFIX}${userId || "anon"}:${scopeKey || "new"}`;
}

export function getLegacyDraftStorageKey(scopeKey: string): string {
  return `${LEGACY_WIZARD_DRAFT_PREFIX}${scopeKey || "new"}`;
}

export function writeLocalEmergencyDraft(
  scopeKey: string,
  payload: Record<string, any>,
  userId?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    const key = getAutoSaveStorageKey(scopeKey, userId);
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalEmergencyDraft(
  scopeKey: string,
  userId?: string | null,
): LocalEmergencyDraftEntry | null {
  if (typeof window === "undefined") return null;
  const candidates: Array<{ key: string; source: "autosave_v4" | "legacy_v3" }> = [
    { key: getAutoSaveStorageKey(scopeKey, userId), source: "autosave_v4" },
    { key: getLegacyDraftStorageKey(scopeKey), source: "legacy_v3" },
  ];

  const parsedEntries: LocalEmergencyDraftEntry[] = [];
  for (const cand of candidates) {
    try {
      const raw = window.localStorage.getItem(cand.key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!hasMeaningfulDraftData(parsed)) continue;
      const studioUnitsCount = Array.isArray(parsed.studioSnapshot?.store?.wallUnits)
        ? parsed.studioSnapshot.store.wallUnits.length
        : 0;
      const quickRowsCount = countPopulatedQuickEntryRows(parsed.quickEntryDraftState);
      const unitsCount =
        Array.isArray(parsed.customUnits) && parsed.customUnits.length > 0
          ? parsed.customUnits.length
          : Array.isArray(parsed.testBlumParts) && parsed.testBlumParts.length > 0
            ? parsed.testBlumParts.length
            : quickRowsCount > 0
              ? quickRowsCount
              : studioUnitsCount;
      parsedEntries.push({
        storageKey: cand.key,
        source: cand.source,
        scopeKey: scopeKey || "new",
        savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : null,
        currentStep: Math.min(3, Math.max(1, Number(parsed.currentStep) || 1)),
        customerName:
          typeof parsed.customerName === "string" && parsed.customerName.trim()
            ? parsed.customerName.trim()
            : null,
        customerPhone:
          typeof parsed.customerPhone === "string" && parsed.customerPhone.trim()
            ? parsed.customerPhone.trim()
            : null,
        projectTitle:
          typeof parsed.projectTitle === "string" && parsed.projectTitle.trim()
            ? parsed.projectTitle.trim()
            : null,
        productType:
          typeof parsed.productType === "string" && parsed.productType.trim()
            ? parsed.productType.trim()
            : null,
        partsCount: unitsCount,
        payload: parsed,
      });
    } catch {
      // Ignore malformed local storage entries
    }
  }

  if (parsedEntries.length === 0) return null;
  parsedEntries.sort((a, b) => {
    const ta = a.savedAt ? new Date(a.savedAt).getTime() : 0;
    const tb = b.savedAt ? new Date(b.savedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return a.source === "autosave_v4" ? -1 : 1;
  });
  return parsedEntries[0] ?? null;
}

export function clearLocalEmergencyDraft(scopeKey: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getAutoSaveStorageKey(scopeKey, userId));
  } catch {}
  try {
    window.localStorage.removeItem(getLegacyDraftStorageKey(scopeKey));
  } catch {}
}

export interface DraftUndoState {
  label: string;
  onUndo: () => Promise<void> | void;
}

export interface OrderDraftsPanelProps {
  mode: "wizard" | "page";
  drafts: WoodOrderDraftSummary[];
  localEmergencyDraft?: LocalEmergencyDraftEntry | null;
  isLoading?: boolean;
  currentUserId?: string | null;
  currentUserName?: string | null;
  activeDraftId?: string | null;
  pendingResumeId?: string | null;
  pendingDeleteId?: string | null;
  pendingDuplicateId?: string | null;
  pendingMetaId?: string | null;
  isBulkDeleting?: boolean;
  undoState?: DraftUndoState | null;
  onDismissUndo?: () => void;
  onResumeServerDraft: (draft: WoodOrderDraftSummary) => void;
  onResumeLocalDraft?: (localDraft: LocalEmergencyDraftEntry) => void;
  onDeleteServerDraft: (draft: WoodOrderDraftSummary) => void;
  onDeleteLocalDraft?: (localDraft: LocalEmergencyDraftEntry) => void;
  onUpdateDraftMeta?: (
    draft: WoodOrderDraftSummary,
    patch: { title?: string; handoverNote?: string },
  ) => Promise<void> | void;
  onDuplicateDraft?: (draft: WoodOrderDraftSummary) => Promise<void> | void;
  onBulkDeleteDrafts?: (ids: string[]) => Promise<void> | void;
  onStartFreshOrder?: () => void;
}

export function OrderDraftsPanel({
  mode,
  drafts,
  localEmergencyDraft,
  isLoading = false,
  currentUserId,
  currentUserName,
  activeDraftId,
  pendingResumeId,
  pendingDeleteId,
  pendingDuplicateId,
  pendingMetaId,
  isBulkDeleting = false,
  undoState,
  onDismissUndo,
  onResumeServerDraft,
  onResumeLocalDraft,
  onDeleteServerDraft,
  onDeleteLocalDraft,
  onUpdateDraftMeta,
  onDuplicateDraft,
  onBulkDeleteDrafts,
  onStartFreshOrder,
}: OrderDraftsPanelProps) {
  const [searchQuery, setSearchQuery] = React.useState("");
  const [ownershipFilter, setOwnershipFilter] = React.useState<"ALL" | "MINE" | "STALE">("ALL");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [editingMetaId, setEditingMetaId] = React.useState<string | null>(null);
  const [metaTitleInput, setMetaTitleInput] = React.useState("");
  const [metaNoteInput, setMetaNoteInput] = React.useState("");
  const [isUndoing, setIsUndoing] = React.useState(false);

  const serverAutoSaves = React.useMemo(
    () => drafts.filter((d) => d.isAutoSave),
    [drafts],
  );
  const manualDrafts = React.useMemo(
    () => drafts.filter((d) => !d.isAutoSave),
    [drafts],
  );

  // Prune selected IDs when drafts list changes
  React.useEffect(() => {
    const valid = new Set(manualDrafts.map((d) => d.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [manualDrafts]);

  const effectiveServerAutoSave = serverAutoSaves[0] ?? null;
  const showLocalFallback = React.useMemo(() => {
    if (!localEmergencyDraft) return false;
    if (!effectiveServerAutoSave) return true;
    const localTime = localEmergencyDraft.savedAt
      ? new Date(localEmergencyDraft.savedAt).getTime()
      : 0;
    const serverTime = new Date(effectiveServerAutoSave.updatedAt).getTime();
    return localTime > serverTime + 2000;
  }, [localEmergencyDraft, effectiveServerAutoSave]);

  const filteredManualDrafts = React.useMemo(() => {
    return manualDrafts.filter((draft) => {
      if (ownershipFilter === "MINE" && currentUserId && draft.createdById !== currentUserId) {
        return false;
      }
      if (ownershipFilter === "STALE" && !isDraftStale(draft.updatedAt)) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        draft.title.toLowerCase().includes(q) ||
        (draft.customerName || "").toLowerCase().includes(q) ||
        (draft.customerPhone || "").toLowerCase().includes(q) ||
        (draft.projectTitle || "").toLowerCase().includes(q) ||
        (draft.handoverNote || "").toLowerCase().includes(q) ||
        (draft.createdBy?.fullName || "").toLowerCase().includes(q) ||
        (draft.updatedBy?.fullName || "").toLowerCase().includes(q)
      );
    });
  }, [manualDrafts, ownershipFilter, currentUserId, searchQuery]);

  const mineCount = React.useMemo(
    () =>
      currentUserId
        ? manualDrafts.filter((d) => d.createdById === currentUserId).length
        : manualDrafts.length,
    [manualDrafts, currentUserId],
  );
  const staleCount = React.useMemo(
    () => manualDrafts.filter((d) => isDraftStale(d.updatedAt)).length,
    [manualDrafts],
  );

  const hasEmergency = Boolean(effectiveServerAutoSave || showLocalFallback);
  const resumeLabel = mode === "wizard" ? "بازیابی پیش‌نویس" : "ادامه و تکمیل سفارش";

  const filteredIds = React.useMemo(
    () => filteredManualDrafts.map((d) => d.id),
    [filteredManualDrafts],
  );
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const startInlineEdit = (draft: WoodOrderDraftSummary) => {
    setEditingMetaId(draft.id);
    setMetaTitleInput(draft.title);
    setMetaNoteInput(draft.handoverNote || "");
  };

  const handleSaveInlineMeta = async (draft: WoodOrderDraftSummary) => {
    if (!onUpdateDraftMeta) {
      setEditingMetaId(null);
      return;
    }
    await onUpdateDraftMeta(draft, {
      title: metaTitleInput.trim() || draft.title,
      handoverNote: metaNoteInput.trim(),
    });
    setEditingMetaId(null);
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* نوار بازگردانی فوری پس از حذف (Undo) */}
      {undoState && (
        <div
          data-testid="drafts-undo-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
        >
          <span className="font-semibold">{undoState.label}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isUndoing}
              onClick={async () => {
                setIsUndoing(true);
                try {
                  await undoState.onUndo();
                } finally {
                  setIsUndoing(false);
                }
              }}
              className="h-7.5 gap-1.5 rounded-[9px] bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {isUndoing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RotateCcw className="size-3.5" />
              )}
              <span>بازگردانی (Undo)</span>
            </Button>
            {onDismissUndo && (
              <button
                type="button"
                aria-label="بستن اعلان بازگردانی"
                onClick={onDismissUndo}
                className="rounded-md p-1 text-emerald-800/70 hover:bg-emerald-500/15 dark:text-emerald-200"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* نوار جستجو و فیلتر کاربر / پیگیری */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-1 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
          <button
            type="button"
            onClick={() => setOwnershipFilter("ALL")}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold transition-colors",
              ownershipFilter === "ALL"
                ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
            )}
          >
            <span>همه پیش‌نویس‌ها</span>
            <span className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/[0.1]">
              {toFa(manualDrafts.length)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOwnershipFilter("MINE")}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold transition-colors",
              ownershipFilter === "MINE"
                ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
            )}
          >
            <span>پیش‌نویس‌های من</span>
            <span className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/[0.1]">
              {toFa(mineCount)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOwnershipFilter("STALE")}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold transition-colors",
              ownershipFilter === "STALE"
                ? "bg-white text-[#b25000] shadow-xs dark:bg-[#1c1c1e] dark:text-[#ffb340]"
                : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
            )}
          >
            <span>نیاز به پیگیری (+۷ روز)</span>
            <span className="rounded-md bg-[#b25000]/10 px-1.5 py-0.5 font-mono text-[11px] text-[#9c4500] dark:text-[#ffb340]">
              {toFa(staleCount)}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی پیش‌نویس، مشتری، یادداشت یا کاربر..."
              aria-label="جستجوی پیش‌نویس‌ها"
              className="h-9 rounded-[10px] border-black/[0.1] pe-9 text-[12px] dark:border-white/[0.14]"
            />
          </div>

          {onStartFreshOrder && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onStartFreshOrder}
              className="h-9 shrink-0 gap-1.5 rounded-[10px] text-[12px] font-semibold"
            >
              <Plus className="size-3.5" />
              <span>فرم خام جدید</span>
            </Button>
          )}
        </div>
      </div>

      {/* نوار انتخاب و حذف گروهی */}
      {onBulkDeleteDrafts && filteredManualDrafts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-black/[0.06] bg-[#f5f5f7]/70 px-3 py-2 text-[12px] dark:border-white/[0.08] dark:bg-[#2c2c2e]/60">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#1d1d1f] dark:text-white select-none">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAllFiltered}
              aria-label="انتخاب همه پیش‌نویس‌ها"
              className="size-4 rounded border-black/20 accent-[#007aff]"
            />
            <span>
              {selectedIds.length > 0
                ? `${toFa(selectedIds.length)} پیش‌نویس انتخاب‌شده`
                : "انتخاب چندتایی برای حذف گروهی"}
            </span>
          </label>

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="drafts-bulk-delete-btn"
                disabled={isBulkDeleting}
                onClick={() => void onBulkDeleteDrafts(selectedIds)}
                className="h-8 gap-1.5 rounded-[9px] border-rose-500/35 bg-rose-500/10 px-3 text-xs font-bold text-[#d70015] hover:bg-rose-500/15"
              >
                {isBulkDeleting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                <span>حذف گروهی ({toFa(selectedIds.length)})</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds([])}
                className="h-8 px-2 text-xs text-muted-foreground"
              >
                لغو انتخاب
              </Button>
            </div>
          )}
        </div>
      )}

      {/* بخش ذخیره خودکار اضطراری */}
      {hasEmergency && (
        <div className="rounded-[14px] border border-[#007aff]/25 bg-[#007aff]/[0.05] p-3.5 dark:border-[#0a84ff]/30 dark:bg-[#0a84ff]/[0.08]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="gap-1 rounded-[8px] border border-[#007aff]/30 bg-[#007aff]/15 text-[11px] font-bold text-[#005ecb] hover:bg-[#007aff]/15 dark:text-[#64b5ff]">
                  <Sparkles className="size-3" />
                  ذخیره خودکار اضطراری
                </Badge>
                <span className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                  {showLocalFallback && localEmergencyDraft
                    ? localEmergencyDraft.projectTitle ||
                      localEmergencyDraft.customerName ||
                      "آخرین فرم ناتمام مرورگر"
                    : effectiveServerAutoSave?.projectTitle ||
                      effectiveServerAutoSave?.customerName ||
                      effectiveServerAutoSave?.title}
                </span>
                <span className="rounded-[8px] bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#1d1d1f] dark:bg-black/30 dark:text-white">
                  {STEP_LABELS[
                    showLocalFallback && localEmergencyDraft
                      ? localEmergencyDraft.currentStep
                      : effectiveServerAutoSave?.currentStep ?? 1
                  ] || "مرحله ۱"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {(showLocalFallback
                  ? localEmergencyDraft?.customerName
                  : effectiveServerAutoSave?.customerName) && (
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3" />
                    مشتری:{" "}
                    <strong className="text-[#1d1d1f] dark:text-white">
                      {showLocalFallback
                        ? localEmergencyDraft?.customerName
                        : effectiveServerAutoSave?.customerName}
                    </strong>
                  </span>
                )}
                {(showLocalFallback
                  ? localEmergencyDraft?.partsCount ?? 0
                  : effectiveServerAutoSave?.partsCount ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Layers className="size-3" />
                    {toFa(
                      showLocalFallback
                        ? localEmergencyDraft?.partsCount ?? 0
                        : effectiveServerAutoSave?.partsCount ?? 0,
                    )}{" "}
                    قطعه
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {formatDraftTime(
                    showLocalFallback
                      ? localEmergencyDraft?.savedAt
                      : effectiveServerAutoSave?.updatedAt,
                  )}
                </span>
                <span>
                  کاربر:{" "}
                  <strong className="text-[#1d1d1f] dark:text-white">
                    {showLocalFallback
                      ? currentUserName || "شما (حافظه محلی)"
                      : effectiveServerAutoSave?.createdBy?.fullName || currentUserName || "شما"}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  Boolean(effectiveServerAutoSave && pendingResumeId === effectiveServerAutoSave.id)
                }
                onClick={() => {
                  if (showLocalFallback && localEmergencyDraft && onResumeLocalDraft) {
                    onResumeLocalDraft(localEmergencyDraft);
                  } else if (effectiveServerAutoSave) {
                    onResumeServerDraft(effectiveServerAutoSave);
                  } else if (localEmergencyDraft && onResumeLocalDraft) {
                    onResumeLocalDraft(localEmergencyDraft);
                  }
                }}
                className="h-8.5 gap-1.5 rounded-[10px] bg-[#007aff] px-3.5 text-[12px] font-bold text-white hover:bg-[#0066d6]"
              >
                {effectiveServerAutoSave && pendingResumeId === effectiveServerAutoSave.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <FolderOpen className="size-3.5" />
                )}
                <span>{resumeLabel}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="حذف ذخیره خودکار اضطراری"
                disabled={
                  Boolean(effectiveServerAutoSave && pendingDeleteId === effectiveServerAutoSave.id)
                }
                onClick={() => {
                  if (localEmergencyDraft && onDeleteLocalDraft) {
                    onDeleteLocalDraft(localEmergencyDraft);
                  }
                  if (effectiveServerAutoSave) {
                    onDeleteServerDraft(effectiveServerAutoSave);
                  }
                }}
                className="h-8.5 gap-1 rounded-[10px] border-rose-500/30 px-2.5 text-[12px] font-semibold text-[#d70015] hover:bg-rose-500/10"
              >
                <Trash2 className="size-3.5" />
                <span>حذف</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* لیست پیش‌نویس‌های ثبت‌شده */}
      {isLoading && manualDrafts.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-[14px] border border-dashed py-10 text-[13px] text-[#6e6e73]">
          <Loader2 className="size-4 animate-spin" />
          <span>در حال بارگذاری پیش‌نویس‌ها...</span>
        </div>
      ) : filteredManualDrafts.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-black/[0.1] bg-[#f5f5f7]/60 px-4 py-8 text-center dark:border-white/[0.12] dark:bg-[#1c1c1e]/60">
          <FileEdit className="mx-auto mb-2 size-7 text-[#86868b]" />
          <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
            {manualDrafts.length === 0
              ? "هنوز پیش‌نویس دستی ثبت نشده است"
              : "پیش‌نویسی با این مشخصات پیدا نشد"}
          </div>
          <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {manualDrafts.length === 0
              ? "در هر مرحله از ویزارد ثبت سفارش می‌توانید با زدن دکمه «ذخیره پیش‌نویس» یا Ctrl+S، اطلاعات را ذخیره کنید."
              : "عبارت جستجو یا فیلتر را تغییر دهید."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredManualDrafts.map((draft) => {
            const isActive = activeDraftId === draft.id;
            const isResuming = pendingResumeId === draft.id;
            const isDeleting = pendingDeleteId === draft.id;
            const isDuplicating = pendingDuplicateId === draft.id;
            const isSavingMeta = pendingMetaId === draft.id;
            const isEditingMeta = editingMetaId === draft.id;
            const isSelected = selectedIds.includes(draft.id);
            const creatorRole = ROLE_LABELS_FA[draft.createdBy?.role] || draft.createdBy?.role;
            const editorChanged =
              Boolean(draft.updatedBy?.id) &&
              draft.updatedBy?.id !== draft.createdBy?.id;
            const concurrentEditor =
              draft.activeEditor && draft.activeEditor.id !== currentUserId
                ? draft.activeEditor
                : null;
            const stale = isDraftStale(draft.updatedAt);

            const hasCustomerReady = Boolean(
              draft.hasCustomerInfo ?? (draft.customerName && draft.customerPhone),
            );
            const hasSpecsReady = Boolean(draft.hasSpecsInfo ?? draft.partsCount > 0);
            const hasPricingReady = Boolean(
              draft.hasPricingInfo ?? ((draft.estimatedTotal ?? 0) > 0),
            );

            return (
              <div
                key={draft.id}
                className={cn(
                  "rounded-[14px] border bg-white p-3.5 transition-colors dark:bg-[#1c1c1e]",
                  isActive
                    ? "border-[#007aff] ring-1 ring-[#007aff]/25"
                    : isSelected
                      ? "border-[#007aff]/60 bg-[#007aff]/[0.02]"
                      : "border-black/[0.08] hover:border-black/[0.16] dark:border-white/[0.12] dark:hover:border-white/[0.22]",
                )}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {onBulkDeleteDrafts && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(draft.id)}
                        aria-label={`انتخاب پیش‌نویس ${draft.title}`}
                        className="mt-1 size-4 shrink-0 rounded border-black/20 accent-[#007aff]"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      {isEditingMeta ? (
                        <div className="space-y-2 rounded-[10px] border border-[#007aff]/25 bg-[#007aff]/[0.03] p-2.5">
                          <Input
                            value={metaTitleInput}
                            onChange={(e) => setMetaTitleInput(e.target.value)}
                            aria-label="ویرایش عنوان پیش‌نویس"
                            placeholder="عنوان پیش‌نویس"
                            className="h-8.5 rounded-[8px] text-[13px] font-semibold"
                          />
                          <Input
                            value={metaNoteInput}
                            onChange={(e) => setMetaNoteInput(e.target.value)}
                            aria-label="ویرایش یادداشت پیگیری"
                            placeholder="یادداشت پیگیری برای همکار (مثلاً: منتظر تایید رنگ روکش)..."
                            className="h-8.5 rounded-[8px] text-[12px]"
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isSavingMeta}
                              onClick={() => void handleSaveInlineMeta(draft)}
                              className="h-7.5 gap-1 rounded-[8px] bg-[#007aff] px-3 text-[11px] font-bold text-white"
                            >
                              {isSavingMeta ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Check className="size-3" />
                              )}
                              <span>ذخیره تغییرات</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingMetaId(null)}
                              className="h-7.5 rounded-[8px] px-2.5 text-[11px]"
                            >
                              انصراف
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                              {draft.title}
                            </span>
                            <span className="rounded-[8px] border border-black/[0.08] bg-[#f5f5f7] px-2 py-0.5 text-[11px] font-semibold text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white">
                              {STEP_LABELS[draft.currentStep] || `مرحله ${toFa(draft.currentStep)}`}
                            </span>
                            {isActive && (
                              <Badge className="rounded-[8px] bg-emerald-500/15 text-[11px] font-bold text-[#1d7232] hover:bg-emerald-500/15 dark:text-[#4cd964]">
                                در حال ویرایش
                              </Badge>
                            )}
                            {concurrentEditor && (
                              <Badge className="gap-1 rounded-[8px] border border-amber-500/35 bg-amber-500/15 text-[11px] font-bold text-amber-800 hover:bg-amber-500/15 dark:text-amber-300">
                                <AlertTriangle className="size-3" />
                                در حال ویرایش توسط {concurrentEditor.fullName}
                              </Badge>
                            )}
                            {stale && (
                              <Badge className="rounded-[8px] border border-[#b25000]/30 bg-[#b25000]/10 text-[11px] font-semibold text-[#9c4500] hover:bg-[#b25000]/10 dark:text-[#ffb340]">
                                نیاز به پیگیری
                              </Badge>
                            )}
                            {(draft.estimatedTotal ?? 0) > 0 && (
                              <span className="rounded-[8px] border border-[#248a3d]/25 bg-[#248a3d]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                                برآورد: {money(draft.estimatedTotal!)} {unitLabel()}
                              </span>
                            )}
                          </div>

                          {/* چک‌لیست وضعیت تکمیل پیش‌نویس */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 font-medium",
                                hasCustomerReady
                                  ? "bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                                  : "bg-black/[0.04] text-[#6e6e73] dark:bg-white/[0.06] dark:text-[#a1a1a6]",
                              )}
                            >
                              {hasCustomerReady ? "✓" : "○"} مشخصات مشتری
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 font-medium",
                                hasSpecsReady
                                  ? "bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                                  : "bg-black/[0.04] text-[#6e6e73] dark:bg-white/[0.06] dark:text-[#a1a1a6]",
                              )}
                            >
                              {hasSpecsReady ? "✓" : "○"}{" "}
                              {draft.partsCount > 0 ? `${toFa(draft.partsCount)} قطعه` : "مشخصات ساخت"}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 font-medium",
                                hasPricingReady
                                  ? "bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                                  : "bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]",
                              )}
                            >
                              {hasPricingReady ? "✓ قیمت‌گذاری‌شده" : "⏳ منتظر نرخ‌گذاری"}
                            </span>
                          </div>

                          {/* یادداشت پیگیری / پیام برای همکار */}
                          {draft.handoverNote && (
                            <div className="flex items-start gap-1.5 rounded-[9px] border border-[#007aff]/20 bg-[#007aff]/[0.04] px-2.5 py-1.5 text-[11px] text-[#1d1d1f] dark:border-[#0a84ff]/25 dark:bg-[#0a84ff]/[0.08] dark:text-white">
                              <MessageSquare className="mt-0.5 size-3.5 shrink-0 text-[#007aff]" />
                              <span>
                                <strong className="font-semibold">یادداشت پیگیری:</strong>{" "}
                                {draft.handoverNote}
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {draft.customerName && (
                          <span className="inline-flex items-center gap-1">
                            <User className="size-3.5" />
                            مشتری:{" "}
                            <strong className="font-semibold text-[#1d1d1f] dark:text-white">
                              {draft.customerName}
                            </strong>
                          </span>
                        )}
                        {draft.customerPhone && (
                          <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                            <Phone className="size-3" />
                            {draft.customerPhone}
                          </span>
                        )}
                        {draft.projectTitle && draft.projectTitle !== draft.title && (
                          <span>
                            پروژه:{" "}
                            <strong className="font-medium text-[#1d1d1f] dark:text-white">
                              {draft.projectTitle}
                            </strong>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        <span>
                          ثبت‌کننده:{" "}
                          <strong className="font-semibold text-[#1d1d1f] dark:text-white">
                            {draft.createdBy?.fullName || draft.createdBy?.username || "کاربر سیستم"}
                          </strong>
                          {creatorRole ? ` (${creatorRole})` : ""}
                        </span>
                        {editorChanged && draft.updatedBy && (
                          <span>
                            آخرین ویرایش:{" "}
                            <strong className="font-semibold text-[#1d1d1f] dark:text-white">
                              {draft.updatedBy.fullName}
                            </strong>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" />
                          {formatDraftTime(draft.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isResuming || isDeleting}
                      onClick={() => onResumeServerDraft(draft)}
                      className="h-9 gap-1.5 rounded-[10px] bg-[#007aff] px-3.5 text-[12px] font-bold text-white hover:bg-[#0066d6]"
                    >
                      {isResuming ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <FolderOpen className="size-3.5" />
                      )}
                      <span>{resumeLabel}</span>
                    </Button>

                    {onUpdateDraftMeta && !isEditingMeta && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`ویرایش عنوان و یادداشت ${draft.title}`}
                        disabled={isResuming || isDeleting}
                        onClick={() => startInlineEdit(draft)}
                        className="h-9 gap-1 rounded-[10px] px-2.5 text-[12px] font-medium"
                      >
                        <Pencil className="size-3.5" />
                        <span>ویرایش</span>
                      </Button>
                    )}

                    {onDuplicateDraft && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`کپی از پیش‌نویس ${draft.title}`}
                        disabled={isResuming || isDeleting || isDuplicating}
                        onClick={() => void onDuplicateDraft(draft)}
                        className="h-9 gap-1 rounded-[10px] px-2.5 text-[12px] font-medium"
                      >
                        {isDuplicating ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                        <span>کپی</span>
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`حذف پیش‌نویس ${draft.title}`}
                      disabled={isResuming || isDeleting}
                      onClick={() => onDeleteServerDraft(draft)}
                      className="h-9 gap-1 rounded-[10px] border-rose-500/30 px-2.5 text-[12px] font-semibold text-[#d70015] hover:bg-rose-500/10"
                    >
                      {isDeleting ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="size-3.5" />
                      )}
                      <span>حذف</span>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface OrderDraftsDialogProps extends Omit<OrderDraftsPanelProps, "mode"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "wizard" | "page";
}

export function OrderDraftsDialog({
  open,
  onOpenChange,
  mode = "wizard",
  ...panelProps
}: OrderDraftsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[95vw] max-w-3xl max-h-[85vh] flex flex-col rounded-[18px] p-0 overflow-hidden"
        dir="rtl"
      >
        <DialogHeader className="shrink-0 border-b border-black/[0.08] bg-[#f5f5f7]/70 px-5 py-4 text-right dark:border-white/[0.1] dark:bg-[#1c1c1e]">
          <DialogTitle className="flex items-center gap-2 text-[16px] font-bold">
            <FileEdit className="size-5 text-[#007aff]" />
            <span>مدیریت پیش‌نویس‌های سفارش</span>
          </DialogTitle>
          <DialogDescription className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            پیش‌نویس‌های ثبت‌شده توسط شما و همکاران به همراه ذخیره خودکار اضطراری؛ در هر زمان ویرایش، کپی، بازیابی یا حذف کنید.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5">
          <OrderDraftsPanel mode={mode} {...panelProps} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
