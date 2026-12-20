"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Expand,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Send,
  Settings,
  Shrink,
  Sparkles,
  Square,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatNumberFa, formatToman } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAgentContextStore } from "./agent-context-store";
import { useStudioAgentChat } from "./use-studio-agent-chat";
import {
  formatVoiceElapsed,
  useStudioVoiceInput,
} from "./use-studio-voice-input";

const POS_STORAGE_KEY = "kardo:studio-agent:pos";
const SIZE_STORAGE_KEY = "kardo:studio-agent:size";
export const VIEWPORT_MARGIN = 12;
export const FAB_FALLBACK_WIDTH = 148;
export const FAB_FALLBACK_HEIGHT = 48;

export type ChatPanelSize = "normal" | "wide" | "full";
export type PanelOpenDirection = "down" | "up";
export type PanelAlignHorizontal = "left" | "right";

export function getPanelDimensions(
  sizeMode: ChatPanelSize,
  viewportWidth: number,
  viewportHeight: number,
): { width: number; height: number } {
  const safeW = Math.max(280, viewportWidth - VIEWPORT_MARGIN * 2);
  const safeH = Math.max(280, viewportHeight - VIEWPORT_MARGIN * 2);
  if (sizeMode === "full") {
    return { width: safeW, height: safeH };
  }
  if (sizeMode === "wide") {
    return {
      width: Math.min(680, safeW),
      height: Math.min(780, Math.round(viewportHeight * 0.9), safeH),
    };
  }
  return {
    width: Math.min(460, safeW),
    height: Math.min(640, Math.round(viewportHeight * 0.85), safeH),
  };
}

export function clampBoxToViewport(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = VIEWPORT_MARGIN,
): { x: number; y: number } {
  const maxX = Math.max(margin, viewportWidth - width - margin);
  const maxY = Math.max(margin, viewportHeight - height - margin);
  return {
    x: Math.max(margin, Math.min(maxX, Math.round(x))),
    y: Math.max(margin, Math.min(maxY, Math.round(y))),
  };
}

export function computeSmartPanelPosition(params: {
  fabX: number;
  fabY: number;
  fabWidth: number;
  fabHeight: number;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}): {
  x: number;
  y: number;
  openDirection: PanelOpenDirection;
  alignHorizontal: PanelAlignHorizontal;
} {
  const {
    fabX,
    fabY,
    fabWidth,
    fabHeight,
    panelWidth,
    panelHeight,
    viewportWidth,
    viewportHeight,
  } = params;
  const fabCenterY = fabY + fabHeight / 2;
  const openDirection: PanelOpenDirection =
    fabCenterY < viewportHeight / 2 ? "down" : "up";
  const desiredY =
    openDirection === "down" ? fabY : fabY + fabHeight - panelHeight;

  const fabCenterX = fabX + fabWidth / 2;
  const alignHorizontal: PanelAlignHorizontal =
    fabCenterX > viewportWidth / 2 ? "right" : "left";
  const desiredX =
    alignHorizontal === "right" ? fabX + fabWidth - panelWidth : fabX;

  const clamped = clampBoxToViewport(
    desiredX,
    desiredY,
    panelWidth,
    panelHeight,
    viewportWidth,
    viewportHeight,
  );
  return {
    x: clamped.x,
    y: clamped.y,
    openDirection,
    alignHorizontal,
  };
}

const DESIGN_PROMPTS = [
  "یه کافی‌بار ارتفاع ۲۰۰۰ عرض ۵۰۰ طول ۹۰۰ میلی‌متر با قوس بالا و ۴ قید، پاخور صفر، کشو گردویی وسط، رگ گیلاس، ال‌ای‌دی داخلی و ۲ کمد پایین طراحی کن",
  "روی پنل پشت کافی‌بار لوور عمودی مثبت و یک برش دایره ۶۰ میلی‌متری هالوژن بگذار",
  "۶ درب شیکر سفید ۴۰×۷۲ و ۲ کشو ۶۰×۱۸ طراحی کن",
  "لینک تأیید کارفرما برای این طرح بساز",
];

