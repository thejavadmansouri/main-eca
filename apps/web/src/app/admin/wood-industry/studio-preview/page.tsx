"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  KARDO_BUILT_IN_SAMPLES,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import {
  ArrowRight,
  Eraser,
  FolderOpen,
  Layers,
  LayoutTemplate,
  PencilRuler,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { DoorFacadeStudio } from "@/components/wood/door-facade-studio/DoorFacadeStudio";
import { StudioErrorBoundary } from "@/components/wood/door-facade-studio/StudioErrorBoundary";
import { StudioInspector } from "@/components/wood/door-facade-studio/StudioInspector";
import { StudioStage2D } from "@/components/wood/door-facade-studio/StudioStage2D";
import { StudioOrderSummaryTable } from "@/components/wood/door-facade-studio/StudioOrderSummaryTable";
import { StudioTemplatePickerDialog } from "@/components/wood/door-facade-studio/StudioTemplatePickerDialog";
import { StudioViewer3DLazy } from "@/components/wood/door-facade-studio/StudioViewer3DLazy";
import { studioPlanToWizardNestingParts } from "@/components/wood/door-facade-studio/studio-wizard-adapter";
import {
  createKardoWorkshopStandards,
  createPresetRow,
} from "@/components/wood/door-facade-studio/studio-presets";
import { CAD_THEME } from "@/components/wood/door-facade-studio/cad-theme";
import type { AutosaveStatus } from "@/components/wood/door-facade-studio/ProjectDefaultsBar";
import { useStudioStore } from "@/components/wood/door-facade-studio/studio-store";
import { NestingPanel } from "@/components/wood/test-blum/NestingPanel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { searchCustomers } from "@/lib/api";
import {
  assignCustomerToFreeDraft,
  buildConvertedOrderHref,
  convertFreeDraftToOrder,
  createNewFreeEntryProjectId,
  isRevisionConflictError,
  listLocalFreeEntryProjects,
  listRemoteFreeEntryDrafts,
  loadLocalFreeEntryProject,
  loadRemoteFreeEntryDraft,
  saveFreeEntryDraftRemote,
  saveLocalFreeEntryProject,
  type FreeEntryCustomerSummary,
  type FreeEntryDraftRecord,
} from "@/lib/studio-free-entry-api";
import { toast } from "sonner";
import {
  STUDIO_AGENT_DRAFT_CHANGED_EVENT,
  type StudioAgentDraftChangedDetail,
  useAgentContextStore,
} from "@/components/studio-agent/agent-context-store";
import { StudioApprovalBar } from "@/components/studio-agent/StudioApprovalBar";
import { cn } from "@/lib/utils";

export function createPreviewSampleDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "STUDIO-PREVIEW-1",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "mdf_raw_18",
      materialType: "ام‌دی‌اف خام ۱۸ میل",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "VALUE", value: 0 },
      edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
      options: {
        "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
        "allowance.pressOversizePerSideMm": { state: "VALUE", value: 10 },
      },
    },
    rows: [
      createPresetRow("col_customer_6stave", {
        rowId: "preview-col-6stave",
        rowOrder: 0,
        thicknessMm: 16,
      }),
      createPresetRow("col_rect_filleted_r100", {
        rowId: "preview-col-fillet",
        rowOrder: 1,
        thicknessMm: 18,
      }),
      createPresetRow("door_shaker", {
        rowId: "preview-door-1",
        rowOrder: 2,
        thicknessMm: 18,
      }),
      createPresetRow("hood_canopy_convex", {
        rowId: "preview-curve-1",
        rowOrder: 3,
        thicknessMm: 18,
      }),
    ],
  };
}

export function createEmptyFreeEntryDraft(
  projectId = createNewFreeEntryProjectId(),
  projectTitle = "پروژه جدید",
): StudioDraft {
  return {
    draftVersion: 2,
    orderId: projectId,
    projectTitle,
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "raw_mdf_16",
      materialType: "ام‌دی‌اف خام ۱۶ میل",
      thicknessMm: 16,
      pressOversizePerSideMm: { state: "INHERITED" },
      cncTrimOversizePerSideMm: { state: "INHERITED" },
      edgeBandsMm: { state: "INHERITED" },
    },
    rows: [],
  };
}

