"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { StudioDraft } from "@warehouse-os/wood-engine";
import { StudioStart } from "./StudioStart";
import {
  ArrowRight,
  Eraser,
  Layers,
  RotateCcw,
  Search,
  ShoppingCart,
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
import { CAD_THEME } from "@/components/wood/door-facade-studio/cad-theme";
import type { AutosaveStatus } from "@/components/wood/door-facade-studio/ProjectDefaultsBar";
import { useShapeStudioStore } from "@/components/wood/door-facade-studio/shape-studio/shape-studio-store";
import { shapePanel } from "@/components/wood/door-facade-studio/panel-boolean";
import { RoomWorkspace } from "@/components/wood/door-facade-studio/RoomWorkspace";
import { roomProblem } from "@/components/wood/door-facade-studio/room-model";
import { PanelCanvas, type BoardViewport } from "@/components/wood/door-facade-studio/PanelCanvas";
import { boardCompatible } from "@/components/wood/door-facade-studio/board-furniture";
import { panelBox } from "@/components/wood/door-facade-studio/panel-layout";
import { useStudioStore } from "@/components/wood/door-facade-studio/studio-store";
import dynamic from "next/dynamic";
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
  loadRemoteFreeEntryDraft,
  saveFreeEntryDraftRemote,
  saveLocalFreeEntryProject,
  type FreeEntryCustomerSummary,
  type FreeEntryDraftRecord,
  type FreeEntryListItem,
} from "@/lib/studio-free-entry-api";
import { toast } from "sonner";
import {
  STUDIO_AGENT_DRAFT_CHANGED_EVENT,
  type StudioAgentDraftChangedDetail,
  useAgentContextStore,
} from "@/components/studio-agent/agent-context-store";
import { StudioApprovalBar } from "@/components/studio-agent/StudioApprovalBar";
import { cn } from "@/lib/utils";

import {stockFace} from "@/components/wood/door-facade-studio/room-stock";
import { MachiningReport } from "./MachiningReport";
import { templateStartRow } from "./template-start";
import {createPreviewSampleDraft,createEmptyFreeEntryDraft} from "./preview-drafts";