const GENERAL_PROMPTS = [
  "آیا امروز قرار دارم؟",
  "سفارش‌های عقب‌افتاده کدام‌ها هستند؟",
  "کسری‌های باز انبار چیا هستند؟",
  "راهنما",
];

export function FloatingStudioAgent() {
  const pathname = usePathname() || "/admin";
  const [open, setOpen] = React.useState(false);
  const [sizeMode, setSizeMode] = React.useState<ChatPanelSize>("normal");
  const [input, setInput] = React.useState("");
  const [briefOpen, setBriefOpen] = React.useState(false);
  const [briefCustomer, setBriefCustomer] = React.useState("");
  const [briefDesign, setBriefDesign] = React.useState("");
  const [briefColor, setBriefColor] = React.useState("");
  const [briefThickness, setBriefThickness] = React.useState("18");
  const [briefDescription, setBriefDescription] = React.useState("");
  const [fabPos, setFabPos] = React.useState<{ x: number; y: number }>({
    x: 20,
    y: 520,
  });
  const [panelPos, setPanelPos] = React.useState<{ x: number; y: number }>({
    x: 20,
    y: 100,
  });
  const [openDirection, setOpenDirection] = React.useState<PanelOpenDirection>("up");
  const [alignHorizontal, setAlignHorizontal] =
    React.useState<PanelAlignHorizontal>("left");
  const [isDragging, setIsDragging] = React.useState(false);

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const suppressNextClickRef = React.useRef(false);
  const dragRef = React.useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    boxW: number;
    boxH: number;
    moved: boolean;
  } | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  const activeDraftId = useAgentContextStore((s) => s.draftId);
  const activeRevision = useAgentContextStore((s) => s.revision);
  const mode = useAgentContextStore((s) => s.mode);
  const selectedRowIds = useAgentContextStore((s) => s.selectedRowIds);

  const {
    status,
    statusLoading,
    messages,
    sending,
    sendMessage,
    stopGeneration,
    clearSession,
  } = useStudioAgentChat(pathname);

  const chatVoice = useStudioVoiceInput({
    draftId: activeDraftId,
    onTranscript: React.useCallback((spokenText: string) => {
      setInput((prev) => {
        const clean = prev.trimEnd();
        return clean ? `${clean} ${spokenText}` : spokenText;
      });
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }, []),
  });

  const briefVoice = useStudioVoiceInput({
    draftId: activeDraftId,
    onTranscript: React.useCallback((spokenText: string) => {
      setBriefDescription((prev) => {
        const clean = prev.trimEnd();
        return clean ? `${clean} ${spokenText}` : spokenText;
      });
    }, []),
  });

  const openPanel = React.useCallback(
    (overrideSizeMode?: ChatPanelSize) => {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const targetSize = overrideSizeMode ?? sizeMode;
      const rect = containerRef.current?.getBoundingClientRect();
      const fabW =
        rect && rect.width > 0 ? Math.round(rect.width) : FAB_FALLBACK_WIDTH;
      const fabH =
        rect && rect.height > 0 ? Math.round(rect.height) : FAB_FALLBACK_HEIGHT;
      const baseFabX = rect && rect.width > 0 ? rect.left : fabPos.x;
      const baseFabY = rect && rect.height > 0 ? rect.top : fabPos.y;
      const clampedFab = clampBoxToViewport(baseFabX, baseFabY, fabW, fabH, vw, vh);
      const { width: panelW, height: panelH } = getPanelDimensions(
        targetSize,
        vw,
        vh,
      );
      const smart = computeSmartPanelPosition({
        fabX: clampedFab.x,
        fabY: clampedFab.y,
        fabWidth: fabW,
        fabHeight: fabH,
        panelWidth: panelW,
        panelHeight: panelH,
        viewportWidth: vw,
        viewportHeight: vh,
      });
      setFabPos(clampedFab);
      setPanelPos({ x: smart.x, y: smart.y });
      setOpenDirection(smart.openDirection);
      setAlignHorizontal(smart.alignHorizontal);
      setOpen(true);
    },
    [fabPos.x, fabPos.y, sizeMode],
  );

  React.useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const fallbackFab = clampBoxToViewport(
        20,
        vh - FAB_FALLBACK_HEIGHT - 20,
        FAB_FALLBACK_WIDTH,
        FAB_FALLBACK_HEIGHT,
        vw,
        vh,
      );
      try {
        const raw = window.localStorage.getItem(POS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            x?: number;
            y?: number;
            left?: number;
            bottom?: number;
          };
          if (typeof parsed.x === "number" && typeof parsed.y === "number") {
            setFabPos(
              clampBoxToViewport(
                parsed.x,
                parsed.y,
                FAB_FALLBACK_WIDTH,
                FAB_FALLBACK_HEIGHT,
                vw,
                vh,
              ),
            );
          } else if (
            typeof parsed.left === "number" &&
            typeof parsed.bottom === "number"
          ) {
            const convertedY = vh - parsed.bottom - FAB_FALLBACK_HEIGHT;
            setFabPos(
              clampBoxToViewport(
                parsed.left,
                convertedY,
                FAB_FALLBACK_WIDTH,
                FAB_FALLBACK_HEIGHT,
                vw,
                vh,
              ),
            );
          } else {
            setFabPos(fallbackFab);
          }
        } else {
          setFabPos(fallbackFab);
        }
        const savedSize = window.localStorage.getItem(SIZE_STORAGE_KEY);
        if (savedSize === "normal" || savedSize === "wide" || savedSize === "full") {
          setSizeMode(savedSize);
        }
      } catch {
        setFabPos(fallbackFab);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  React.useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      setFabPos((prev) =>
        clampBoxToViewport(
          prev.x,
          prev.y,
          FAB_FALLBACK_WIDTH,
          FAB_FALLBACK_HEIGHT,
          vw,
          vh,
        ),
      );
      if (open && sizeMode !== "full") {
        const rect = containerRef.current?.getBoundingClientRect();
        const dims = getPanelDimensions(sizeMode, vw, vh);
        const pw = rect && rect.width > 0 ? Math.round(rect.width) : dims.width;
        const ph = rect && rect.height > 0 ? Math.round(rect.height) : dims.height;
        setPanelPos((prev) => clampBoxToViewport(prev.x, prev.y, pw, ph, vw, vh));
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, sizeMode]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        if (open) {
          setOpen(false);
        } else {
          openPanel();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, openPanel]);

  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const maxHeight = sizeMode === "full" ? 380 : 280;
    el.style.height = "auto";
    const nextHeight = Math.min(maxHeight, Math.max(76, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [input, open, sizeMode]);

  const updateSizeMode = (next: ChatPanelSize) => {
    if (open && next !== "full") {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const rect = containerRef.current?.getBoundingClientRect();
      const prevFallback = getPanelDimensions(sizeMode, vw, vh);
      const prevW =
        sizeMode === "full"
          ? prevFallback.width
          : rect && rect.width > 0
            ? Math.round(rect.width)
            : prevFallback.width;
      const prevH =
        sizeMode === "full"
          ? prevFallback.height
          : rect && rect.height > 0
            ? Math.round(rect.height)
            : prevFallback.height;
      const { width: nextW, height: nextH } = getPanelDimensions(next, vw, vh);

      if (sizeMode === "full") {
        const smart = computeSmartPanelPosition({
          fabX: fabPos.x,
          fabY: fabPos.y,
          fabWidth: FAB_FALLBACK_WIDTH,
          fabHeight: FAB_FALLBACK_HEIGHT,
          panelWidth: nextW,
          panelHeight: nextH,
          viewportWidth: vw,
          viewportHeight: vh,
        });
        setPanelPos({ x: smart.x, y: smart.y });
        setOpenDirection(smart.openDirection);
        setAlignHorizontal(smart.alignHorizontal);
      } else {
        const desiredX =
          alignHorizontal === "right" ? panelPos.x + prevW - nextW : panelPos.x;
        const desiredY =
          openDirection === "up" ? panelPos.y + prevH - nextH : panelPos.y;
        setPanelPos(clampBoxToViewport(desiredX, desiredY, nextW, nextH, vw, vh));
      }
    }
    setSizeMode(next);
    try {
      window.localStorage.setItem(SIZE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const startDrag = (e: React.PointerEvent) => {
    if (open && sizeMode === "full") return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const rect = containerRef.current?.getBoundingClientRect();
    const fallbackDims = open
      ? getPanelDimensions(sizeMode, vw, vh)
      : { width: FAB_FALLBACK_WIDTH, height: FAB_FALLBACK_HEIGHT };
    const boxW =
      rect && rect.width > 0 ? Math.round(rect.width) : fallbackDims.width;
    const boxH =
      rect && rect.height > 0 ? Math.round(rect.height) : fallbackDims.height;
    const currentPos = open ? panelPos : fabPos;

    setIsDragging(true);
    suppressNextClickRef.current = false;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: currentPos.x,
      origY: currentPos.y,
      boxW,
      boxH,
      moved: false,
    };

    let latestFabPos = fabPos;

    const onMove = (mv: PointerEvent) => {
      const d = dragRef.current;
      if (!d?.active) return;
      const dx = mv.clientX - d.startX;
      const dy = mv.clientY - d.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        d.moved = true;
      }
      const curVw = window.innerWidth || 1280;
      const curVh = window.innerHeight || 800;
      const clamped = clampBoxToViewport(
        d.origX + dx,
        d.origY + dy,
        d.boxW,
        d.boxH,
        curVw,
        curVh,
      );
      if (open) {
        setPanelPos(clamped);
        const anchoredFabX =
          alignHorizontal === "right"
            ? clamped.x + d.boxW - FAB_FALLBACK_WIDTH
            : clamped.x;
        const anchoredFabY =
          openDirection === "up"
            ? clamped.y + d.boxH - FAB_FALLBACK_HEIGHT
            : clamped.y;
        latestFabPos = clampBoxToViewport(
          anchoredFabX,
          anchoredFabY,
          FAB_FALLBACK_WIDTH,
          FAB_FALLBACK_HEIGHT,
          curVw,
          curVh,
        );
        setFabPos(latestFabPos);
      } else {
        latestFabPos = clamped;
        setFabPos(clamped);
      }
    };

    const onUp = () => {
      const d = dragRef.current;
      dragRef.current = null;
      setIsDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (d?.moved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
        try {
          window.localStorage.setItem(
            POS_STORAGE_KEY,
            JSON.stringify(latestFabPos),
          );
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || sending) return;
    const text = input;
    setInput("");
    void sendMessage(text);
  };

  const handleSubmitBrief = (e: React.FormEvent) => {
    e.preventDefault();
    if (!briefDescription.trim() || sending) return;
    const lines = ["[PROJECT_BRIEF]"];
    if (briefCustomer.trim()) lines.push(`نام مشتری / پروژه: ${briefCustomer.trim()}`);
    if (briefDesign.trim()) lines.push(`طرح پیشنهادی درب: ${briefDesign.trim()}`);
    if (briefColor.trim()) lines.push(`رنگ / روکش: ${briefColor.trim()}`);
    if (briefThickness.trim()) lines.push(`ضخامت ورق: ${briefThickness.trim()} میلی‌متر`);
    lines.push("شرح پروژه و ابعاد:");
    lines.push(briefDescription.trim());

    setBriefOpen(false);
    setBriefDescription("");
    void sendMessage(lines.join("\n"), { modeOverride: "project_brief" });
  };

  const aiDisabled = !statusLoading && (!status?.enabled || status.provider === "disabled");
  const isDesignMode = mode === "design" || Boolean(activeDraftId);
  const quickPrompts = isDesignMode ? DESIGN_PROMPTS : GENERAL_PROMPTS;

  const isFullSize = open && sizeMode === "full";
  const activePos = open ? panelPos : fabPos;
  const originClass =
    openDirection === "down"
      ? alignHorizontal === "right"
        ? "origin-top-right"
        : "origin-top-left"
      : alignHorizontal === "right"
        ? "origin-bottom-right"
        : "origin-bottom-left";

  return (
    <div
      ref={containerRef}
      dir="rtl"
      data-testid="floating-studio-agent"
      style={
        isFullSize ? undefined : { left: `${activePos.x}px`, top: `${activePos.y}px` }
      }
      className={cn(
        "fixed z-50",
        isFullSize && "inset-3 sm:inset-6",
        !isDragging && !isFullSize && "transition-[left,top] duration-150 ease-out",
      )}
    >
      {!open ? (
        <button
          type="button"
          data-testid="studio-agent-fab"
          onPointerDown={startDrag}
          onClick={() => {
            if (!suppressNextClickRef.current) openPanel();
          }}
          title="دستیار هوشمند کاردو (Ctrl+/)"
          className="group touch-none flex h-12 items-center gap-2 rounded-full border border-sky-400/40 bg-slate-900/95 px-4 text-xs font-semibold text-white shadow-xl backdrop-blur-md transition hover:scale-105 hover:border-sky-400 hover:bg-slate-800"
        >
          <span className="relative flex size-7 items-center justify-center rounded-full bg-sky-500/20 text-sky-300">
            <Sparkles className="size-4" />
            {status?.enabled && (
              <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-emerald-400" />
            )}
          </span>
          <span className="hidden sm:inline">دستیار کاردو</span>
        </button>
      ) : (
        <section
          aria-label="چت‌باکس دستیار طراحی استودیو"
          data-testid="studio-agent-panel"
          data-size-mode={sizeMode}
          data-open-direction={openDirection}
          className={cn(
            "flex flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950/95 text-slate-100 shadow-2xl backdrop-blur-xl transition-all",
            originClass,
            sizeMode === "full"
              ? "h-full w-full"
              : sizeMode === "wide"
                ? "h-[min(780px,90vh,calc(100vh-24px))] w-[min(680px,calc(100vw-24px))]"
                : "h-[min(640px,85vh,calc(100vh-24px))] w-[min(460px,calc(100vw-24px))]",
          )}
        >
          {/* Header (draggable when not full screen) */}
          <header
            onPointerDown={startDrag}
            className={cn(
              "touch-none flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-3 select-none",
              sizeMode !== "full" && "cursor-move",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
                <Bot className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-white">
                  <span className="truncate">دستیار کاردو</span>
                  <span
                    data-testid="studio-agent-mode-badge"
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      isDesignMode
                        ? "bg-violet-500/25 text-violet-200"
                        : "bg-sky-500/20 text-sky-200",
                    )}
                  >
                    {isDesignMode ? "حالت طراحی" : "دستیار عمومی"}
                  </span>
                  {status?.provider && status.provider !== "disabled" && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {status.provider}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-slate-400">
                  {activeDraftId
                    ? `پیش‌نویس فعال (نسخه ${activeRevision ?? 1})${
                        selectedRowIds.length ? ` · ${selectedRowIds.length} ردیف انتخاب‌شده` : ""
                      }`
                    : "پاسخ سریع رایگان + ویس فارسی + طراحی پروژه"}
                </div>
              </div>
            </div>

            <div
              className="flex items-center gap-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <Link
                href="/admin/settings?tab=studio-agent"
                title="تنظیمات کلید AI، تعرفه و MCP"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <Settings className="size-4" />
              </Link>
              <button
                type="button"
                onClick={() => void clearSession()}
                title="پاک‌کردن گفتگو"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                data-testid="studio-agent-wide-btn"
                onClick={() =>
                  updateSizeMode(sizeMode === "wide" ? "normal" : "wide")
                }
                title={sizeMode === "wide" ? "اندازه عادی (۴۶۰×۶۴۰)" : "پنجره پهن (۶۸۰×۷۸۰)"}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {sizeMode === "wide" ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </button>
              <button
                type="button"
                data-testid="studio-agent-full-btn"
                onClick={() =>
                  updateSizeMode(sizeMode === "full" ? "normal" : "full")
                }
                title={sizeMode === "full" ? "خروج از تمام‌صفحه" : "تمام‌صفحه"}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {sizeMode === "full" ? (
                  <Shrink className="size-4" />
                ) : (
                  <Expand className="size-4" />
                )}
              </button>
              <button
                type="button"
                data-testid="studio-agent-close-btn"
                onClick={() => setOpen(false)}
                title="بستن (Ctrl+/)"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          </header>

          {/* Disabled Banner — Quick Answers still work! */}
          {aiDisabled && (
            <div
              data-testid="studio-agent-disabled-banner"
              className="border-b border-amber-500/30 bg-amber-950/50 px-4 py-2 text-xs text-amber-200"
            >
              <p className="font-semibold">
                مدل هوش مصنوعی غیرفعال است ({status?.provider ?? "disabled"}) — سوالات سریع همچنان رایگان پاسخ داده می‌شوند.
              </p>
              <p className="mt-0.5 text-[11px] text-amber-300/90">
                برای فعال‌سازی طراحی هوشمند و سوالات آزاد، از{" "}
                <Link
                  href="/admin/settings?tab=studio-agent"
                  className="underline hover:text-white"
                >
                  تنظیمات کلید API
                </Link>{" "}
                کلید خود را وارد و تست کنید.
              </p>
            </div>
          )}

          {/* Action Toolbar inside panel */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/50 px-4 py-2">
            <button
              type="button"
              data-testid="open-project-brief-btn"
              disabled={aiDisabled || sending}
              onClick={() => setBriefOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-45"
            >
              <FileText className="size-3.5" />
              <span>توضیح پروژه (ثبت ساختاریافته)</span>
            </button>
            <Link
              href="/admin/settings/ai-usage"
              className="text-[11px] text-slate-400 underline hover:text-sky-300"
            >
              جدول هزینه‌ها
            </Link>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="space-y-3.5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-[13px] leading-6 text-slate-300">
                  {isDesignMode
                    ? "مشخصات درب، کشو یا نمای مورد نظر (طرح، رنگ، ضخامت، ابعاد و تعداد) را بنویسید یا با دکمه ویس بفرستید تا پیش‌نویس در استودیو ساخته یا ویرایش شود."
                    : "می‌توانید وضعیت سفارش‌ها، قرارهای ملاقات، موجودی انبار، کسری‌ها، مانده حساب مشتریان و چک‌ها را بپرسید یا با «توضیح پروژه» و دکمه «ویس» سفارش طراحی جدید بسازید."}
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-400">نمونه سوالات و دستورات سریع:</div>
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendMessage(qp)}
                      className="block w-full rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-right text-xs text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800 disabled:opacity-50"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-1",
                    msg.role === "user" ? "items-start" : "items-end",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl px-4 py-3 text-[13.5px] leading-7 whitespace-pre-wrap",
                      msg.role === "user"
                        ? "rounded-tr-sm bg-sky-600 text-white"
                        : msg.isError
                          ? "rounded-tl-sm border border-rose-500/40 bg-rose-950/60 text-rose-200"
                          : "rounded-tl-sm border border-slate-800 bg-slate-900 text-slate-100",
                    )}
                  >
                    {msg.tools && msg.tools.length > 0 && (
                      <div className="mb-2 space-y-1">
                        {msg.tools.map((t, idx) => (
                          <div
                            key={`${t.tool}-${idx}`}
                            className="flex items-center gap-1.5 rounded-md bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-300"
                          >
                            {t.status === "running" ? (
                              <Loader2 className="size-3.5 animate-spin text-sky-400" />
                            ) : (
                              <span
                                className={cn(
                                  "size-2 rounded-full",
                                  t.status === "done" ? "bg-emerald-400" : "bg-rose-400",
                                )}
                              />
                            )}
                            <span>{t.titleFa}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.content || (msg.role === "assistant" && sending ? "در حال پردازش..." : "")}

                    {msg.studioUrl && (
                      <div className="mt-2.5 border-t border-slate-800 pt-2">
                        <Link
                          href={msg.studioUrl}
                          onClick={() => setOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30"
                        >
                          <ExternalLink className="size-3.5" />
                          <span>باز کردن در استودیو</span>
                        </Link>
                      </div>
                    )}
                  </div>

                  {msg.role === "assistant" && msg.meta && (
                    <div
                      data-testid="assistant-answer-meta"
                      title={
                        msg.meta.source === "ai"
                          ? `مدل: ${msg.meta.model ?? "-"} | ورودی: ${msg.meta.inputTokens ?? 0} توکن | خروجی: ${msg.meta.outputTokens ?? 0} توکن`
                          : "پاسخ از موتور سریع داخلی بدون مصرف API"
                      }
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium",
                        msg.meta.source === "quick_answer"
                          ? "border border-emerald-500/30 bg-emerald-950/60 text-emerald-300"
                          : "border border-slate-700 bg-slate-900/90 text-slate-300",
                      )}
                    >
                      {msg.meta.source === "quick_answer" ? (
                        <>
                          <Zap className="size-3 text-emerald-400" />
                          <span>پاسخ سریع (رایگان)</span>
                        </>
                      ) : msg.meta.source === "webhook" ? (
                        <span>وب‌هوک خارجی · {formatToman(msg.meta.costToman ?? 0)}</span>
                      ) : (
                        <span>
                          ✦ هوش مصنوعی · {formatToman(msg.meta.costToman ?? 0)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="space-y-2 border-t border-slate-800 bg-slate-900/90 p-3.5"
          >
            {chatVoice.error && (
              <div
                data-testid="studio-agent-voice-error"
                className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200"
              >
                <span>{chatVoice.error}</span>
                <button
                  type="button"
                  onClick={chatVoice.clearError}
                  className="text-rose-300 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {(chatVoice.recording || chatVoice.transcribing) && (
              <div className="rounded-lg border border-sky-500/40 bg-slate-950/90 px-3 py-2 text-xs text-sky-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {chatVoice.transcribing ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin text-sky-400" />
                        <span>در حال تبدیل صوت به متن...</span>
                      </>
                    ) : (
                      <>
                        <span className="size-2.5 animate-pulse rounded-full bg-rose-500" />
                        <span>در حال ضبط ویس فارسی · {formatVoiceElapsed(chatVoice.elapsedSeconds)}</span>
                      </>
                    )}
                  </span>
                  {chatVoice.interimText && (
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                      {formatNumberFa(chatVoice.interimText.trim().split(/\s+/).filter(Boolean).length)} کلمه
                    </span>
                  )}
                </div>
                {chatVoice.interimText && (
                  <div className="mt-1 max-h-36 overflow-y-auto whitespace-pre-wrap text-slate-300">
                    {chatVoice.interimText}
                  </div>
                )}
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                aiDisabled
                  ? "سوال سریع بپرسید (سفارش، قرار، موجودی، کسری) یا دکمه ویس را بزنید..."
                  : isDesignMode
                    ? "تغییر ابعاد، رنگ، طرح یا اضافه کردن ردیف را بنویسید یا با ویس بگویید..."
                    : "اینجا راحت تایپ کنید یا دکمه ویس را بزنید (سفارش، قرار، موجودی یا طراحی جدید)..."
              }
              className="min-h-[76px] max-h-[380px] w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm leading-6 text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400/40"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {chatVoice.recording ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      data-testid="studio-agent-voice-stop-btn"
                      onClick={chatVoice.stop}
                      className="h-9 gap-1.5 rounded-xl bg-rose-600 px-3 text-xs text-white hover:bg-rose-500"
                    >
                      <Square className="size-3.5" />
                      <span>توقف و تبدیل</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="studio-agent-voice-cancel-btn"
                      onClick={chatVoice.cancel}
                      className="h-9 rounded-xl border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      لغو
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="studio-agent-voice-btn"
                    disabled={chatVoice.transcribing || sending}
                    onClick={() => void chatVoice.start()}
                    title="ارسال پیام صوتی فارسی (ویس)"
                    className="h-9 gap-1.5 rounded-xl border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-sky-500/60 hover:bg-slate-800 hover:text-white disabled:opacity-45"
                  >
                    {chatVoice.transcribing ? (
                      <Loader2 className="size-3.5 animate-spin text-sky-400" />
                    ) : (
                      <Mic className="size-3.5 text-sky-400" />
                    )}
                    <span>ویس</span>
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <span className="hidden text-[11px] text-slate-500 sm:inline">
                  Enter ارسال · Shift+Enter خط جدید
                </span>
                {sending ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={stopGeneration}
                    className="h-9 gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs text-white hover:bg-rose-500"
                  >
                    <Square className="size-3.5" />
                    <span>توقف</span>
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!input.trim()}
                    className="h-9 gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                  >
                    <Send className="size-3.5" />
                    <span>ارسال</span>
                  </Button>
                )}
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Modal: Structured Project Brief (with Voice input & roomy textarea) */}
      <Dialog open={briefOpen} onOpenChange={setBriefOpen}>
        <DialogContent dir="rtl" className="max-w-2xl border-slate-700 bg-slate-950 text-slate-100">
          <DialogHeader>
            <DialogTitle className="text-base text-white">توضیح پروژه و سفارش طراحی</DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              مشخصات پروژه را بنویسید یا با دکمه «ویس» توضیح دهید؛ دستیار طرح و متریال را با کاتالوگ کاردو تطبیق داده و پیش‌نویس دقیق استودیو را می‌سازد.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitBrief} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">نام مشتری / پروژه (اختیاری)</label>
                <Input
                  value={briefCustomer}
                  onChange={(e) => setBriefCustomer(e.target.value)}
                  placeholder="مثلاً آشپزخانه آقای رضایی"
                  className="border-slate-700 bg-slate-900 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">مدل درب پیشنهادی (اختیاری)</label>
                <Input
                  value={briefDesign}
                  onChange={(e) => setBriefDesign(e.target.value)}
                  placeholder="مثلاً شیکر / ابزارخور / ساده"
                  className="border-slate-700 bg-slate-900 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">رنگ / روکش (اختیاری)</label>
                <Input
                  value={briefColor}
                  onChange={(e) => setBriefColor(e.target.value)}
                  placeholder="مثلاً سفید مات RAL 9016"
                  className="border-slate-700 bg-slate-900 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">ضخامت (میلی‌متر)</label>
                <Input
                  value={briefThickness}
                  onChange={(e) => setBriefThickness(e.target.value)}
                  placeholder="18"
                  className="border-slate-700 bg-slate-900 text-sm text-white"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300">
                  توضیح کامل لیست قطعات و ابعاد
                </label>
                {briefVoice.recording ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={briefVoice.stop}
                    className="h-7 gap-1 bg-rose-600 px-2.5 text-[11px] text-white hover:bg-rose-500"
                  >
                    <Square className="size-3" />
                    <span>توقف ({formatVoiceElapsed(briefVoice.elapsedSeconds)})</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={briefVoice.transcribing}
                    onClick={() => void briefVoice.start()}
                    className="h-7 gap-1 border-slate-700 bg-slate-900 px-2.5 text-[11px] text-slate-200 hover:bg-slate-800"
                  >
                    {briefVoice.transcribing ? (
                      <Loader2 className="size-3 animate-spin text-sky-400" />
                    ) : (
                      <Mic className="size-3 text-sky-400" />
                    )}
                    <span>ضبط توضیح پروژه (ویس)</span>
                  </Button>
                )}
              </div>
              {briefVoice.interimText && (
                <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded bg-slate-900 px-2.5 py-1.5 text-[11px] text-sky-200">
                  {briefVoice.interimText}
                </div>
              )}
              <textarea
                rows={6}
                required
                value={briefDescription}
                onChange={(e) => setBriefDescription(e.target.value)}
                placeholder="مثلاً: ۱۰ عدد درب کمد ۴۵×۲۱۰ سانت، ۶ درب کابینت ۴۰×۷۲ سانت، و ۲ نمای کشو ۶۰×۱۸ سانت با رگه عمودی"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm leading-6 text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBriefOpen(false)}
                className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              >
                انصراف
              </Button>
              <Button type="submit" disabled={!briefDescription.trim() || sending} className="bg-sky-600 text-white hover:bg-sky-500">
                ارسال به دستیار طراحی
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