function StudioPreviewPageContent() {
  const searchParams = useSearchParams();
  const urlDraftId = searchParams?.get("draftId")?.trim() || null;
  const urlOrderId = searchParams?.get("orderId")?.trim() || null;
  const urlOpenDfm = searchParams?.get("openDfm") === "1";
  const draft = useStudioStore((s) => s.draft);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const selectedRowIds = useStudioStore((s) => s.selectedRowIds);
  const rowsCount = draft.rows.length;
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const loadDraft = useStudioStore((s) => s.loadDraft);
  const addRow = useStudioStore((s) => s.addRow);
  const setProjectTitle = useStudioStore((s) => s.setProjectTitle);

  const initialPreloadedRef = React.useRef<boolean>(
    useStudioStore.getState().draft.rows.length > 0 ||
      useStudioStore.getState().draft.orderId === "EMPTY",
  );

  const [activeView, setActiveView] = React.useState<"studio" | "nesting">("studio");
  const [showStartScreen, setShowStartScreen] = React.useState<boolean>(
    !initialPreloadedRef.current && !urlDraftId && !urlOrderId,
  );
  const [startTab, setStartTab] = React.useState<"home" | "resume" | "samples">("home");
  const [templateDialogOpen, setTemplateDialogOpen] = React.useState(false);

  const [projectId, setProjectId] = React.useState<string>(() => {
    const cur = useStudioStore.getState().draft.orderId;
    if (initialPreloadedRef.current && cur) return cur;
    return createNewFreeEntryProjectId();
  });
  const [remoteDraftId, setRemoteDraftId] = React.useState<string | null>(null);
  const [revision, setRevision] = React.useState<number>(1);
  const [approvalState, setApprovalState] = React.useState<{
    approvalStatus: string;
    clientApprovedName?: string | null;
    clientApprovedAt?: string | null;
    clientNote?: string | null;
    managerApprovedAt?: string | null;
  }>({ approvalStatus: "DRAFT" });
  const [assignedCustomer, setAssignedCustomer] =
    React.useState<FreeEntryCustomerSummary | null>(null);
  const [convertedOrderInfo, setConvertedOrderInfo] = React.useState<{
    orderId: string;
    orderCode?: string;
  } | null>(null);

  const [autosaveStatus, setAutosaveStatus] = React.useState<AutosaveStatus>("idle");
  const [lastSavedAtIso, setLastSavedAtIso] = React.useState<string | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = React.useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = React.useState<string | null>(null);

  const [savedProjects, setSavedProjects] = React.useState<FreeEntryDraftRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = React.useState(false);

  // Customer Assign Dialog
  const [assignDialogOpen, setAssignDialogOpen] = React.useState(false);
  const [customerSearchQ, setCustomerSearchQ] = React.useState("");
  const [customerResults, setCustomerResults] = React.useState<
    Array<{ id: string; fullName: string; phone: string }>
  >([]);
  const [newCustName, setNewCustName] = React.useState("");
  const [newCustPhone, setNewCustPhone] = React.useState("");
  const [assignError, setAssignError] = React.useState<string | null>(null);
  const [assignBusy, setAssignBusy] = React.useState(false);

  // Convert to Order Dialog
  const [convertDialogOpen, setConvertDialogOpen] = React.useState(false);
  const [convertIdemKey, setConvertIdemKey] = React.useState<string>(() =>
    createNewFreeEntryProjectId(),
  );
  const [convertBusy, setConvertBusy] = React.useState(false);
  const [convertError, setConvertError] = React.useState<string | null>(null);
  const [allowExperimentalConvert, setAllowExperimentalConvert] = React.useState(false);
  const conflictServerRevisionRef = React.useRef<number | null>(null);

  const saveSeqRef = React.useRef(0);
  const skipNextAutosaveRef = React.useRef(true);
  const tabIdRef = React.useRef<string>(
    `tab-${Math.random().toString(36).slice(2, 10)}`,
  );
  const projectIdRef = React.useRef(projectId);
  projectIdRef.current = projectId;
  const remoteDraftIdRef = React.useRef(remoteDraftId);
  remoteDraftIdRef.current = remoteDraftId;
  const revisionRef = React.useRef(revision);
  revisionRef.current = revision;
  const assignedCustomerRef = React.useRef(assignedCustomer);
  assignedCustomerRef.current = assignedCustomer;
  const convertedOrderInfoRef = React.useRef(convertedOrderInfo);
  convertedOrderInfoRef.current = convertedOrderInfo;
  const lastAutosavedDraftRef = React.useRef<StudioDraft | null>(null);

  const nestingResult = React.useMemo(
    () => studioPlanToWizardNestingParts(compiledPlan),
    [compiledPlan],
  );

  // Initialize free-entry project ID on mount ONLY when empty / default
  React.useEffect(() => {
    const cur = useStudioStore.getState().draft;
    if (cur.rows.length === 0) {
      const nextId =
        cur.orderId && cur.orderId !== "draft-order" && cur.orderId !== "STUDIO-PREVIEW-1"
          ? cur.orderId
          : projectId;
      if (cur.orderId !== nextId) {
        skipNextAutosaveRef.current = true;
        loadDraft(createEmptyFreeEntryDraft(nextId, cur.projectTitle ?? "پروژه جدید"));
      }
      setProjectId(nextId);
    }
  }, [loadDraft, projectId]);

  const refreshSavedProjectsList = React.useCallback(async () => {
    setLoadingProjects(true);
    const localList = listLocalFreeEntryProjects();
    setSavedProjects(localList);
    try {
      const remoteList = await listRemoteFreeEntryDrafts();
      if (remoteList.length > 0) {
        const merged = new Map<string, FreeEntryDraftRecord>();
        for (const item of localList) merged.set(item.id, item);
        for (const item of remoteList) merged.set(item.id, item);
        setSavedProjects(
          Array.from(merged.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt),
          ),
        );
      }
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  const broadcastChannelSave = React.useCallback(
    (savedId: string, nextRevision: number) => {
      if (typeof BroadcastChannel === "undefined") return;
      try {
        const bc = new BroadcastChannel("kardo-free-project-sync");
        bc.postMessage({
          type: "PROJECT_SAVED",
          projectId: savedId,
          revision: nextRevision,
          senderTabId: tabIdRef.current,
        });
        bc.close();
      } catch {
        // Ignore BroadcastChannel unavailability
      }
    },
    [],
  );

  React.useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("kardo-free-project-sync");
      bc.onmessage = (ev) => {
        const msg = ev.data as {
          type?: string;
          projectId?: string;
          revision?: number;
          senderTabId?: string;
        };
        if (
          msg?.type === "PROJECT_SAVED" &&
          msg.projectId === projectId &&
          msg.senderTabId !== tabIdRef.current &&
          typeof msg.revision === "number" &&
          msg.revision > revision
        ) {
          setConflictMessage(
            "این پروژه در تب دیگری ذخیره شده است. برای جلوگیری از تداخل نسخه جدید را بارگذاری یا جایگزین کنید.",
          );
        }
      };
    } catch {
      // Ignore BroadcastChannel errors
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // Ignore
      }
    };
  }, [projectId, revision]);

  const persistCurrentProject = React.useCallback(
    async (opts?: { forceOverwrite?: boolean; syncRemote?: boolean }) => {
      const latestDraft = useStudioStore.getState().draft;
      const title = (latestDraft.projectTitle ?? "پروژه جدید").trim() || "پروژه جدید";
      const curProjectId = projectIdRef.current;
      const curRemoteDraftId = remoteDraftIdRef.current;
      const curRevision = revisionRef.current;
      const curCustomer = assignedCustomerRef.current;
      const curConverted = convertedOrderInfoRef.current;
      const seq = ++saveSeqRef.current;
      const nowIso = new Date().toISOString();

      saveLocalFreeEntryProject({
        id: curProjectId,
        title,
        projectTitle: title,
        isFreeEntry: true,
        revision: curRevision,
        updatedAt: nowIso,
        customerId: curCustomer?.id ?? null,
        customer: curCustomer,
        convertedOrderId: curConverted?.orderId ?? null,
        convertedOrderCode: curConverted?.orderCode ?? null,
        draft: latestDraft,
      });

      if (!opts?.syncRemote || curConverted) {
        lastAutosavedDraftRef.current = latestDraft;
        setLastSavedAtIso(nowIso);
        setAutosaveStatus("saved");
        setSaveErrorMessage(null);
        return;
      }

      setAutosaveStatus("saving");
      setSaveErrorMessage(null);
      try {
        const effectiveExpectedRevision =
          opts.forceOverwrite && conflictServerRevisionRef.current !== null
            ? conflictServerRevisionRef.current
            : curRevision;
        const saved = await saveFreeEntryDraftRemote({
          draftId: curRemoteDraftId,
          projectId: curProjectId,
          title,
          draft: latestDraft,
          expectedRevision: effectiveExpectedRevision,
          customerId: curCustomer?.id ?? null,
        });
        if (seq !== saveSeqRef.current) return; // Late response guard
        conflictServerRevisionRef.current = null;
        remoteDraftIdRef.current = saved.id;
        revisionRef.current = saved.revision;
        lastAutosavedDraftRef.current = latestDraft;
        setRemoteDraftId(saved.id);
        setRevision(saved.revision);
        setApprovalState({ approvalStatus: "DRAFT" });
        setLastSavedAtIso(saved.updatedAt);
        setAutosaveStatus("saved");
        setConflictMessage(null);
        saveLocalFreeEntryProject({
          id: curProjectId,
          title,
          projectTitle: title,
          isFreeEntry: true,
          revision: saved.revision,
          updatedAt: saved.updatedAt,
          customerId: curCustomer?.id ?? null,
          customer: curCustomer,
          convertedOrderId: null,
          convertedOrderCode: null,
          draft: latestDraft,
        });
        broadcastChannelSave(curProjectId, saved.revision);
      } catch (err) {
        if (seq !== saveSeqRef.current) return;
        // A local recovery copy does not establish a new server revision.
        if (isRevisionConflictError(err)) {
          const errPayload =
            typeof err === "object" && err !== null && "payload" in err
              ? (err as { payload?: { serverRevision?: unknown } }).payload
              : undefined;
          if (typeof errPayload?.serverRevision === "number" && errPayload.serverRevision >= 1) {
            conflictServerRevisionRef.current = errPayload.serverRevision;
          }
          setAutosaveStatus("error");
          setConflictMessage(
            "تضاد نسخه (409): نسخه سرور تغییر کرده است. نسخه جدید را بارگذاری یا نسخه فعلی را جایگزین کنید.",
          );
          return;
        }
        setAutosaveStatus("error");
        setSaveErrorMessage(
          "خطا در ذخیره خودکار پروژه روی سرور (تغییرات شما در حافظه محلی محفوظ است).",
        );
      }
    },
    [broadcastChannelSave],
  );

  // Debounced autosave (~1200ms) only after real user edits (never on initial empty mount or after revision/convert updates)
  const isApprovalLocked =
    approvalState.approvalStatus === "CLIENT_APPROVED" ||
    approvalState.approvalStatus === "MANAGER_APPROVED";

  React.useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      lastAutosavedDraftRef.current = draft;
      return;
    }
    if (
      showStartScreen ||
      isApprovalLocked ||
      (initialPreloadedRef.current && draft.orderId === "STUDIO-PREVIEW-1") ||
      convertedOrderInfoRef.current ||
      draft === lastAutosavedDraftRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (convertedOrderInfoRef.current || isApprovalLocked) return;
      void persistCurrentProject({ syncRemote: Boolean(remoteDraftIdRef.current) });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [draft, persistCurrentProject, showStartScreen, isApprovalLocked]);

  const startNewEmptyProject = React.useCallback(
    (title = "پروژه جدید") => {
      const nextId = createNewFreeEntryProjectId();
      const emptyDraft = createEmptyFreeEntryDraft(nextId, title);
      saveSeqRef.current += 1;
      skipNextAutosaveRef.current = true;
      initialPreloadedRef.current = false;
      lastAutosavedDraftRef.current = emptyDraft;
      projectIdRef.current = nextId;
      remoteDraftIdRef.current = null;
      revisionRef.current = 1;
      assignedCustomerRef.current = null;
      convertedOrderInfoRef.current = null;
      setProjectId(nextId);
      setRemoteDraftId(null);
      setRevision(1);
      setAssignedCustomer(null);
      setConvertedOrderInfo(null);
      setConflictMessage(null);
      setSaveErrorMessage(null);
      setAutosaveStatus("idle");
      loadDraft(emptyDraft);
      saveLocalFreeEntryProject({
        id: nextId,
        title,
        projectTitle: title,
        isFreeEntry: true,
        revision: 1,
        updatedAt: new Date().toISOString(),
        draft: emptyDraft,
      });
      setShowStartScreen(false);
      setActiveView("studio");
    },
    [loadDraft],
  );

  const openSavedProject = React.useCallback(
    (rec: FreeEntryDraftRecord) => {
      const nextDraft = { ...rec.draft, orderId: rec.id, projectTitle: rec.projectTitle };
      const nextRemoteId = rec.id.startsWith("free-") ? null : rec.id;
      const nextConverted = rec.convertedOrderId
        ? { orderId: rec.convertedOrderId, orderCode: rec.convertedOrderCode ?? undefined }
        : null;
      saveSeqRef.current += 1;
      skipNextAutosaveRef.current = true;
      initialPreloadedRef.current = false;
      lastAutosavedDraftRef.current = nextDraft;
      projectIdRef.current = rec.id;
      remoteDraftIdRef.current = nextRemoteId;
      revisionRef.current = rec.revision;
      assignedCustomerRef.current = rec.customer ?? null;
      convertedOrderInfoRef.current = nextConverted;
      setProjectId(rec.id);
      setRemoteDraftId(nextRemoteId);
      setRevision(rec.revision);
      setAssignedCustomer(rec.customer ?? null);
      setConvertedOrderInfo(nextConverted);
      setConflictMessage(null);
      setSaveErrorMessage(null);
      setApprovalState({
        approvalStatus: rec.approvalStatus ?? "DRAFT",
        clientApprovedName: rec.clientApprovedName ?? null,
        clientApprovedAt: rec.clientApprovedAt ?? null,
        clientNote: rec.clientNote ?? null,
        managerApprovedAt: rec.managerApprovedAt ?? null,
      });
      loadDraft(nextDraft);
      lastAutosavedDraftRef.current = useStudioStore.getState().draft;
      setAutosaveStatus("saved");
      setShowStartScreen(false);
      setActiveView("studio");
    },
    [loadDraft],
  );

  // Sync active studio context to floating agent store
  React.useEffect(() => {
    useAgentContextStore.getState().setContext({
      pathname: "/admin/wood-industry/studio-preview",
      mode: "design",
      draftId: remoteDraftId,
      revision,
      approvalStatus: approvalState.approvalStatus,
      projectTitle: draft.projectTitle ?? null,
      selectedRowIds,
    });
  }, [remoteDraftId, revision, approvalState.approvalStatus, draft.projectTitle, selectedRowIds]);

  React.useEffect(() => {
    return () => {
      useAgentContextStore.getState().clearStudioDraftContext();
    };
  }, []);

  // Load ?draftId= from URL
  const loadedUrlDraftRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!urlDraftId || loadedUrlDraftRef.current === urlDraftId) return;
    loadedUrlDraftRef.current = urlDraftId;
    let cancelled = false;
    void loadRemoteFreeEntryDraft(urlDraftId)
      .then((rec) => {
        if (cancelled || !rec) return;
        openSavedProject(rec);
        if (urlOpenDfm) {
          useStudioStore.getState().focusPartForEditing({
            rowId: rec.draft.rows[0]?.studioRowId ?? "",
            tab: "dfm_revisions",
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("بارگذاری پیش‌نویس درخواستی از سرور ناموفق بود.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [urlDraftId, urlOpenDfm, openSavedProject]);

  // Load ?orderId= from URL (e.g. from OrderStageReleaseDialog DFM alert link)
  const loadedUrlOrderRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!urlOrderId || urlDraftId || loadedUrlOrderRef.current === urlOrderId) return;
    loadedUrlOrderRef.current = urlOrderId;
    let cancelled = false;
    void Promise.all([
      listRemoteFreeEntryDrafts().catch(() => [] as FreeEntryDraftRecord[]),
      Promise.resolve(listLocalFreeEntryProjects()),
    ])
      .then(async ([remoteList, localList]) => {
        if (cancelled) return;
        const combined = [...remoteList, ...localList];
        const matched = combined.find(
          (r) =>
            r.convertedOrderId === urlOrderId ||
            r.draft?.orderId === urlOrderId ||
            r.id === urlOrderId,
        );
        if (!matched) {
          setShowStartScreen(true);
          toast.info("پیش‌نویس استودیوی متصل به این سفارش یافت نشد؛ می‌توانید از لیست پروژه‌ها انتخاب کنید.");
          return;
        }
        const fullRec = matched.id.startsWith("free-")
          ? matched
          : (await loadRemoteFreeEntryDraft(matched.id).catch(() => matched)) ?? matched;
        if (cancelled) return;
        openSavedProject(fullRec);
        if (urlOpenDfm) {
          useStudioStore.getState().focusPartForEditing({
            rowId: fullRec.draft.rows[0]?.studioRowId ?? "",
            tab: "dfm_revisions",
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShowStartScreen(true);
          toast.error("بارگذاری پروژه متصل به این سفارش ناموفق بود.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [urlOrderId, urlDraftId, urlOpenDfm, openSavedProject]);

  // Listen to live updates from FloatingStudioAgent
  React.useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<StudioAgentDraftChangedDetail>).detail;
      if (!detail?.draftId) return;
      const currentRemote = remoteDraftIdRef.current;
      const currentDraft = useStudioStore.getState().draft;
      const isEmptyStudio = currentDraft.rows.length === 0;
      if (currentRemote !== detail.draftId && !isEmptyStudio) {
        toast.info("پیش‌نویس جدید توسط دستیار طراحی ساخته شد.", {
          action: {
            label: "باز کردن در استودیو",
            onClick: () => {
              void loadRemoteFreeEntryDraft(detail.draftId).then((rec) => {
                if (rec) openSavedProject(rec);
              });
            },
          },
        });
        return;
      }
      const hasLocalUnsaved =
        !isEmptyStudio &&
        lastAutosavedDraftRef.current !== null &&
        currentDraft !== lastAutosavedDraftRef.current;
      if (hasLocalUnsaved) {
        toast.warning("دستیار طراحی پیش‌نویس را تغییر داد، اما شما تغییرات ذخیره‌نشده دارید.", {
          action: {
            label: "بارگذاری نسخه ایجنت",
            onClick: () => {
              void loadRemoteFreeEntryDraft(detail.draftId).then((rec) => {
                if (rec) openSavedProject(rec);
              });
            },
          },
        });
        return;
      }
      void loadRemoteFreeEntryDraft(detail.draftId).then((rec) => {
        if (rec) {
          openSavedProject(rec);
          toast.success("طراحی استودیو با نسخه دستیار به‌روزرسانی شد.");
        }
      });
    };
    window.addEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, handler);
    return () => window.removeEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, handler);
  }, [openSavedProject]);

  const handleEnterNesting = React.useCallback(() => {
    const st = useStudioStore.getState();
    if (st.isFullscreen) {
      st.toggleFullscreen(false);
    }
    if (typeof document !== "undefined") {
      try {
        const doc = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (doc.fullscreenElement && typeof doc.exitFullscreen === "function") {
          void doc.exitFullscreen();
        } else if (
          doc.webkitFullscreenElement &&
          typeof doc.webkitExitFullscreen === "function"
        ) {
          void doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore fullscreen exit failures
      }
    }
    setActiveView("nesting");
  }, []);

  const handleAssignCustomerSubmit = async (selectedCustId?: string) => {
    setAssignBusy(true);
    setAssignError(null);
    try {
      const title = (draft.projectTitle ?? "پروژه جدید").trim() || "پروژه جدید";
      let targetDraftId = remoteDraftIdRef.current;
      if (!targetDraftId) {
        const latestDraft = useStudioStore.getState().draft;
        const saved = await saveFreeEntryDraftRemote({
          projectId: projectIdRef.current,
          title,
          draft: latestDraft,
        });
        targetDraftId = saved.id;
        remoteDraftIdRef.current = saved.id;
        revisionRef.current = saved.revision;
        lastAutosavedDraftRef.current = latestDraft;
        setRemoteDraftId(saved.id);
        setRevision(saved.revision);
      }
      const res = await assignCustomerToFreeDraft({
        draftId: targetDraftId,
        expectedRevision: revisionRef.current,
        ...(selectedCustId
          ? { customerId: selectedCustId }
          : {
              newCustomer: {
                fullName: newCustName.trim(),
                phone: newCustPhone.trim(),
              },
            }),
      });
      if (typeof res.revision === "number") {
        saveSeqRef.current += 1;
        revisionRef.current = res.revision;
        setRevision(res.revision);
        setApprovalState({ approvalStatus: "DRAFT" });
      }
      assignedCustomerRef.current = res.customer;
      setAssignedCustomer(res.customer);
      setAssignDialogOpen(false);
    } catch {
      if (selectedCustId) {
        const found = customerResults.find((c) => c.id === selectedCustId);
        if (found) {
          setAssignedCustomer(found);
          setAssignDialogOpen(false);
          setAssignBusy(false);
          return;
        }
      }
      if (newCustName.trim()) {
        setAssignedCustomer({
          id: createNewFreeEntryProjectId(),
          fullName: newCustName.trim(),
          phone: newCustPhone.trim(),
        });
        setAssignDialogOpen(false);
        setAssignBusy(false);
        return;
      }
      setAssignError("اتصال به سرور برای نسبت دادن مشتری با خطا مواجه شد.");
    } finally {
      setAssignBusy(false);
    }
  };

  const handleConvertToOrderSubmit = async () => {
    setConvertBusy(true);
    setConvertError(null);
    try {
      const latestDraft = useStudioStore.getState().draft;
      const title = (latestDraft.projectTitle ?? "پروژه جدید").trim() || "پروژه جدید";
      let targetDraftId = remoteDraftIdRef.current;
      if (!targetDraftId || latestDraft !== lastAutosavedDraftRef.current) {
        const saved = await saveFreeEntryDraftRemote({
          draftId: targetDraftId,
          projectId: projectIdRef.current,
          title,
          draft: latestDraft,
          expectedRevision: revisionRef.current,
          customerId: assignedCustomerRef.current?.id ?? null,
        });
        targetDraftId = saved.id;
        remoteDraftIdRef.current = saved.id;
        revisionRef.current = saved.revision;
        lastAutosavedDraftRef.current = latestDraft;
        setRemoteDraftId(saved.id);
        setRevision(saved.revision);
        setApprovalState({ approvalStatus: "DRAFT" });
        setAutosaveStatus("saved");
      }
      const res = await convertFreeDraftToOrder({
        draftId: targetDraftId,
        idempotencyKey: convertIdemKey,
        expectedRevision: revisionRef.current,
        customerId: assignedCustomerRef.current?.id,
        projectTitle: title,
        ...(allowExperimentalConvert ? { allowExperimentalMaterials: true } : {}),
      });
      const nextConverted = { orderId: res.orderId, orderCode: res.orderCode };
      convertedOrderInfoRef.current = nextConverted;
      if (typeof res.revision === "number") {
        saveSeqRef.current += 1;
        revisionRef.current = res.revision;
        setRevision(res.revision);
      }
      setConvertedOrderInfo(nextConverted);
      setConvertDialogOpen(false);
    } catch (err: unknown) {
      const serverMsg =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : null;
      setConvertError(
        serverMsg ??
          "خطا در تبدیل پروژه به سفارش روی سرور. با توجه به کلید یکتای ارسال، می‌توانید بدون ساخت سفارش تکراری مجدداً تلاش کنید.",
      );
    } finally {
      setConvertBusy(false);
    }
  };

  const activeTitle = (draft.projectTitle ?? "پروژه جدید").trim() || "پروژه جدید";

  return (
    <div
      dir="rtl"
      data-testid="studio-preview-page"
      className="flex w-full min-w-0 max-w-full flex-col gap-2 overflow-x-hidden"
    >
      <header
        className={cn(
          "flex min-h-[30px] w-full min-w-0 max-w-full flex-wrap items-center justify-between gap-2 rounded-[3px] border px-2 py-0.5",
          CAD_THEME.ribbonBg,
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/wood-industry"
            className="inline-flex h-6 items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#36383e] px-2 text-[10.5px] font-medium text-[#e8e9ec] hover:bg-[#43464e]"
          >
            <ArrowRight className="size-3" />
            <span>بازگشت</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-3 text-[#5ca7f8]" />
            <h1 className="text-[11px] font-bold text-[#e8e9ec]">
              استودیو تخصصی درب، نما، هلال هود، کافی‌بار و ستون کاردو
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            aria-label="حالت صفحه استودیو و چیدمان"
            className="inline-flex overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1c1d20]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "studio"}
              data-testid="preview-tab-studio"
              onClick={() => {
                setShowStartScreen(false);
                setActiveView("studio");
              }}
              className={cn(
                "inline-flex h-6 items-center gap-1 border-l border-[#2e3036] px-2.5 text-[10.5px] font-medium transition-colors",
                activeView === "studio"
                  ? "bg-[#114c86] font-semibold text-white"
                  : "text-[#b2b5bd] hover:text-white",
              )}
            >
              <PencilRuler className="size-3" />
              <span>استودیو طراحی</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "nesting"}
              data-testid="preview-tab-nesting"
              onClick={handleEnterNesting}
              className={cn(
                "inline-flex h-6 items-center gap-1 px-2.5 text-[10.5px] font-medium transition-colors",
                activeView === "nesting"
                  ? "bg-[#114c86] font-semibold text-white"
                  : "text-[#b2b5bd] hover:text-white",
              )}
            >
              <Layers className="size-3" />
              <span>چیدمان و برش ({nestingResult.nestableRawParts.length})</span>
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="preview-clear-canvas-btn"
            onClick={() => startNewEmptyProject("پروژه جدید")}
            className="h-6 gap-1 rounded-[2px] border-[#4a4d55] bg-[#36383e] px-2 text-[10.5px] text-[#e8e9ec] hover:bg-[#43464e]"
          >
            <Eraser className="size-3" />
            <span>بوم خالی</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const sampleDraft = createPreviewSampleDraft();
              saveSeqRef.current += 1;
              skipNextAutosaveRef.current = true;
              lastAutosavedDraftRef.current = sampleDraft;
              remoteDraftIdRef.current = null;
              revisionRef.current = 1;
              assignedCustomerRef.current = null;
              convertedOrderInfoRef.current = null;
              setRemoteDraftId(null);
              setRevision(1);
              setAssignedCustomer(null);
              setConvertedOrderInfo(null);
              loadDraft(sampleDraft);
              setShowStartScreen(false);
              setActiveView("studio");
            }}
            className="h-6 gap-1 rounded-[2px] border-[#4a4d55] bg-[#36383e] px-2 text-[10.5px] text-[#e8e9ec] hover:bg-[#43464e]"
          >
            <RotateCcw className="size-3" />
            <span>نمونه استاندارد ({rowsCount})</span>
          </Button>
        </div>
      </header>

      {remoteDraftId && (
        <StudioApprovalBar
          key={remoteDraftId}
          expectedRevision={revision}
          hasUnsavedChanges={draft !== lastAutosavedDraftRef.current || autosaveStatus === "saving" || autosaveStatus === "error"}
          remoteDraftId={remoteDraftId}
          approvalStatus={approvalState.approvalStatus}
          clientApprovedName={approvalState.clientApprovedName}
          clientApprovedAt={approvalState.clientApprovedAt}
          clientNote={approvalState.clientNote}
          managerApprovedAt={approvalState.managerApprovedAt}
          onStatusUpdated={(next) => {
            if (remoteDraftId !== remoteDraftIdRef.current || revision !== revisionRef.current) return;
            setApprovalState((prev) => ({
              ...(next.approvalStatus === "DRAFT" ? {} : prev),
              approvalStatus: next.approvalStatus,
              ...(next.managerApprovedAt !== undefined
                ? { managerApprovedAt: next.managerApprovedAt }
                : {}),
            }));
          }}
        />
      )}

      {isApprovalLocked && (
        <div
          data-testid="studio-approval-locked-banner"
          className="rounded-[3px] border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-200"
        >
          این طرح پس از تأیید قفل شده و در حالت فقط‌خواندنی است. برای اعمال تغییر، مدیر باید دکمه «بازگشایی قفل» را بزند.
        </div>
      )}

      {convertedOrderInfo && (
        <div
          data-testid="converted-order-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
        >
          <span>
            پروژه با موفقیت به سفارش تولید تبدیل شد{" "}
            {convertedOrderInfo.orderCode ? `(کد: ${convertedOrderInfo.orderCode})` : ""}.
          </span>
          <Link
            href={buildConvertedOrderHref(convertedOrderInfo.orderId)}
            data-testid="converted-order-link"
            className="rounded border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold hover:bg-emerald-500/30"
          >
            مشاهده سفارش
          </Link>
        </div>
      )}

      {showStartScreen && activeView === "studio" ? (
        <section
          data-testid="studio-start-screen"
          className="w-full min-w-0 max-w-full overflow-x-hidden rounded-lg border border-[#3a3d45] bg-[#1e1f23] p-6 text-[#f3f4f6]"
        >
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                شروع طراحی آزاد در استودیو کاردو
              </h2>
              <p className="text-xs text-[#c4c9d4]">
                بدون نیاز به ثبت سفارش اولیه طراحی کنید؛ پروژه‌ها به‌صورت مجزا ذخیره می‌شوند و هر زمان قابل نسبت‌دادن به مشتری یا تبدیل به سفارش هستند.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                data-testid="start-new-project-btn"
                onClick={() => startNewEmptyProject("پروژه جدید")}
                className="flex flex-col items-start gap-2 rounded-lg border border-[#0f766e] bg-[#0f766e]/20 p-4 text-right hover:bg-[#0f766e]/35 focus-visible:outline-2 focus-visible:outline-[#2dd4bf]"
              >
                <Plus className="size-5 text-[#2dd4bf]" />
                <span className="text-sm font-bold text-white">پروژه جدید</span>
                <span className="text-[11px] text-[#c4c9d4]">
                  بوم خالی با شناسه یکتا و تنظیمات استاندارد کارگاه
                </span>
              </button>

              <button
                type="button"
                data-testid="start-resume-projects-btn"
                onClick={() => {
                  setStartTab("resume");
                  void refreshSavedProjectsList();
                }}
                className="flex flex-col items-start gap-2 rounded-lg border border-[#454a54] bg-[#2a2d34] p-4 text-right hover:border-[#38bdf8] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
              >
                <FolderOpen className="size-5 text-[#38bdf8]" />
                <span className="text-sm font-bold text-white">ادامه طراحی</span>
                <span className="text-[11px] text-[#c4c9d4]">
                  بازگشایی پروژه‌های ذخیره‌شده بدون تداخل تاریخچه
                </span>
              </button>

              <button
                type="button"
                data-testid="start-from-template-btn"
                onClick={() => setTemplateDialogOpen(true)}
                className="flex flex-col items-start gap-2 rounded-lg border border-[#454a54] bg-[#2a2d34] p-4 text-right hover:border-[#38bdf8] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
              >
                <LayoutTemplate className="size-5 text-amber-300" />
                <span className="text-sm font-bold text-white">از روی الگو</span>
                <span className="text-[11px] text-[#c4c9d4]">
                  انتخاب الگوهای ذخیره کارگاه و دسته‌های جدید
                </span>
              </button>

              <button
                type="button"
                data-testid="start-samples-btn"
                onClick={() => setStartTab("samples")}
                className="flex flex-col items-start gap-2 rounded-lg border border-[#454a54] bg-[#2a2d34] p-4 text-right hover:border-[#38bdf8] focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
              >
                <Sparkles className="size-5 text-violet-300" />
                <span className="text-sm font-bold text-white">نمونه‌ها (KS01–KS14)</span>
                <span className="text-[11px] text-[#c4c9d4]">
                  ۱۴ نمونه استاندارد آزمایشی کاردو آماده ویرایش
                </span>
              </button>
            </div>

            {startTab === "resume" && (
              <div className="space-y-2 rounded-lg border border-[#3a3d45] bg-[#24262b] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white">پروژه‌های آزاد ذخیره‌شده</h3>
                  {loadingProjects && (
                    <span className="text-[11px] text-[#9ca3af]">در حال دریافت...</span>
                  )}
                </div>
                {savedProjects.length === 0 ? (
                  <p className="text-xs text-[#9ca3af]">
                    هنوز پروژه ذخیره‌شده‌ای یافت نشد. روی «پروژه جدید» کلیک کنید.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {savedProjects.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        data-testid={`resume-project-item-${rec.id}`}
                        onClick={() => openSavedProject(rec)}
                        className="flex items-center justify-between rounded border border-[#40444e] bg-[#1c1e22] px-3 py-2 text-right hover:border-[#38bdf8]"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            {rec.projectTitle}
                          </div>
                          <div className="text-[10px] text-[#9ca3af]">
                            {rec.draft.rows.length} ردیف · نسخه {rec.revision}
                          </div>
                        </div>
                        <span className="text-[10px] text-[#38bdf8]">بازکردن</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {startTab === "samples" && (
              <div className="space-y-2 rounded-lg border border-[#3a3d45] bg-[#24262b] p-4">
                <h3 className="text-xs font-bold text-white">
                  نمونه‌های آماده مهندسی کاردو (KS01–KS14)
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {KARDO_BUILT_IN_SAMPLES.map((sample) => (
                    <button
                      key={sample.code}
                      type="button"
                      data-testid={`start-sample-${sample.code}`}
                      onClick={() => {
                        const nextId = createNewFreeEntryProjectId();
                        const nextDraft = createEmptyFreeEntryDraft(
                          nextId,
                          `${sample.nameFa} (${sample.code})`,
                        );
                        nextDraft.rows = [sample.buildRow()];
                        saveSeqRef.current += 1;
                        skipNextAutosaveRef.current = true;
                        lastAutosavedDraftRef.current = nextDraft;
                        projectIdRef.current = nextId;
                        remoteDraftIdRef.current = null;
                        revisionRef.current = 1;
                        assignedCustomerRef.current = null;
                        convertedOrderInfoRef.current = null;
                        setProjectId(nextId);
                        setRemoteDraftId(null);
                        setRevision(1);
                        setAssignedCustomer(null);
                        setConvertedOrderInfo(null);
                        loadDraft(nextDraft);
                        setShowStartScreen(false);
                        setActiveView("studio");
                      }}
                      className="flex flex-col items-start gap-1 rounded border border-[#40444e] bg-[#1c1e22] p-2.5 text-right hover:border-[#38bdf8]"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-xs font-semibold text-white">
                          {sample.nameFa}
                        </span>
                        <span className="rounded bg-[#0f766e]/30 px-1.5 py-0.5 font-mono text-[10px] text-[#2dd4bf]">
                          {sample.code}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-[#9ca3af]">
                        {sample.descriptionFa}
                      </span>
                      <span
                        dir="ltr"
                        style={{ unicodeBidi: "isolate" }}
                        className="font-mono text-[10px] text-[#7dd3fc]"
                      >
                        {sample.dimensionsSummaryMm} mm
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      ) : activeView === "nesting" ? (
        <div
          data-testid="studio-preview-nesting-view"
          className="w-full min-w-0 max-w-full space-y-2 overflow-x-hidden rounded-lg border border-[#3a3d45] bg-[#24262b] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3d45] pb-2">
            <div className="flex items-center gap-2 text-xs text-[#e5e7eb]">
              <Layers className="size-4 text-emerald-400" />
              <span className="font-semibold">چیدمان و برش قطعات استودیو</span>
              <span className="text-[11px] text-[#9ca3af]">
                ({nestingResult.nestableRawParts.length} قطعه قابل چیدمان روی ورق ·{" "}
                {nestingResult.excludedParts.length} مورد غیرورق/مونتاژی مستثنی‌شده)
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="preview-back-to-studio"
              onClick={() => setActiveView("studio")}
              className="h-7 gap-1.5 border-[#454a54] bg-[#2e3138] px-2.5 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
            >
              <ArrowRight className="size-3.5" />
              <span>بازگشت به استودیو</span>
            </Button>
          </div>

          <StudioOrderSummaryTable
            draft={draft}
            compiledPlan={compiledPlan}
            displayUnit={displayUnit}
            projectTitle={activeTitle}
            customerName={assignedCustomer?.fullName}
            orderCode={projectId}
            compact
            actionSlot={
              <Button
                type="button"
                size="sm"
                data-testid="nesting-proceed-convert-order-btn"
                disabled={rowsCount === 0}
                onClick={() => {
                  setConvertIdemKey(createNewFreeEntryProjectId());
                  setConvertError(null);
                  setConvertDialogOpen(true);
                }}
                className="h-7 gap-1.5 bg-[#0f766e] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0d9488]"
              >
                <ShoppingCart className="size-3.5" />
                <span>تأیید و تبدیل به سفارش تولید</span>
              </Button>
            }
          />

          <div className="rounded-lg bg-background p-2">
            <NestingPanel
              parts={nestingResult.nestableRawParts}
              orderName={activeTitle}
              orderCode={projectId}
              availableOffcuts={[]}
            />
          </div>
        </div>
      ) : (
        <div className={cn(isApprovalLocked && "pointer-events-none opacity-90 select-none")}>
        <StudioErrorBoundary>
          <DoorFacadeStudio
            orderId={projectId}
            projectTitle={activeTitle}
            customerName={assignedCustomer?.fullName}
            autosaveStatus={autosaveStatus}
            lastSavedAtIso={lastSavedAtIso}
            saveErrorMessage={saveErrorMessage}
            conflictMessage={conflictMessage}
            onProjectTitleChange={(nextTitle) => setProjectTitle(nextTitle)}
            onManualSave={() => void persistCurrentProject({ syncRemote: true })}
            onRetrySave={() => void persistCurrentProject({ syncRemote: true })}
            onReloadConflict={() => {
              const localRec = loadLocalFreeEntryProject(projectId);
              if (localRec) {
                openSavedProject(localRec);
              }
              setConflictMessage(null);
            }}
            onOverwriteConflict={() =>
              void persistCurrentProject({ forceOverwrite: true, syncRemote: true })
            }
            onOpenAssignCustomer={() => {
              setAssignError(null);
              setAssignDialogOpen(true);
            }}
            onOpenConvertOrder={() => {
              setConvertIdemKey(createNewFreeEntryProjectId());
              setConvertError(null);
              setConvertDialogOpen(true);
            }}
            onOpenStartScreen={() => {
              void refreshSavedProjectsList();
              setShowStartScreen(true);
            }}
            onEnterNesting={handleEnterNesting}
            stage2DSlot={<StudioStage2D />}
            inspectorSlot={<StudioInspector orderId={projectId} />}
            viewer3DSlot={
              <StudioErrorBoundary>
                <StudioViewer3DLazy />
              </StudioErrorBoundary>
            }
            has3DViewer
          />
        </StudioErrorBoundary>
        </div>
      )}

      {/* Template Dialog from Start Screen */}
      <StudioTemplatePickerDialog
        open={templateDialogOpen}
        onOpenChange={setTemplateDialogOpen}
        category="ALL"
        allowCategorySwitch
        onApply={(snapshot, record) => {
          const p = (snapshot.payloadSnapshot ?? {}) as Record<string, unknown>;
          const rowId = `tpl-${record.code.toLowerCase()}-${Date.now().toString(36)}`;
          if (p.studioRow && typeof p.studioRow === "object") {
            addRow({
              ...(p.studioRow as StudioDraft["rows"][number]),
              studioRowId: rowId,
            });
          } else if (typeof p.kind === "string" && p.spec && typeof p.spec === "object") {
            const rawRow = p as unknown as StudioDraft["rows"][number];
            addRow({
              ...rawRow,
              studioRowId: rowId,
              label: rawRow.label ?? record.nameFa,
              quantity: typeof rawRow.quantity === "number" ? rawRow.quantity : 1,
            });
          } else if (record.category === "PARAMETRIC_ASSEMBLY") {
            addRow({
              studioRowId: rowId,
              label: record.nameFa,
              quantity: 1,
              kind: "PARAMETRIC_ASSEMBLY",
              spec: p,
            });
          } else if (record.category === "COMPOSITE_PROJECT") {
            addRow({
              studioRowId: rowId,
              label: record.nameFa,
              quantity: 1,
              kind: "COMPOSITE_PROJECT",
              spec: p,
            });
          } else if (record.category === "CURVE_PRESET") {
            addRow({
              studioRowId: rowId,
              label: record.nameFa,
              quantity: 1,
              kind: "CURVE_ARCH",
              spec: { curveArchSpec: p.curveArchSpec ?? p },
            });
          } else if (record.category === "COLUMN_PRESET") {
            addRow({
              studioRowId: rowId,
              label: record.nameFa,
              quantity: 1,
              kind: "COLUMN",
              spec: { columnSpec: p.columnSpec ?? p },
            });
          } else if (record.category === "FACE_CANVAS") {
            addRow({
              studioRowId: rowId,
              label: record.nameFa,
              quantity: 1,
              kind: "FLAT_PANEL",
              spec: {
                productCategory: "DOOR",
                partName: record.nameFa,
                widthMm: 450,
                heightMm: 720,
                canvas: p,
              },
            });
          }
          setShowStartScreen(false);
          setActiveView("studio");
        }}
        onNewProjectFromTemplate={(snapshot, record) => {
          const nextId = createNewFreeEntryProjectId();
          const nextDraft = createEmptyFreeEntryDraft(
            nextId,
            snapshot.nameFa ?? "پروژه از الگو",
          );
          const p = (snapshot.payloadSnapshot ?? {}) as Record<string, unknown>;
          const rowId = `tpl-${record.code.toLowerCase()}-${Date.now().toString(36)}`;
          if (p.studioRow && typeof p.studioRow === "object") {
            nextDraft.rows = [
              { ...(p.studioRow as StudioDraft["rows"][number]), studioRowId: rowId },
            ];
          } else if (typeof p.kind === "string" && p.spec && typeof p.spec === "object") {
            const rawRow = p as unknown as StudioDraft["rows"][number];
            nextDraft.rows = [
              {
                ...rawRow,
                studioRowId: rowId,
                label: rawRow.label ?? record.nameFa,
                quantity: typeof rawRow.quantity === "number" ? rawRow.quantity : 1,
              },
            ];
          } else if (record.category === "PARAMETRIC_ASSEMBLY") {
            nextDraft.rows = [
              {
                studioRowId: rowId,
                label: record.nameFa,
                quantity: 1,
                kind: "PARAMETRIC_ASSEMBLY",
                spec: p,
              },
            ];
          } else if (record.category === "COMPOSITE_PROJECT") {
            nextDraft.rows = [
              {
                studioRowId: rowId,
                label: record.nameFa,
                quantity: 1,
                kind: "COMPOSITE_PROJECT",
                spec: p,
              },
            ];
          } else if (record.category === "CURVE_PRESET") {
            nextDraft.rows = [
              {
                studioRowId: rowId,
                label: record.nameFa,
                quantity: 1,
                kind: "CURVE_ARCH",
                spec: { curveArchSpec: p.curveArchSpec ?? p },
              },
            ];
          } else if (record.category === "COLUMN_PRESET") {
            nextDraft.rows = [
              {
                studioRowId: rowId,
                label: record.nameFa,
                quantity: 1,
                kind: "COLUMN",
                spec: { columnSpec: p.columnSpec ?? p },
              },
            ];
          } else if (record.category === "FACE_CANVAS") {
            nextDraft.rows = [
              {
                studioRowId: rowId,
                label: record.nameFa,
                quantity: 1,
                kind: "FLAT_PANEL",
                spec: {
                  productCategory: "DOOR",
                  partName: record.nameFa,
                  widthMm: 450,
                  heightMm: 720,
                  canvas: p,
                },
              },
            ];
          }
          saveSeqRef.current += 1;
          skipNextAutosaveRef.current = true;
          lastAutosavedDraftRef.current = nextDraft;
          projectIdRef.current = nextId;
          remoteDraftIdRef.current = null;
          revisionRef.current = 1;
          assignedCustomerRef.current = null;
          convertedOrderInfoRef.current = null;
          setProjectId(nextId);
          setRemoteDraftId(null);
          setRevision(1);
          setAssignedCustomer(null);
          setConvertedOrderInfo(null);
          loadDraft(nextDraft);
          setShowStartScreen(false);
          setActiveView("studio");
        }}
      />

      {/* Customer Assign Modal (0 orders created) */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md border-[#3a3d45] bg-[#24262b] text-[#f3f4f6]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm text-white">
              <UserPlus className="size-4 text-amber-300" />
              <span>نسبت دادن پروژه به مشتری (بدون ثبت سفارش)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#9ca3af]">
              مشتری را برای این طراحی آزاد ثبت کنید؛ هیچ سفارشی در صف تولید ایجاد نمی‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={customerSearchQ}
                onChange={(e) => setCustomerSearchQ(e.target.value)}
                placeholder="جستجوی نام یا موبایل مشتری..."
                className="h-8 flex-1 rounded border border-[#454a54] bg-[#1c1e22] px-2.5 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  try {
                    const list = await searchCustomers(customerSearchQ.trim());
                    setCustomerResults(
                      list.map((c) => ({
                        id: c.id,
                        fullName: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.id,
                        phone: c.phones?.[0]?.phone ?? "",
                      })),
                    );
                  } catch {
                    setCustomerResults([]);
                  }
                }}
                className="h-8 gap-1 bg-[#0284c7] text-xs text-white"
              >
                <Search className="size-3.5" />
                <span>جستجو</span>
              </Button>
            </div>
            {customerResults.length > 0 && (
              <div className="max-h-36 space-y-1 overflow-auto rounded border border-[#3a3d45] bg-[#1c1e22] p-1.5">
                {customerResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={assignBusy}
                    onClick={() => void handleAssignCustomerSubmit(c.id)}
                    className="flex w-full items-center justify-between rounded px-2 py-1.5 text-right hover:bg-[#2e3138]"
                  >
                    <span className="font-medium text-white">{c.fullName}</span>
                    <span className="font-mono text-[11px] text-[#9ca3af]">{c.phone}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="space-y-2 border-t border-[#3a3d45] pt-2">
              <div className="font-semibold text-[#e5e7eb]">یا ثبت مشتری جدید:</div>
              <input
                type="text"
                data-testid="assign-new-customer-name"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="نام و نام خانوادگی مشتری"
                className="h-8 w-full rounded border border-[#454a54] bg-[#1c1e22] px-2.5 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
              />
              <input
                type="text"
                data-testid="assign-new-customer-phone"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="شماره تماس (اختیاری)"
                className="h-8 w-full rounded border border-[#454a54] bg-[#1c1e22] px-2.5 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
              />
              <Button
                type="button"
                disabled={assignBusy || !newCustName.trim()}
                data-testid="assign-customer-confirm-btn"
                onClick={() => void handleAssignCustomerSubmit()}
                className="w-full bg-[#0f766e] text-xs font-semibold text-white hover:bg-[#0d9488]"
              >
                ثبت و اتصال مشتری
              </Button>
            </div>
            {assignError && <div className="text-rose-400">{assignError}</div>}
          </div>
        </DialogContent>
      </Dialog>

      {/* Convert to Order Confirmation Modal */}
      <Dialog open={convertDialogOpen} onOpenChange={setConvertDialogOpen}>
        <DialogContent dir="rtl" className="max-h-[90vh] w-[95vw] max-w-4xl overflow-y-auto border-[#3a3d45] bg-[#24262b] text-[#f3f4f6]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm text-white">
              <ShoppingCart className="size-4 text-[#2dd4bf]" />
              <span>تبدیل طراحی به سفارش تولید</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#9ca3af]">
              این عملیات پیش‌نویس «{activeTitle}» را با کلید یکتای ضدتکرار به سفارش رسمی تبدیل می‌کند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <StudioOrderSummaryTable
              draft={draft}
              compiledPlan={compiledPlan}
              displayUnit={displayUnit}
              projectTitle={activeTitle}
              customerName={assignedCustomer?.fullName}
              orderCode={projectId}
              compact
            />
            <label className="flex cursor-pointer items-start gap-2 rounded border border-amber-500/30 bg-amber-950/30 p-2 text-[11px] text-amber-200">
              <input
                type="checkbox"
                data-testid="convert-allow-experimental-checkbox"
                checked={allowExperimentalConvert}
                onChange={(e) => setAllowExperimentalConvert(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              <span>
                مجاز بودن استفاده از متریال‌های آزمایشی (متریال‌هایی که هنوز به کالای انبار متصل نشده‌اند)
              </span>
            </label>
            {convertError && <div className="text-rose-400">{convertError}</div>}
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConvertDialogOpen(false)}
                className="border-[#454a54] bg-[#1c1e22] text-xs text-[#e5e7eb]"
              >
                انصراف
              </Button>
              <Button
                type="button"
                disabled={convertBusy || rowsCount === 0}
                data-testid="convert-order-confirm-btn"
                onClick={() => void handleConvertToOrderSubmit()}
                className="bg-[#0f766e] text-xs font-semibold text-white hover:bg-[#0d9488]"
              >
                {convertBusy ? "در حال تبدیل..." : "تأیید و ساخت سفارش"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function StudioPreviewPage() {
  return (
    <React.Suspense fallback={null}>
      <StudioPreviewPageContent />
    </React.Suspense>
  );
}