function StudioPreviewPageContent() {
  const searchParams = useSearchParams();
  const urlDraftId = searchParams?.get("draftId")?.trim() || null;
  const urlOrderId = searchParams?.get("orderId")?.trim() || null;
  const urlOpenDfm = searchParams?.get("openDfm") === "1";
  const draft = useStudioStore((s) => s.draft);
  const shapeOpen = useStudioStore(s => s.isShapeStudioOpen);
  const shapeCanCopy = useShapeStudioStore(s => {
    const tab = s.tabs.find(t => t.doc.id === s.activeTabId);
    return tab?.doc.kind === 'SHAPE_CANVAS' || !!tab?.selectedLayerId;
  });
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const selectedRowIds = useStudioStore((s) => s.selectedRowIds);
  const rowsCount = draft.rows.length;
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const loadDraft = useStudioStore((s) => s.loadDraft);
  const setProjectTitle = useStudioStore((s) => s.setProjectTitle);

  const initialPreloadedRef = React.useRef<boolean>(
    !!useStudioStore.getState().draft.roomPlan || useStudioStore.getState().draft.rows.length > 0 ||
      useStudioStore.getState().draft.orderId === "EMPTY",
  );

  const [boardViewport, setBoardViewport] = React.useState<BoardViewport>();
  const [roomMode,setRoomMode]=React.useState(!!draft.roomPlan || draft.rows.length === 0);
  const [advanced, setAdvanced] = React.useState(false);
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

  const [savedProjects, setSavedProjects] = React.useState<FreeEntryListItem[]>([]);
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

  const stockParts=React.useMemo(()=>nestingResult.nestableRawParts.map(stockFace),[nestingResult]);
  const calibration=compiledPlan.workshopStandards.roomCalibration;
  // Initialize free-entry project ID on mount ONLY when empty / default
  React.useEffect(() => {
    const cur = useStudioStore.getState().draft;
    if (cur.rows.length === 0 && !cur.roomPlan) {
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

  const projectListSequence = React.useRef(0);


  const refreshSavedProjectsList = React.useCallback(async () => {
    const request = ++projectListSequence.current;
    setLoadingProjects(true);
    const localList = listLocalFreeEntryProjects();
    setSavedProjects(localList);
    try {
      const remoteList = await listRemoteFreeEntryDrafts();
      if (request !== projectListSequence.current) return;
      if (remoteList.length > 0) {
        const merged = new Map<string, FreeEntryListItem>();
        for (const item of localList) merged.set(item.id, item);
        for (const item of remoteList) {
          const local = merged.get(item.id);
          if (local?.draft && local.updatedAt > item.updatedAt && local.revision >= item.revision) continue;
          merged.set(item.id, item);
        }
        setSavedProjects(
          Array.from(merged.values()).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt),
          ),
        );
      }
    } finally {
      if (request === projectListSequence.current) setLoadingProjects(false);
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

      const localCopy = saveLocalFreeEntryProject({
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
        if (!localCopy) {
          setAutosaveStatus("error");
          setSaveErrorMessage("ذخیرهٔ محلی ناموفق بود. فضای مرورگر را بررسی کنید یا روی سرور ذخیره کنید.");
          return;
        }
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
          localCopy ? "ذخیره روی سرور ناموفق بود. یک نسخهٔ محلی دارید." : "ذخیره روی سرور و مرورگر ناموفق بود. پروژه را نبندید.",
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
      if (autosaveStatus !== "error") lastAutosavedDraftRef.current = draft;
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

  const canLeaveDraft = () => {
    if (showStartScreen || isApprovalLocked || convertedOrderInfo || draft === lastAutosavedDraftRef.current) return true;
    if (remoteDraftIdRef.current || autosaveStatus === "saving") {
      toast.error("برای تغییر پروژه ابتدا ذخیره روی سرور را کامل کنید.");
      return false;
    }
    // Local persistence completes synchronously before the remote branch.
    void persistCurrentProject({ syncRemote: false });
    if (lastAutosavedDraftRef.current === draft) return true;
    toast.error("ذخیره نشد. پیش از تغییر پروژه فضای مرورگر را بررسی کنید.");
    return false;
  };

  const startNewEmptyProject = (title = "پروژه جدید", rows: StudioDraft["rows"] = [], source?: StudioDraft) => {
      const nextId = createNewFreeEntryProjectId();
      if (!canLeaveDraft()) return;
      const emptyDraft = { ...(source ?? createEmptyFreeEntryDraft(nextId, title)), orderId: nextId, projectTitle: title, rows };
      setBoardViewport(undefined);
      setRoomMode(!!emptyDraft.roomPlan || !rows.length);
      setAdvanced(!emptyDraft.rows.every(panelBox));
      loadDraft(emptyDraft);
      if (rows[0]?.kind === "PARAMETRIC_ASSEMBLY") useStudioStore.getState().setActiveViewport("3D");
      setApprovalState({ approvalStatus: "DRAFT" });
      setLastSavedAtIso(null);
      setAllowExperimentalConvert(false);
      conflictServerRevisionRef.current = null;
      setStartTab("home");
      saveSeqRef.current += 1;
      skipNextAutosaveRef.current = true;
      initialPreloadedRef.current = false;
      lastAutosavedDraftRef.current = null;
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
      const localCopy = saveLocalFreeEntryProject({
        id: nextId,
        title,
        projectTitle: title,
        isFreeEntry: true,
        revision: 1,
        updatedAt: new Date().toISOString(),
        draft: emptyDraft,
      });
      if (localCopy) {
        lastAutosavedDraftRef.current = useStudioStore.getState().draft;
      } else {
        setAutosaveStatus("error");
        setSaveErrorMessage("پروژه در مرورگر ذخیره نشد. پیش از خروج روی سرور ذخیره کنید.");
      }
      setShowStartScreen(false);
      setActiveView("studio");
    };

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
      setAllowExperimentalConvert(false);
      conflictServerRevisionRef.current = null;
      setLastSavedAtIso(rec.updatedAt);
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
      setBoardViewport(undefined);
      setRoomMode(!!nextDraft.roomPlan || !nextDraft.rows.length);
      setAdvanced(!nextDraft.rows.every(r => panelBox(r) || (/^board-(body|profile)-/.test(r.studioRowId) && boardCompatible(r))));
      loadDraft(nextDraft);
      if (nextDraft.rows[0]?.kind === "PARAMETRIC_ASSEMBLY") useStudioStore.getState().setActiveViewport("3D");
      lastAutosavedDraftRef.current = useStudioStore.getState().draft;
      setAutosaveStatus("saved");
      setShowStartScreen(false);
      setActiveView("studio");
    },
    [loadDraft],
  );

  React.useEffect(() => {
    if (!showStartScreen) return;
    void refreshSavedProjectsList();
    return () => { projectListSequence.current++; };
  }, [showStartScreen, refreshSavedProjectsList]);

  const resumeProject = async (item: FreeEntryListItem) => {
    const request = ++projectListSequence.current;
    setLoadingProjects(false);
    try {
      const rec = item.draft ? item : await loadRemoteFreeEntryDraft(item.id);
      if (request !== projectListSequence.current) return;
      if (rec) openSavedProject(rec);
      else toast.error("فایل پروژه در دسترس نیست.");
    } catch {
      if (request === projectListSequence.current) toast.error("باز کردن پروژه ناموفق بود.");
    }
  };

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
        if (cancelled) return;
        if (!rec) { setShowStartScreen(true); return; }
        openSavedProject(rec);
        if (urlOpenDfm) {
          setRoomMode(false);
          setAdvanced(true);
          useStudioStore.getState().focusPartForEditing({
            rowId: rec.draft.rows[0]?.studioRowId ?? "",
            tab: "dfm_revisions",
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShowStartScreen(true);
          toast.error("بارگذاری پیش‌نویس درخواستی از سرور ناموفق بود.");
        }
      });
    return () => {
      cancelled = true;
      loadedUrlDraftRef.current = null;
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
        const fullRec = matched.draft && matched.id.startsWith("free-")
          ? matched
          : (await loadRemoteFreeEntryDraft(matched.id).catch(() => matched)) ?? matched;
        if (cancelled) return;
        if (!fullRec.draft) { setShowStartScreen(true); return; }
        openSavedProject(fullRec);
        if (urlOpenDfm) {
          setRoomMode(false);
          setAdvanced(true);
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
      const isEmptyStudio = !currentDraft.roomPlan && currentDraft.rows.length === 0;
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

  const layoutError=React.useMemo(()=>draft.roomPlan && roomProblem(draft.roomPlan,draft.rows),[draft]);
  const blocked = compiledPlan.dfm.status === "BLOCKED" || !!layoutError;
  const conversionProblem = convertedOrderInfo ? "این پروژه قبلاً به سفارش تبدیل شده است."
    : !rowsCount ? "ابتدا یک قطعه بسازید."
    : blocked ? "پیش از تولید، خطاهای ساخت را برطرف کنید." : null;

  const handleConvertToOrderSubmit = async () => {
    if (conversionProblem || convertBusy) return;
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

  const showProjects = () => {
    if (!canLeaveDraft()) return;
    setActiveView("studio");
    setStartTab("home");
    setShowStartScreen(true);
  };

  const editing = !showStartScreen && activeView === "studio" && !isApprovalLocked;
  const canUseBoard = editing && !convertedOrderInfo && draft.rows.every(boardCompatible);
  const navigation = (
    <div className="flex max-w-full flex-wrap items-center gap-1.5">
      <h1 className="sr-only">استودیو طراحی کاردو</h1>
          <button
            type="button" data-testid="studio-projects-home" onClick={showProjects}
            className="inline-flex h-7 items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#36383e] px-2 text-[10.5px] font-medium text-[#e8e9ec] hover:bg-[#43464e]"
          >
            <ArrowRight className="size-3" />
            <span>پروژه‌ها</span>
          </button>
          {editing && !convertedOrderInfo && <button type="button" onClick={()=>{useStudioStore.getState().setShapeStudioOpen(false);setRoomMode(true)}} className="h-7 px-2 text-xs text-sky-200">پلان آشپزخانه</button>}
          {canUseBoard && shapeOpen && shapeCanCopy && <button type="button" data-testid="shape-to-board"
            className="h-7 rounded bg-teal-300 px-2 text-xs font-semibold text-slate-950"
            onClick={() => {
              useShapeStudioStore.getState().copyActiveSelection();
              const clip = useShapeStudioStore.getState().clipboard;
              const st = useStudioStore.getState();
              const host = st.draft.rows.find(r=>r.studioRowId===st.activeRowId);
              const box = host && panelBox(host);
              const next = clip && shapePanel(clip,box ? {x:box.x+box.widthMm/2, y:box.y+box.heightMm/2} : {x:1000,y:550},box ? host : undefined);
              if (!next) { toast.error("مسیر بسته و بدون تقاطع لازم است."); return; }
              st.addRow(next);
              st.setSelectedRows([next.studioRowId]);
              st.setShapeStudioOpen(false);
              setAdvanced(false);
            }}>کپی به بوم</button>}
          {canUseBoard && <button type="button" data-testid="back-to-board"
            className="h-7 rounded bg-teal-800 px-2 text-xs text-white hover:bg-teal-700"
            onClick={() => {
              useStudioStore.getState().setShapeStudioOpen(false);
              setAdvanced(false);
            }}>بوم ساده</button>}
          {activeView === "studio" && (
            <button type="button" data-testid="preview-tab-nesting" aria-label="ورود به چیدمان و برش" onClick={handleEnterNesting}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#455364] bg-[#263746] px-2 text-[11px] text-sky-100 hover:bg-[#334c62]">
              <Layers className="size-3.5" /> چیدمان و برش
            </button>
          )}
      {!showStartScreen && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="preview-clear-canvas-btn"
            onClick={() => startNewEmptyProject("پروژه جدید")}
            className="h-7 gap-1 rounded-[2px] border-[#4a4d55] bg-[#36383e] px-2 text-[10.5px] text-[#e8e9ec] hover:bg-[#43464e]"
          >
            <Eraser className="size-3" />
            <span>بوم خالی</span>
          </Button>
      )}
    </div>
  );
  const sampleAction = (

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              const sampleDraft = createPreviewSampleDraft();
              startNewEmptyProject("نمونه استاندارد", sampleDraft.rows, sampleDraft);
            }}
            className="h-8 w-full justify-start gap-1 px-2.5 text-[11px] text-[#e8e9ec] hover:bg-[#114c86] hover:text-white"
          >
            <RotateCcw className="size-3" />
            <span>باز کردن نمونه استاندارد</span>
          </Button>
  );

  return (
    <div
      dir="rtl"
      data-testid="studio-preview-page"
      className="flex w-full min-w-0 max-w-full flex-col gap-2 overflow-x-hidden"
    >
      {!editing && activeView === "studio" && !showStartScreen && (
        <header className={cn("flex min-h-9 flex-wrap items-center justify-between gap-2 rounded border px-2 py-1", CAD_THEME.ribbonBg)}>
          {navigation}
        </header>
      )}

      {!showStartScreen && remoteDraftId && (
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

      {!showStartScreen && isApprovalLocked && (
        <div
          data-testid="studio-approval-locked-banner"
          className="rounded-[3px] border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-200"
        >
          این طرح پس از تأیید قفل شده و در حالت فقط‌خواندنی است. برای اعمال تغییر، مدیر باید دکمه «بازگشایی قفل» را بزند.
        </div>
      )}

      {!showStartScreen && convertedOrderInfo && (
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
        <StudioStart tab={startTab} records={savedProjects} loading={loadingProjects}
          change={setStartTab}
          start={startNewEmptyProject} resume={resumeProject} templates={()=>setTemplateDialogOpen(true)} />
      ) : activeView === "nesting" ? (
        <div
          data-testid="studio-preview-nesting-view"
          className="dark [&_button]:rounded-md [&_.rounded-2xl]:rounded-md [&_.rounded-3xl]:rounded-md min-h-[calc(100dvh-5.5rem)] w-full min-w-0 max-w-full space-y-3 overflow-x-hidden rounded-md border border-[#344653] bg-[#142430] p-3 text-slate-100 [color-scheme:dark]"
        >
          <div className="flex flex-wrap items-center gap-3 border-b border-[#354955] pb-3">
            <h1 className="flex items-center gap-2 text-sm font-semibold">
              <Layers className="size-4 text-teal-300" />چیدمان و برش قطعات استودیو
            </h1>
            <span className="min-w-0 flex-1 truncate text-xs text-slate-300 max-sm:hidden">{activeTitle}</span>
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
            <button type="button" data-testid="studio-projects-home" onClick={showProjects}
              className="h-8 border-r border-slate-600 pr-3 text-xs text-slate-300 hover:text-white">پروژه‌ها</button>
          </div>
          {layoutError && <p role="alert" className="text-amber-200">{layoutError}</p>}
          {rowsCount === 0 ? (
            <p role="status" data-testid="nesting-unavailable" className="py-16 text-center text-sm text-slate-300">
              برای چیدمان، ابتدا یک قطعه روی بوم رسم کنید.
            </p>
          ) : <>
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
                disabled={Boolean(conversionProblem)}
                title={conversionProblem ?? undefined}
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

          {nestingResult.summary.totalExcludedPhysicalPieces > 0 && <p className="text-xs text-slate-300">
            {nestingResult.summary.totalExcludedPhysicalPieces} قطعهٔ غیرورقی یا مونتاژی از چیدمان کنار گذاشته شد.
          </p>}
          {compiledPlan.dfm.issues.length > 0 && (
            <details open={blocked} className="rounded-lg border border-amber-500/40 p-3 text-xs leading-6 text-amber-100">
              <summary className="cursor-pointer">کنترل ساخت · {compiledPlan.dfm.issues.length} مورد</summary>
              <ul className="list-inside list-disc">
                {compiledPlan.dfm.issues.map((issue, index) => {
                  const owner = compiledPlan.rows.find(row => row.dfmIssues.includes(issue) ||
                    row.bomItems.some(item => item.partId === issue.anchor.partId));
                  const rowIndex = draft.rows.findIndex(r => r.studioRowId === owner?.studioRowId);
                  return <li key={index} className="break-words">
                    {issue.severity === "BLOCKED" ? "مانع ساخت" : "هشدار"} · {issue.code === "UNVERIFIED_WORKSHOP_STANDARDS"
                      ? "تنظیمات پیش‌فرض کارگاه هنوز کالیبره نشده‌اند." : issue.message}
                    {owner && rowIndex >= 0 && !isApprovalLocked && !convertedOrderInfo &&
                      <button type="button" data-testid="review-edit-row"
                        className="mx-2 rounded-md border border-teal-700 bg-teal-950 px-2 text-teal-100 hover:border-teal-300"
                        onClick={() => {
                          useStudioStore.getState().focusPartForEditing({
                            rowId: owner.studioRowId, faceId: issue.anchor.faceId ?? null, tab: "dfm_revisions",
                          });
                          setRoomMode(false); setAdvanced(true); setActiveView("studio");
                        }}>ویرایش ردیف {rowIndex+1}</button>}
                  </li>;
                })}
              </ul>
            </details>
          )}
          <MachiningReport calibration={calibration} parts={nestingResult.nestableRawParts} projectId={projectId} revision={revision} />
          {blocked || !nestingResult.nestableRawParts.length ? (
            <p role="status" data-testid="nesting-unavailable" className="p-3 text-sm text-amber-200">
              {blocked ? "تا رفع خطاهای ساخت، چیدمان و خروجی CNC در دسترس نیست." : "هنوز قطعهٔ ورقی برای چیدمان ندارید."}
            </p>
          ) : (
          <div className="rounded-lg bg-background p-2">
            <NestingPanel
              parts={stockParts}
              reviewProject={{
                projectId, revision, engineVersion: compiledPlan.engineVersion, planRevision: compiledPlan.revision,
                calibration, minRemainingWebMm: calibration?.web ?? compiledPlan.workshopStandards.minRemainingWebMm,
                warnings: compiledPlan.dfm.issues.map(i => i.message),
              }}
              orderName={activeTitle}
              orderCode={projectId}
              sourceOrderId={convertedOrderInfo?.orderId}
              availableOffcuts={[]}
            />
          </div>
          )}
          </>}
        </div>
      ) : roomMode && editing && !convertedOrderInfo ? (
        <StudioErrorBoundary>
          <RoomWorkspace key={projectId} title={activeTitle} rename={setProjectTitle}
            home={showProjects} nest={handleEnterNesting}
            board={canUseBoard ? ()=>{setAdvanced(false); setRoomMode(false)} : undefined}
            advanced={()=>{setAdvanced(true); setRoomMode(false)}}
            save={()=>void persistCurrentProject({syncRemote:true})}
            status={conflictMessage ?? saveErrorMessage ?? (autosaveStatus==="saving"?"در حال ذخیره":draft===lastAutosavedDraftRef.current?"ذخیره شد":"")}/>
        </StudioErrorBoundary>
      ) : canUseBoard && !advanced ? (
        <StudioErrorBoundary>
          <PanelCanvas room={()=>setRoomMode(true)} key={projectId} title={activeTitle} rename={setProjectTitle}
            initialViewport={boardViewport}
            home={showProjects} advanced={() => { setBoardViewport(undefined); setAdvanced(true); }}
            nest={viewport => { setBoardViewport(viewport); handleEnterNesting(); }}
            save={() => void persistCurrentProject({ syncRemote: true })}
            saving={autosaveStatus === "saving"}
            saved={autosaveStatus === "saved" && draft === lastAutosavedDraftRef.current}
            error={conflictMessage ?? saveErrorMessage}/>
        </StudioErrorBoundary>
      ) : (
        <div inert={isApprovalLocked} data-studio-locked={isApprovalLocked || undefined} className={cn(isApprovalLocked && "pointer-events-none opacity-90 select-none")}>
        <StudioErrorBoundary>
          <DoorFacadeStudio
            projectNavigation={editing ? navigation : undefined}
            projectFileActions={editing ? sampleAction : undefined}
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
              const id = remoteDraftIdRef.current;
              if (!id) return;
              const seq = saveSeqRef.current;
              void loadRemoteFreeEntryDraft(id).then((rec) => {
                if (seq !== saveSeqRef.current || id !== remoteDraftIdRef.current) return;
                if (rec && useStudioStore.getState().draft === draft) openSavedProject(rec);
                else toast.error("پروژه تغییر کرد یا نسخهٔ سرور در دسترس نیست.");
              }).catch(() => toast.error("دریافت نسخهٔ سرور ناموفق بود."));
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
            onOpenStartScreen={showProjects}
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
        projectStart
        onApply={(snapshot, record, dims) => {
          const row = templateStartRow(record, snapshot, dims);
          if (!row) {
            toast.error("این الگو به قطعهٔ موجود نیاز دارد. ابتدا یک پروژه باز کنید.");
            return;
          }
          startNewEmptyProject(record.nameFa, [row]);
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
            {conversionProblem && <p role="alert" className="text-amber-300">{conversionProblem}</p>}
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
                disabled={convertBusy || Boolean(conversionProblem)}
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

const NestingPanel = dynamic(
  () => import("@/components/wood/test-blum/NestingPanel").then(m => ({ default: m.NestingPanel })),
  { loading: () => <p role="status" className="p-4 text-sm text-white">در حال آماده‌سازی چیدمان ورق…</p> },
);
