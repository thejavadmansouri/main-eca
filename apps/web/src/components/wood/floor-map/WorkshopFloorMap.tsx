"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ClipboardList,
  Cpu,
  Drill,
  Hammer,
  Layers,
  Maximize2,
  Minus,
  Paintbrush,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  Scissors,
  Settings,
  Truck,
  Wrench,
  X,
} from "lucide-react";

export interface Station {
  id: string;
  name: string;
  icon: string;
  x: number; // درصد افقی روی نقشه (0 تا 100)
  y: number; // درصد عمودی روی نقشه (0 تا 100)
}

export interface WorkshopOrder {
  id: string;
  customer: string;
  project: string;
  stationId: string;
  pieces: number;
  isActive: boolean;
  status: "on_track" | "waiting" | "delayed";
  material: string;
  operator?: string;
}

interface TransferAnimation {
  id: string;
  orderId: string;
  customer: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  started: boolean;
}

export interface WorkshopFloorMapProps {
  initialStations?: Station[];
  initialOrders?: WorkshopOrder[];
  stationWorkHref?: (order: WorkshopOrder) => string;
  onSaveLayout?: (stations: Station[]) => void;
  onMoveOrder?: (orderId: string, targetStationId: string) => void;
  onOpenKardoAi?: (orderId: string) => void;
  /** سفارشی که در خط ردیابی می‌شود؛ ایستگاه آن با هاله پالسی و بج «در حال کار» برجسته می‌شود */
  activeOrderId?: string | null;
  onActiveOrderChange?: (orderId: string) => void;
  /** تازه‌سازی داده‌های نقشه (سفارش‌ها و ایستگاه‌ها) */
  onRefresh?: () => void | Promise<void>;
  isRefreshing?: boolean;
  className?: string;
}

// چیدمان پیش‌فرض ایستگاه‌های خط (مختصات با چیدمان خودکار محاسبه می‌شود)
export const DEFAULT_STATIONS: Station[] = [
  { id: "cut", name: "برش", icon: "scissors", x: 0, y: 0 },
  { id: "cnc1", name: "سی ان سی ۱", icon: "settings", x: 0, y: 0 },
  { id: "cnc2", name: "سی ان سی ۲", icon: "settings", x: 0, y: 0 },
  { id: "sand", name: "سنباده", icon: "layers", x: 0, y: 0 },
  { id: "pvc", name: "نوار لبه", icon: "boxes", x: 0, y: 0 },
  { id: "color", name: "رنگ", icon: "paintbrush", x: 0, y: 0 },
];

/**
 * تبدیل نام ایستگاه‌ها به نام‌های کوتاه و گویا
 * مثلاً: "برش"، "سی ان سی"، "سنباده"، "نوار لبه"، "رنگ"، "وکیوم"
 */
export function toPersianStationName(nameOrCode: string, id?: string): string {
  const code = (id || "").toLowerCase().trim();
  const raw = (nameOrCode || "").trim();
  const lower = raw.toLowerCase();

  if (code === "cut" || code === "saw" || code === "cutting") return "برش";
  if (code === "cnc1") return "سی ان سی ۱";
  if (code === "cnc2") return "سی ان سی ۲";
  if (code === "cnc") return "سی ان سی";
  if (code === "sand" || code === "sanding") return "سنباده";
  if (code === "pvc" || code === "edge") return "نوار لبه";
  if (code === "color" || code === "paint") return "رنگ";
  if (code === "vacuum") return "وکیوم";
  if (code === "drill") return "سوراخ‌کاری";
  if (code === "miter") return "فارسی‌بر";
  if (code === "assm" || code === "assembly") return "مونتاژ";
  if (code === "qc_pack" || code === "qc" || code === "pack") return "کنترل کیفیت";
  if (code === "load") return "بارگیری";

  if (lower === "cut" || lower === "saw" || raw === "برش (Cut)") return "برش";
  if (lower === "cnc 1" || lower === "cnc1" || raw === "CNC 1") return "سی ان سی ۱";
  if (lower === "cnc 2" || lower === "cnc2" || raw === "CNC 2") return "سی ان سی ۲";
  if (lower === "cnc" || raw.includes("ماشین‌کاری و CNC")) return "سی ان سی";
  if (lower === "sand" || lower === "sanding" || raw === "سنباده (SAND)" || raw.includes("سنباده‌زنی")) return "سنباده";
  if (lower === "pvc" || lower === "edge" || raw === "نوار لبه (PVC)" || raw.includes("لبه‌چسبان")) return "نوار لبه";
  if (lower === "color" || lower === "paint" || raw === "رنگ‌کاری (Color)" || raw.includes("رنگ‌آمیزی")) return "رنگ";
  if (lower === "vacuum" || raw.includes("پرس وکیوم")) return "وکیوم";
  if (lower === "drill" || raw.includes("سوراخکاری الیت")) return "سوراخ‌کاری";
  if (lower === "miter" || raw.includes("فارسی‌بر ۴۵")) return "فارسی‌بر";
  if (lower === "assm" || lower === "assembly" || raw.includes("مونتاژ و یراق")) return "مونتاژ";
  if (lower === "qc_pack" || lower === "qc" || raw.includes("کنترل کیفیت و بسته‌بندی")) return "کنترل کیفیت";
  if (lower === "load" || raw.includes("بارگیری و تحویل")) return "بارگیری";

  return raw.replace(/\s*\([a-zA-Z0-9\s/&_-]+\)/g, "").trim() || raw;
}

const ICON_TO_EMOJI_MAP: Record<string, string> = {
  sparkles: "🪵",
  scissors: "🪚",
  layers: "🎗️",
  wrench: "⚙️",
  crosshair: "🔩",
  cornerupright: "📐",
  palette: "🎨",
  flame: "🛡️",
  boxes: "🧰",
  shieldcheck: "📦",
  truck: "🚚",
  saw: "🪚",
  cut: "🪚",
  edge: "🎗️",
  pvc: "🎗️",
  cnc: "⚙️",
  cnc1: "⚙️",
  cnc2: "⚙️",
  sand: "🪵",
  sanding: "🪵",
  color: "🎨",
  paint: "🎨",
  vacuum: "🛡️",
  drill: "🔩",
  miter: "📐",
  assm: "🧰",
  assembly: "🧰",
  qc_pack: "📦",
  qc: "📦",
  pack: "📦",
  load: "🚚",
};

/**
 * نگاشت سازگاری برای مصرف‌کننده‌های قدیمی‌تر (مانند استودیو Kardo AI).
 * رابط نقشه کارگاه از آیکون‌های خطی استفاده می‌کند.
 */
export function toStationEmoji(iconOrCode?: string, id?: string): string {
  const code = (id || "").toLowerCase().trim();
  const raw = (iconOrCode || "").trim();
  const lower = raw.toLowerCase();

  if (ICON_TO_EMOJI_MAP[lower]) return ICON_TO_EMOJI_MAP[lower];
  if (ICON_TO_EMOJI_MAP[code]) return ICON_TO_EMOJI_MAP[code];

  if (/^[a-zA-Z0-9_\s-]+$/.test(raw)) {
    if (code.includes("cut") || code.includes("saw")) return "🪚";
    if (code.includes("cnc")) return "⚙️";
    if (code.includes("sand")) return "🪵";
    if (code.includes("edge") || code.includes("pvc")) return "🎗️";
    if (code.includes("paint") || code.includes("color")) return "🎨";
    if (code.includes("drill")) return "🔩";
    if (code.includes("miter")) return "📐";
    if (code.includes("vacuum")) return "🛡️";
    if (code.includes("assm")) return "🧰";
    if (code.includes("qc")) return "📦";
    if (code.includes("load")) return "🚚";
    return "🔧";
  }

  return raw || "🔧";
}

type StationIconProps = { className?: string };

const ICON_MAP: Record<string, React.ComponentType<StationIconProps>> = {
  scissors: Scissors,
  cut: Scissors,
  saw: Scissors,
  cutting: Scissors,
  settings: Settings,
  gear: Settings,
  cnc: Settings,
  cnc1: Settings,
  cnc2: Settings,
  drill: Drill,
  ruler: Ruler,
  miter: Ruler,
  layers: Layers,
  sand: Layers,
  sanding: Layers,
  paintbrush: Paintbrush,
  paint: Paintbrush,
  color: Paintbrush,
  hammer: Hammer,
  assm: Hammer,
  assembly: Hammer,
  "clipboard-list": ClipboardList,
  clipboardlist: ClipboardList,
  qc: ClipboardList,
  qc_pack: ClipboardList,
  pack: ClipboardList,
  truck: Truck,
  load: Truck,
  boxes: Boxes,
  pvc: Boxes,
  edge: Boxes,
  wrench: Wrench,
};

/** آیکون خطی و یکدست هر ایستگاه (بدون ایموجی) */
export function getStationIconComponent(iconOrCode?: string, id?: string): React.ComponentType<StationIconProps> {
  const candidates = [(iconOrCode || "").toLowerCase().trim(), (id || "").toLowerCase().trim()];
  for (const key of candidates) {
    if (key && ICON_MAP[key]) return ICON_MAP[key];
  }
  for (const key of candidates) {
    if (!key) continue;
    if (key.includes("cut") || key.includes("saw")) return Scissors;
    if (key.includes("cnc") || key.includes("gear")) return Settings;
    if (key.includes("drill")) return Drill;
    if (key.includes("miter") || key.includes("ruler")) return Ruler;
    if (key.includes("sand") || key.includes("vacuum") || key.includes("layer")) return Layers;
    if (key.includes("pvc") || key.includes("edge") || key.includes("box")) return Boxes;
    if (key.includes("paint") || key.includes("color")) return Paintbrush;
    if (key.includes("assm") || key.includes("hammer") || key.includes("assembly")) return Hammer;
    if (key.includes("qc") || key.includes("pack")) return ClipboardList;
    if (key.includes("load") || key.includes("truck")) return Truck;
  }
  return Wrench;
}

// داده‌های نمونه هماهنگ با ساختار کاردو
export const DEFAULT_ORDERS: WorkshopOrder[] = [
  {
    id: "WOOD-1405-9907",
    customer: "منصوری",
    project: "کابینت آشپزخانه نئوکلاسیک",
    stationId: "cut",
    pieces: 11,
    isActive: true,
    status: "on_track",
    material: "هایگلاس سفید ۱۶ میل",
    operator: "اپراتور برش",
  },
  {
    id: "WOOD-1405-1063",
    customer: "زارع",
    project: "کمد دیواری مدرن",
    stationId: "cut",
    pieces: 24,
    isActive: false,
    status: "waiting",
    material: "ام‌دی‌اف گردویی",
  },
  {
    id: "WOOD-1405-1088",
    customer: "احمدی",
    project: "کابینت نئوکلاسیک",
    stationId: "cnc1",
    pieces: 18,
    isActive: true,
    status: "on_track",
    material: "ام‌دی‌اف خام ممبران",
    operator: "اپراتور سی ان سی",
  },
  {
    id: "WOOD-1405-1092",
    customer: "رضایی",
    project: "تی‌وی وال و جاکفشی",
    stationId: "pvc",
    pieces: 14,
    isActive: true,
    status: "delayed",
    material: "طوسی مات",
    operator: "اپراتور نوار لبه",
  },
  {
    id: "WOOD-1405-1104",
    customer: "کریمی",
    project: "سرویس خواب",
    stationId: "color",
    pieces: 9,
    isActive: true,
    status: "on_track",
    material: "پلی‌اورتان سفید",
    operator: "استادکار رنگ",
  },
];

const STATUS_DOT: Record<WorkshopOrder["status"], string> = {
  on_track: "bg-blue-800",
  waiting: "bg-slate-300",
  delayed: "bg-amber-500",
};

const STATUS_LABEL: Record<WorkshopOrder["status"], string> = {
  on_track: "در حال اجرا",
  waiting: "آماده کار",
  delayed: "تاخیر",
};

const STORAGE_LAYOUT_KEY = "kardo_workshop_floor_stations_layout_v2";

// ابعاد کارت و فاصله‌های چیدمان خودکار روی بوم مجازی
const CARD_W = 208;
const CARD_H = 88;
const GAP_X = 64;
const GAP_Y = 76;
const CANVAS_PAD = 64;

const faNum = (value: number) => value.toLocaleString("fa-IR");

function getCanvasSize(count: number) {
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(Math.max(count, 1) * 1.4))));
  const rows = Math.ceil(Math.max(count, 1) / cols);
  return {
    cols,
    rows,
    width: CANVAS_PAD * 2 + cols * CARD_W + (cols - 1) * GAP_X,
    height: CANVAS_PAD * 2 + rows * CARD_H + (rows - 1) * GAP_Y,
  };
}

/**
 * چیدمان خودکار: ایستگاه‌ها در یک شبکه مارپیچ (Snake) با فاصله ثابت چیده می‌شوند
 * تا هرگز کارت‌ها روی هم نیفتند و مسیر خط تولید منظم و قابل دنبال‌کردن باشد.
 */
export function computeAutoLayout(list: Station[]): Station[] {
  const { cols, width, height } = getCanvasSize(list.length);
  return list.map((station, index) => {
    const row = Math.floor(index / cols);
    const col = index % cols;
    // ردیف‌های فرد از چپ به راست ادامه می‌یابند تا مسیر خط پیوسته بماند
    const colFromRight = row % 2 === 0 ? col : cols - 1 - col;
    const centerX = width - CANVAS_PAD - CARD_W / 2 - colFromRight * (CARD_W + GAP_X);
    const centerY = CANVAS_PAD + CARD_H / 2 + row * (CARD_H + GAP_Y);
    return {
      ...station,
      x: (centerX / width) * 100,
      y: (centerY / height) * 100,
    };
  });
}

/** رندر آیکون خطی ایستگاه بر اساس کد/نام آن */
function StationGlyph({ icon, id, className }: { icon?: string; id?: string; className?: string }) {
  const Icon = getStationIconComponent(icon, id);
  return React.createElement(Icon, { className });
}

function stationStateOf(stationOrders: WorkshopOrder[]): WorkshopOrder["status"] {
  if (stationOrders.some((o) => o.status === "delayed")) return "delayed";
  if (stationOrders.some((o) => o.isActive)) return "on_track";
  return "waiting";
}

export function WorkshopFloorMap({
  initialStations = DEFAULT_STATIONS,
  initialOrders = DEFAULT_ORDERS,
  stationWorkHref,
  onSaveLayout,
  onMoveOrder,
  onOpenKardoAi,
  activeOrderId = null,
  onActiveOrderChange,
  onRefresh,
  isRefreshing = false,
  className = "",
}: WorkshopFloorMapProps) {
  const [stations, setStations] = useState<Station[]>(() => {
    const base = (initialStations.length ? initialStations : DEFAULT_STATIONS).map((s) => ({
      ...s,
      name: toPersianStationName(s.name, s.id),
    }));
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_LAYOUT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length === base.length) {
            const matched = parsed.every((s) =>
              base.some((b) => b.id.toLowerCase() === String(s?.id || "").toLowerCase())
            );
            if (matched) {
              return base.map((b) => {
                const hit = parsed.find((s) => String(s?.id || "").toLowerCase() === b.id.toLowerCase());
                return { ...b, x: Number(hit?.x) || b.x, y: Number(hit?.y) || b.y };
              });
            }
          }
        }
      } catch {}
    }
    return computeAutoLayout(base);
  });

  const [orders, setOrders] = useState<WorkshopOrder[]>(initialOrders);
  const [isEditMode, setIsEditMode] = useState(false);
  const [onlyDelayed, setOnlyDelayed] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [newStationName, setNewStationName] = useState("");
  const [transfers, setTransfers] = useState<TransferAnimation[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const canvasRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const panStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const canvas = useMemo(() => getCanvasSize(stations.length), [stations.length]);

  // همگام‌سازی ایستگاه‌ها در صورت تغییر پراپ (مثلاً آپدیت از دیتابیس)
  useEffect(() => {
    if (isEditMode) return;
    if (!initialStations || initialStations.length === 0) return;
    setStations((prev) => {
      const prevById = new Map(prev.map((s) => [s.id.toLowerCase(), s]));
      const structureChanged =
        prev.length !== initialStations.length ||
        initialStations.some((s) => !prevById.has(s.id.toLowerCase()));

      const next = initialStations.map((st) => {
        const matched = prevById.get(st.id.toLowerCase());
        return {
          ...st,
          name: toPersianStationName(st.name, st.id),
          x: matched?.x ?? st.x,
          y: matched?.y ?? st.y,
        };
      });

      return structureChanged ? computeAutoLayout(next) : next;
    });
  }, [initialStations, isEditMode]);

  // همگام‌سازی سفارشات در صورت تغییر پراپ
  useEffect(() => {
    if (initialOrders) setOrders(initialOrders);
  }, [initialOrders]);

  // تناسب خودکار بوم با اندازه نمایشگر
  const fitToViewport = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const fitted = Math.min((rect.width - 32) / canvas.width, (rect.height - 32) / canvas.height, 1.15);
    setZoom(Math.max(0.35, Number(fitted.toFixed(3))));
    setPan({ x: 0, y: 0 });
  }, [canvas.width, canvas.height]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => fitToViewport());
    const el = viewportRef.current;
    const observer =
      el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fitToViewport()) : null;
    if (el && observer) observer.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [fitToViewport]);

  const visibleOrders = onlyDelayed ? orders.filter((o) => o.status === "delayed") : orders;
  const delayedCount = orders.filter((o) => o.status === "delayed").length;

  // سفارش فعال: ایستگاهی که این سفارش در آن است، به‌عنوان ایستگاه در حال کار برجسته می‌شود
  const trackedOrder = activeOrderId ? orders.find((o) => o.id === activeOrderId) ?? null : null;
  const trackedStationId = trackedOrder?.stationId ?? null;
  const isTrackedStation = (stationId: string) =>
    !!trackedStationId && trackedStationId.toLowerCase() === stationId.toLowerCase();

  // جابه‌جایی ایستگاه‌ها فقط در حالت ویرایش چیدمان
  const handlePointerDown = (e: React.PointerEvent, id: string) => {
    if (!isEditMode) return;
    e.stopPropagation();
    setDraggingId(id);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingId) {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const x = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(4, Math.min(96, ((e.clientY - rect.top) / rect.height) * 100));
      setStations((prev) => prev.map((st) => (st.id === draggingId ? { ...st, x, y } : st)));
      return;
    }
    if (!panStart.current) return;
    setPan({
      x: panStart.current.panX + (e.clientX - panStart.current.x),
      y: panStart.current.panY + (e.clientY - panStart.current.y),
    });
  };

  const handlePointerUp = () => {
    setDraggingId(null);
    panStart.current = null;
  };

  // شروع کشیدن بوم برای جابه‌جایی نمای نقشه (Pan)
  const handleViewportPointerDown = (e: React.PointerEvent) => {
    if (isEditMode) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-floor-card]") || target.closest("[data-floor-control]")) return;
    panStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const toggleEditMode = () => {
    if (isEditMode) {
      try {
        localStorage.setItem(STORAGE_LAYOUT_KEY, JSON.stringify(stations));
      } catch {}
      if (onSaveLayout) onSaveLayout(stations);
    }
    setIsEditMode(!isEditMode);
    setSelectedStationId(null);
  };

  const handleAddStation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStationName.trim()) return;
    const newStation: Station = {
      id: `st-${Date.now()}`,
      name: newStationName.trim(),
      icon: "wrench",
      x: 50,
      y: 50,
    };
    setStations((prev) => computeAutoLayout([...prev, newStation]));
    setNewStationName("");
  };

  const handleDeleteStation = (id: string) => {
    setStations((prev) => computeAutoLayout(prev.filter((st) => st.id !== id)));
    if (selectedStationId === id) setSelectedStationId(null);
  };

  const handleAutoLayout = () => {
    setStations((prev) => computeAutoLayout(prev));
    setPan({ x: 0, y: 0 });
    requestAnimationFrame(() => fitToViewport());
  };

  const handleMoveOrder = (orderId: string, targetStationId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    const fromStation =
      stations.find((s) => s.id === order.stationId) ||
      stations.find((s) => s.id.toLowerCase() === order.stationId.toLowerCase()) ||
      stations[0];
    const toStation =
      stations.find((s) => s.id === targetStationId) ||
      stations.find((s) => s.id.toLowerCase() === targetStationId.toLowerCase());

    const settle = () => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, stationId: targetStationId, isActive: false, status: "on_track" } : o
        )
      );
      if (onMoveOrder) onMoveOrder(orderId, targetStationId);
    };

    if (!fromStation || !toStation) {
      settle();
      return;
    }

    setSelectedStationId(null);

    const animId = `anim-${Date.now()}`;
    setTransfers((prev) => [
      ...prev,
      {
        id: animId,
        orderId: order.id,
        customer: order.customer,
        fromX: fromStation.x,
        fromY: fromStation.y,
        toX: toStation.x,
        toY: toStation.y,
        started: false,
      },
    ]);

    requestAnimationFrame(() => {
      setTimeout(() => {
        setTransfers((prev) => prev.map((t) => (t.id === animId ? { ...t, started: true } : t)));
      }, 30);
    });

    setTimeout(() => {
      settle();
      setTransfers((prev) => prev.filter((t) => t.id !== animId));
    }, 1050);
  };

  const setAsActiveOrder = (orderId: string, stationId: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.stationId === stationId ? { ...o, isActive: o.id === orderId } : o))
    );
  };

  const selectedStation = stations.find((s) => s.id === selectedStationId);
  const stationOrders = orders.filter(
    (o) =>
      o.stationId === selectedStationId ||
      o.stationId.toLowerCase() === (selectedStationId || "").toLowerCase()
  );
  const activeOrder = stationOrders.find((o) => o.isActive);
  const queuedOrders = stationOrders.filter((o) => !o.isActive);

  return (
    <div dir="rtl" className={`w-full space-y-3 font-sans text-slate-800 dark:text-slate-200 ${className}`}>
      {/* نوار وضعیت و کنترل‌ها */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-blue-800 dark:bg-blue-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">نقشه زنده کارگاه</h2>
            {onRefresh && (
              <button
                type="button"
                data-floor-control
                onClick={() => {
                  void onRefresh();
                }}
                disabled={isRefreshing}
                title="تازه‌سازی داده‌های نقشه"
                aria-label="تازه‌سازی داده‌های نقشه و سفارش‌ها"
                className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
          <span className="hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:block" />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            <strong className="font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
              {faNum(orders.length)}
            </strong>{" "}
            سفارش در خط
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            <strong className="font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
              {faNum(stations.length)}
            </strong>{" "}
            ایستگاه فعال
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onActiveOrderChange && (
            <label data-floor-control className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">سفارش فعال</span>
              <select
                value={trackedOrder?.id ?? ""}
                onChange={(event) => onActiveOrderChange(event.target.value)}
                aria-label="انتخاب سفارش فعال برای ردیابی در نقشه"
                className="h-8 max-w-[210px] rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-blue-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="">بدون ردیابی</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.id} · {order.customer}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            data-floor-control
            onClick={() => setOnlyDelayed((v) => !v)}
            aria-pressed={onlyDelayed}
            aria-label={`فیلتر تاخیرها (${faNum(delayedCount)})`}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              onlyDelayed
                ? "border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <span className={`size-1.5 rounded-full ${onlyDelayed ? "bg-amber-500" : "bg-slate-300"}`} />
            {faNum(delayedCount)} تاخیر {onlyDelayed ? "(نمایش همه)" : ""}
          </button>

          <button
            type="button"
            data-floor-control
            onClick={handleAutoLayout}
            title="چیدمان خودکار ایستگاه‌ها"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="size-3.5" />
            <span className="hidden sm:inline">چیدمان خودکار</span>
          </button>

          <button
            type="button"
            data-floor-control
            onClick={toggleEditMode}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              isEditMode
                ? "border-blue-900 bg-blue-900 text-white hover:bg-blue-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            {isEditMode ? "ذخیره چیدمان نقشه" : "ویرایش نقشه و ایستگاه‌ها"}
          </button>
        </div>
      </div>

      {/* فرم افزودن ایستگاه در حالت ویرایش */}
      {isEditMode && (
        <form
          onSubmit={handleAddStation}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            ایستگاه‌ها را با ماوس جابه‌جا کنید یا ایستگاه جدید بسازید:
          </span>
          <input
            type="text"
            value={newStationName}
            onChange={(e) => setNewStationName(e.target.value)}
            placeholder="نام ایستگاه جدید (مثلاً: مونتاژ، بسته‌بندی)..."
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            aria-label="افزودن ایستگاه"
            className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            <Plus className="size-3.5" />
            افزودن ایستگاه
          </button>
        </form>
      )}

      {/* بوم نقشه کارگاه */}
      <div
        ref={viewportRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`relative h-[460px] w-full touch-none select-none overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950 sm:h-[560px] ${
          isEditMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
        }`}
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        {/* ورودی کارگاه */}
        <div className="pointer-events-none absolute left-0 top-1/2 z-10 flex h-20 w-5 -translate-y-1/2 items-center justify-center rounded-r border-y border-r border-slate-300 bg-white text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
          style={{ writingMode: "vertical-rl" }}
        >
          ورودی
        </div>

        <div
          ref={canvasRef}
          className="absolute left-1/2 top-1/2"
          style={{
            width: canvas.width,
            height: canvas.height,
            transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center center",
          }}
        >
          <svg
            className="pointer-events-none absolute inset-0 z-0"
            width={canvas.width}
            height={canvas.height}
            viewBox={`0 0 ${canvas.width} ${canvas.height}`}
            aria-hidden="true"
          >
            <defs>
              <marker id="floor-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M0,0 L7,3.5 L0,7 z" fill="#cbd5e1" />
              </marker>
            </defs>

            {stations.map((station, index) => {
              const next = stations[index + 1];
              if (!next) return null;
              const x1 = (station.x / 100) * canvas.width;
              const y1 = (station.y / 100) * canvas.height;
              const x2 = (next.x / 100) * canvas.width;
              const y2 = (next.y / 100) * canvas.height;
              return (
                <line
                  key={`link-${station.id}-${next.id}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#cbd5e1"
                  strokeWidth={1.5}
                  strokeDasharray="5 5"
                  markerEnd="url(#floor-arrow)"
                />
              );
            })}

            {transfers.map((t) => (
              <line
                key={`transfer-${t.id}`}
                x1={(t.fromX / 100) * canvas.width}
                y1={(t.fromY / 100) * canvas.height}
                x2={(t.toX / 100) * canvas.width}
                y2={(t.toY / 100) * canvas.height}
                stroke="#1e3a8a"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            ))}
          </svg>

          {/* نشانگر انتقال سفارش */}
          {transfers.map((t) => (
            <div
              key={t.id}
              style={{
                left: `${t.started ? t.toX : t.fromX}%`,
                top: `${t.started ? t.toY : t.fromY}%`,
              }}
              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-in-out"
            >
              <div className="flex items-center gap-1.5 rounded-md border border-blue-900 bg-white px-2 py-1 text-[11px] font-medium text-blue-900 shadow-sm dark:bg-slate-900 dark:text-blue-300">
                <span className="size-1.5 rounded-full bg-blue-800 dark:bg-blue-400" />
                {t.customer}
              </div>
            </div>
          ))}

          {/* کارت ایستگاه‌ها */}
          {stations.map((station) => {
            const stOrders = visibleOrders.filter(
              (o) =>
                o.stationId === station.id ||
                o.stationId.toLowerCase() === station.id.toLowerCase()
            );
            const state = stationStateOf(stOrders);
            const isSelected = selectedStationId === station.id;
            const isTracked = isTrackedStation(station.id);

            return (
              <div
                key={station.id}
                data-floor-card
                onPointerDown={(e) => handlePointerDown(e, station.id)}
                onClick={() => !isEditMode && setSelectedStationId(station.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!isEditMode) setSelectedStationId(station.id);
                  }
                }}
                style={{
                  left: `${station.x}%`,
                  top: `${station.y}%`,
                  width: CARD_W,
                  height: CARD_H,
                }}
                className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-white px-3 py-2.5 text-right transition-shadow dark:bg-slate-900 ${
                  isEditMode
                    ? "cursor-grab border-dashed border-slate-400 active:cursor-grabbing"
                    : "cursor-pointer hover:shadow-md"
                } ${
                  isSelected
                    ? "border-blue-900 ring-2 ring-blue-900/20 dark:border-blue-400 dark:ring-blue-400/30"
                    : isTracked
                    ? "border-blue-900 shadow-md dark:border-blue-400"
                    : state === "delayed"
                    ? "border-amber-300 dark:border-amber-700/70"
                    : state === "on_track"
                    ? "border-blue-900/30 dark:border-blue-700/60"
                    : "border-slate-200 dark:border-slate-700"
                }`}
                aria-current={isTracked ? "step" : undefined}
              >
                {isTracked && (
                  <>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-1 animate-pulse rounded-xl border-2 border-blue-800/45 motion-reduce:animate-none dark:border-blue-400/45"
                    />
                    <span className="absolute -top-2.5 right-2 z-10 inline-flex max-w-[190px] items-center gap-1 rounded border border-blue-900 bg-blue-900 px-1.5 py-0.5 text-[9px] font-semibold text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-900">
                      <span
                        aria-hidden="true"
                        className="size-1 shrink-0 animate-pulse rounded-full bg-white motion-reduce:animate-none dark:bg-slate-900"
                      />
                      <span className="truncate">در حال کار · {trackedOrder?.customer}</span>
                    </span>
                  </>
                )}

                {isEditMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteStation(station.id);
                    }}
                    aria-label={`حذف ایستگاه ${station.name}`}
                    className="absolute -left-2 -top-2 z-10 flex size-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                  >
                    <X className="size-3" />
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <StationGlyph
                      icon={station.icon}
                      id={station.id}
                      className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                    />
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {toPersianStationName(station.name, station.id)}
                    </span>
                  </div>
                  <span className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[state]}`} aria-hidden="true" />
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">{faNum(stOrders.length)} سفارش</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      isTracked
                        ? "border-blue-900/30 bg-blue-50 text-blue-900 dark:border-blue-400/40 dark:bg-blue-950/40 dark:text-blue-200"
                        : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {isTracked ? "در حال کار" : STATUS_LABEL[state]}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* کنترل بزرگ‌نمایی و جابه‌جایی */}
        <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1 rounded-md border border-slate-200 bg-white/95 p-0.5 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            data-floor-control
            onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.12).toFixed(2))))}
            aria-label="کوچک‌نمایی نقشه"
            className="flex size-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Minus className="size-3.5" />
          </button>
          <span className="min-w-9 text-center font-mono text-[10px] tabular-nums text-slate-500">
            {faNum(Math.round(zoom * 100))}٪
          </span>
          <button
            type="button"
            data-floor-control
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.12).toFixed(2))))}
            aria-label="بزرگ‌نمایی نقشه"
            className="flex size-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            data-floor-control
            onClick={fitToViewport}
            aria-label="تناسب نقشه با صفحه"
            className="flex size-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>

      {/* راهنمای وضعیت */}
      <div className="flex flex-wrap items-center justify-center gap-5 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-blue-800 dark:bg-blue-500" /> در حال اجرا
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-slate-300" /> آماده کار
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-amber-500" /> تاخیر
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 animate-pulse rounded-full border-2 border-blue-800 motion-reduce:animate-none dark:border-blue-400"
          />{" "}
          سفارش فعال
        </span>
        <span className="text-slate-400 dark:text-slate-500">برای جابه‌جایی نمای نقشه، بوم را بکشید.</span>
      </div>

      {/* پنل جزئیات ایستگاه */}
      {selectedStation && !isEditMode && (
        <div
          onClick={() => setSelectedStationId(null)}
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-5 shadow-xl dark:bg-slate-900"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <StationGlyph
                    icon={selectedStation.icon}
                    id={selectedStation.id}
                    className="size-4 text-slate-600 dark:text-slate-300"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {toPersianStationName(selectedStation.name, selectedStation.id)}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {faNum(stationOrders.length)} سفارش در این ایستگاه
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStationId(null)}
                aria-label="بستن پنل ایستگاه"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4">
              <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="size-1.5 rounded-full bg-blue-800" />
                در حال اجرا روی دستگاه
              </h4>
              {activeOrder ? (
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {activeOrder.customer} — {activeOrder.project}
                    </span>
                    <span className="shrink-0 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                      {faNum(activeOrder.pieces)} قطعه
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {activeOrder.material} • کد: <span className="font-mono">{activeOrder.id}</span>
                  </p>

                  {onOpenKardoAi && (
                    <button
                      type="button"
                      onClick={() => onOpenKardoAi(activeOrder.id)}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Cpu className="size-3.5" />
                      نقشه کار و برش Kardo AI
                    </button>
                  )}

                  {stationWorkHref ? (
                    <a
                      className="mt-2 block rounded-md bg-slate-900 p-2.5 text-center text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                      href={stationWorkHref(activeOrder)}
                    >
                      باز کردن قطعات این ایستگاه
                    </a>
                  ) : (
                    <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                      <label className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        اتمام کار و ارسال به ایستگاه بعدی:
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) handleMoveOrder(activeOrder.id, e.target.value);
                        }}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="" disabled>
                          انتخاب ایستگاه مقصد...
                        </option>
                        {stations
                          .filter((s) => s.id !== selectedStation.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              ارسال به {toPersianStationName(s.name, s.id)}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-500">
                  در حال حاضر سفارشی روی این دستگاه فعال نیست.
                </div>
              )}
            </div>

            <div className="mt-5">
              <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="size-1.5 rounded-full bg-slate-300" />
                لیست صف انتظار ({faNum(queuedOrders.length)})
              </h4>
              {queuedOrders.length > 0 ? (
                <div className="space-y-2">
                  {queuedOrders.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-slate-900 dark:text-white">
                          {order.customer} — {order.project}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {faNum(order.pieces)} قطعه • {order.material}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {stationWorkHref && (
                          <a className="text-[10px] text-slate-600 underline dark:text-slate-300" href={stationWorkHref(order)}>
                            قطعات
                          </a>
                        )}
                        {onOpenKardoAi && (
                          <button
                            type="button"
                            onClick={() => onOpenKardoAi(order.id)}
                            className="rounded border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
                            title="مشاهده نقشه کار و چیدمان برش Kardo AI"
                          >
                            نقشه AI
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAsActiveOrder(order.id, selectedStation.id)}
                          className="shrink-0 rounded bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                        >
                          شروع کار
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">صف انتظار این ایستگاه خالی است.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default WorkshopFloorMap;
