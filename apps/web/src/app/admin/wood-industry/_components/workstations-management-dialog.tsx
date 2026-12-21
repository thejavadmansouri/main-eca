"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock,
  Factory,
  GitBranch,
  HardHat,
  History,
  Layers,
  Package,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  BigActionButton,
  ProdCard,
  ProdEmptyState,
  StatPill,
  StationChip,
} from "@/components/production";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
  apiFetch,
  createWoodWorkstation,
  deleteWoodWorkstation,
  getUsers,
  getWoodWorkstations,
  listCollaborationOperators,
  saveWorkstationTeam,
  updateWoodWorkstation,
} from "@/lib/api";
import { money, toFa } from "@/lib/format";
import type {
  CollaborationOperator,
  CreateWorkstationDto,
  UpdateWorkstationDto,
  User,
  WorkstationRow,
  WorkstationTeamMember,
} from "@/lib/types";
import {
  WorkshopLimitsSettingsPanel,
  resolveStationLimitsFilter,
  type WorkshopLimitsStationFilter,
} from "@/app/admin/settings/workshop-limits-panel";
import { cn } from "@/lib/utils";
import {
  getStationMeta,
  normalizeWorkshopStationCode,
  WORKSHOP_STATION_REGISTRY,
} from "@/lib/workshop-stations";

const PRESET_ICONS = [
  { name: "Scissors", label: "برش", icon: Scissors },
  { name: "Layers", label: "پرس و نوار لبه", icon: Layers },
  { name: "Wrench", label: "ابزار و مونتاژ", icon: Wrench },
  { name: "Sparkles", label: "رنگ و سنباده", icon: Sparkles },
  { name: "Factory", label: "ایستگاه کارگاه", icon: Factory },
  { name: "Package", label: "بسته‌بندی", icon: Package },
  { name: "Truck", label: "بارگیری و نصب", icon: Truck },
  { name: "HardHat", label: "بازرسی", icon: HardHat },
  { name: "ShieldCheck", label: "کنترل کیفیت", icon: ShieldCheck },
];

const PRESET_COLORS = [
  { code: "#007aff", label: "آبی" },
  { code: "#248a3d", label: "سبز" },
  { code: "#7c3aed", label: "بنفش" },
  { code: "#b25000", label: "کهربایی" },
  { code: "#d70015", label: "قرمز" },
  { code: "#0284c7", label: "فیروزه‌ای" },
  { code: "#0d9488", label: "سبز آبی" },
  { code: "#ea580c", label: "نارنجی" },
  { code: "#6e6e73", label: "طوسی" },
];

const ROLE_TITLE_PRESETS = [
  "پاشش رنگ",
  "آستر و بتونه",
  "سنباده",
  "اپراتور وکیوم",
  "چسب وکیوم",
  "پرس روکش",
  "برشکار",
  "اپراتور نوار لبه",
  "اپراتور سی‌ان‌سی",
  "مونتاژکار",
  "کنترل کیفیت و بسته‌بندی",
];

const EMPTY_WORKSTATIONS: WorkstationRow[] = [];
const EMPTY_USERS: User[] = [];
const EMPTY_OPERATORS: CollaborationOperator[] = [];

function getIconComponent(iconName?: string | null) {
  const match = PRESET_ICONS.find((i) => i.name === iconName);
  return match ? match.icon : Factory;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialStation?: WorkstationRow | null;
  initialOrderId?: string | null;
  initialStationCode?: string | null;
  initialTab?: "stations" | "participation";
  onOpenTreeMap?: (orderId?: string | null, stationCode?: string | null) => void;
}

export function WorkstationsManagementDialog({
  open,
  onOpenChange,
  initialStation,
  initialOrderId = null,
  initialStationCode = null,
  onOpenTreeMap,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [isEditing, setIsEditing] = React.useState(false);
  const [editingStation, setEditingStation] = React.useState<WorkstationRow | null>(null);

  // پنل مدیریت تیم پیش‌فرض یک ایستگاه
  const [teamStation, setTeamStation] = React.useState<WorkstationRow | null>(null);
  const [limitsTarget, setLimitsTarget] = React.useState<{
    station: WorkstationRow | null;
    filter: WorkshopLimitsStationFilter | null;
  } | null>(null);
  const [teamDraft, setTeamDraft] = React.useState<WorkstationTeamMember[]>([]);
  const [newTeamUserId, setNewTeamUserId] = React.useState<string>("");
  const [newTeamRole, setNewTeamRole] = React.useState<"LEAD" | "HELPER">("HELPER");
  const [newTeamRoleTitle, setNewTeamRoleTitle] = React.useState<string>("");

  // Form State برای تعریف/ویرایش ایستگاه
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assignedUserId, setAssignedUserId] = React.useState<string>("none");
  const [color, setColor] = React.useState("#007aff");
  const [icon, setIcon] = React.useState("Factory");
  const [capacityMinutesPerDay, setCapacityMinutesPerDay] = React.useState(480);
  const [hourlyRate, setHourlyRate] = React.useState(1200000);
  const [requiresInspection, setRequiresInspection] = React.useState(true);
  const [sortOrder, setSortOrder] = React.useState(0);

  // کوئری‌ها
  const { data: workstations = EMPTY_WORKSTATIONS, isLoading } = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: getWoodWorkstations,
    enabled: open,
  });

  const { data: users = EMPTY_USERS } = useQuery<User[]>({
    queryKey: ["users-list"],
    queryFn: getUsers,
    enabled: open,
  });

  const { data: operators = EMPTY_OPERATORS } = useQuery<CollaborationOperator[]>({
    queryKey: ["collaboration-operators"],
    queryFn: listCollaborationOperators,
    enabled: open,
  });

  const staffList = React.useMemo(() => {
    if (operators.length > 0) {
      return operators.map((op) => ({
        id: op.id,
        fullName: op.fullName || op.username,
        role: op.role,
      }));
    }
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName || u.username,
      role: u.role,
    }));
  }, [operators, users]);

  const missingCanonicalStations = React.useMemo(() => {
    const existing = new Set(
      workstations.map((w) => normalizeWorkshopStationCode(w.code)),
    );
    return WORKSHOP_STATION_REGISTRY.filter((meta) => !existing.has(meta.code));
  }, [workstations]);

  const resetForm = () => {
    setIsEditing(false);
    setEditingStation(null);
    setCode("");
    setName("");
    setDescription("");
    setAssignedUserId("none");
    setColor("#007aff");
    setIcon("Factory");
    setCapacityMinutesPerDay(480);
    setHourlyRate(1200000);
    setRequiresInspection(true);
    setSortOrder((workstations.length + 1) * 10);
  };

  const startCreate = (presetCode?: string) => {
    setTeamStation(null);
    setLimitsTarget(null);
    resetForm();
    if (presetCode) {
      const meta = getStationMeta(presetCode);
      setCode(meta.code);
      setName(meta.nameFa);
      setDescription(meta.helpFa);
      setSortOrder(meta.order * 10);
    }
    setIsEditing(true);
  };

  const startEdit = (st: WorkstationRow) => {
    setTeamStation(null);
    setLimitsTarget(null);
    setEditingStation(st);
    setCode(st.code);
    setName(st.name);
    setDescription(st.description || "");
    setAssignedUserId(st.assignedUserId || "none");
    setColor(st.color || "#007aff");
    setIcon(st.icon || "Factory");
    setCapacityMinutesPerDay(st.capacityMinutesPerDay || 480);
    setHourlyRate(st.hourlyRate || 0);
    setRequiresInspection(st.requiresInspection ?? true);
    setSortOrder(st.sortOrder ?? 0);
    setIsEditing(true);
  };

  const openTeamEditor = (st: WorkstationRow) => {
    setIsEditing(false);
    setEditingStation(null);
    setLimitsTarget(null);
    setTeamStation(st);
    const existing = Array.isArray(st.teamMembers)
      ? st.teamMembers.filter((m) => m.isActive !== false)
      : [];
    if (existing.length > 0) {
      setTeamDraft(
        existing.map((m) => ({
          userId: m.userId,
          fullName: m.fullName,
          roleTitle: m.roleTitle || "",
          role: m.role === "LEAD" ? "LEAD" : "HELPER",
          defaultSharePercent:
            typeof m.defaultSharePercent === "number"
              ? Math.round(m.defaultSharePercent)
              : 0,
          isActive: true,
        })),
      );
    } else if (st.assignedUserId) {
      setTeamDraft([
        {
          userId: st.assignedUserId,
          fullName: st.assignedUserName || "مسئول ایستگاه",
          roleTitle: "",
          role: "LEAD",
          defaultSharePercent: 100,
          isActive: true,
        },
      ]);
    } else {
      setTeamDraft([]);
    }
    setNewTeamUserId("");
    setNewTeamRole(existing.length === 0 && !st.assignedUserId ? "LEAD" : "HELPER");
    setNewTeamRoleTitle("");
  };

  const appliedInitialStationRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      appliedInitialStationRef.current = false;
      return;
    }
    appliedInitialStationRef.current = false;
    if (initialStation) {
      startEdit(initialStation);
    } else {
      resetForm();
      setTeamStation(null);
      setLimitsTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStation]);

  React.useEffect(() => {
    if (!open) {
      appliedInitialStationRef.current = false;
      return;
    }
    if (
      appliedInitialStationRef.current ||
      !initialStationCode ||
      initialStation ||
      workstations.length === 0
    ) {
      return;
    }
    const norm = normalizeWorkshopStationCode(initialStationCode);
    const matched = workstations.find(
      (w) => normalizeWorkshopStationCode(w.code) === norm,
    );
    if (matched) {
      openTeamEditor(matched);
      appliedInitialStationRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStationCode, initialStation, workstations]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
    queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
    queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
  };

  const createMutation = useMutation({
    mutationFn: (dto: CreateWorkstationDto) => createWoodWorkstation(dto),
    onSuccess: () => {
      invalidateAll();
      toast({
        title: "ایستگاه کاری با موفقیت اضافه شد",
        description: `ایستگاه «${name}» در سامانه ثبت و فعال گردید.`,
      });
      setIsEditing(false);
      resetForm();
    },
    onError: (err: Error) => {
      toast({
        title: "خطا در ثبت ایستگاه کاری",
        description: err?.message || "امکان ثبت ایستگاه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateWorkstationDto }) =>
      updateWoodWorkstation(id, dto),
    onSuccess: () => {
      invalidateAll();
      toast({
        title: "ایستگاه کاری بروزرسانی شد",
        description: `تغییرات ایستگاه «${name}» با موفقیت ذخیره شد.`,
      });
      setIsEditing(false);
      resetForm();
    },
    onError: (err: Error) => {
      toast({
        title: "خطا در ویرایش ایستگاه کاری",
        description: err?.message || "امکان ویرایش ایستگاه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const saveTeamMutation = useMutation({
    mutationFn: ({
      stationCode,
      members,
    }: {
      stationCode: string;
      members: WorkstationTeamMember[];
    }) => saveWorkstationTeam(stationCode, members),
    onSuccess: () => {
      invalidateAll();
      toast({
        title: "تیم ایستگاه ذخیره شد",
        description: `اعضا و درصد مشارکت پیش‌فرض ایستگاه «${teamStation?.name}» ثبت گردید.`,
      });
      setTeamStation(null);
    },
    onError: (err: Error) => {
      toast({
        title: "ذخیره تیم ایستگاه ناموفق بود",
        description: err?.message || "خطا در ذخیره اعضای ایستگاه",
        variant: "destructive",
      });
    },
  });

  const syncMachinesMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ syncedCount: number }>("/wood-industry/machines/sync-workstations", {
        method: "POST",
      }),
    onSuccess: (res) => {
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ["machines"] });
      toast({
        title: "همگام‌سازی ایستگاه‌های دستگاه‌ها",
        description:
          res.syncedCount > 0
            ? `${toFa(res.syncedCount)} ایستگاه مستقل برای دستگاه‌های تولیدی اضافه شد.`
            : "همهٔ دستگاه‌های تولیدی دارای ایستگاه کاری مستقل هستند.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "خطا",
        description: err?.message ?? "همگام‌سازی ناموفق بود",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWoodWorkstation(id),
    onSuccess: () => {
      invalidateAll();
      toast({
        title: "ایستگاه غیرفعال شد",
        description: "ایستگاه کاری از صف تولید حذف گردید.",
      });
    },
    onError: (err: Error) => {
      toast({
        title: "خطا در حذف ایستگاه",
        description: err?.message || "امکان غیرفعال‌سازی وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast({ title: "نام ایستگاه الزامی است", variant: "destructive" });
      return;
    }

    const generatedCode =
      code.trim().toUpperCase() ||
      `ST_${Date.now().toString(36).toUpperCase()}`;

    const payload = {
      code: generatedCode,
      name: name.trim(),
      description: description.trim() || undefined,
      assignedUserId: assignedUserId !== "none" ? assignedUserId : null,
      color,
      icon,
      capacityMinutesPerDay: Number(capacityMinutesPerDay) || 480,
      hourlyRate: Number(hourlyRate) || 0,
      requiresInspection,
      sortOrder: Number(sortOrder) || 0,
    };

    if (editingStation) {
      const { code: _omitCode, ...updateDto } = payload;
      updateMutation.mutate({ id: editingStation.id, dto: updateDto });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleAddTeamMember = () => {
    if (!newTeamUserId) return;
    if (teamDraft.some((m) => m.userId === newTeamUserId)) {
      toast({ title: "این فرد قبلاً در تیم این ایستگاه وجود دارد" });
      return;
    }
    const person = staffList.find((s) => s.id === newTeamUserId);
    if (!person) return;
    const nextList: WorkstationTeamMember[] = [
      ...teamDraft,
      {
        userId: person.id,
        fullName: person.fullName,
        role: newTeamRole,
        roleTitle: newTeamRoleTitle.trim() || undefined,
        defaultSharePercent: 0,
        isActive: true,
      },
    ];
    const base = Math.floor(100 / nextList.length);
    const rem = 100 - base * nextList.length;
    setTeamDraft(
      nextList.map((m, idx) => ({
        ...m,
        defaultSharePercent: base + (idx < rem ? 1 : 0),
      })),
    );
    setNewTeamUserId("");
    setNewTeamRoleTitle("");
  };

  const handleEqualSplitTeam = () => {
    if (teamDraft.length === 0) return;
    const base = Math.floor(100 / teamDraft.length);
    const rem = 100 - base * teamDraft.length;
    setTeamDraft((prev) =>
      prev.map((m, idx) => ({
        ...m,
        defaultSharePercent: base + (idx < rem ? 1 : 0),
      })),
    );
  };

  const teamDraftSum = teamDraft.reduce(
    (acc, m) => acc + (Number(m.defaultSharePercent) || 0),
    0,
  );

  const handleGoToTreeMap = () => {
    onOpenTreeMap?.(initialOrderId, initialStationCode);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex h-[92dvh] max-h-[92dvh] w-[96vw] flex-col overflow-hidden rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-0 text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#000000] dark:text-[#f5f5f7] sm:max-w-6xl"
      >
        <DialogHeader className="shrink-0 border-b border-black/[0.08] bg-white p-4 dark:border-white/[0.12] dark:bg-[#1c1c1e] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BigActionButton
                variant="secondary"
                onClick={() => onOpenChange(false)}
              >
                <ArrowRight className="size-4" />
                بازگشت به کارگاه
              </BigActionButton>
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff]">
                  <Factory className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-[18px] font-bold text-[#1d1d1f] dark:text-white">
                    مدیریت ایستگاه‌ها و تیم پیش‌فرض کارگاه
                  </DialogTitle>
                  <DialogDescription className="mt-0.5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    تعریف ایستگاه‌های کارگاه و معرفی افراد ثابت هر ایستگاه (پرس روکش، وکیوم، رنگ، برش، سی‌ان‌سی و...)
                  </DialogDescription>
                </div>
              </div>
            </div>

            {!isEditing && !teamStation && !limitsTarget && (
              <div className="flex flex-wrap items-center gap-2">
                <BigActionButton
                  variant="secondary"
                  data-testid="workstations-all-limits-btn"
                  onClick={() => setLimitsTarget({ station: null, filter: null })}
                >
                  <Sliders className="size-4" />
                  محدودیت‌های دستگاه‌ها
                </BigActionButton>
                <BigActionButton
                  variant="secondary"
                  disabled={syncMachinesMutation.isPending}
                  onClick={() => syncMachinesMutation.mutate()}
                >
                  <RefreshCw
                    className={cn(
                      "size-4",
                      syncMachinesMutation.isPending && "animate-spin",
                    )}
                  />
                  همگام‌سازی دستگاه‌ها
                </BigActionButton>
                <BigActionButton
                  variant="primary"
                  onClick={() => startCreate()}
                >
                  <Plus className="size-4" />
                  ایستگاه جدید
                </BigActionButton>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* راهنمای ارجاع تنظیم مشارکت سفارش به نقشه زنده */}
          <ProdCard
            padding="md"
            className="flex flex-col gap-3 border-[#007aff]/25 bg-white dark:bg-[#1c1c1e] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff]">
                <GitBranch className="size-5" />
              </div>
              <div>
                <div className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                  تنظیم سهم و همکاران هر سفارش در نقشه زنده انجام می‌شود
                </div>
                <p className="mt-0.5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  اینجا تیم ثابت هر ایستگاه را تعریف می‌کنید؛ برای تغییر درصد مشارکت روی یک سفارش خاص، در نقشه زنده روی ایستگاه بزنید.
                </p>
              </div>
            </div>
            <BigActionButton
              variant="primary"
              onClick={handleGoToTreeMap}
              className="shrink-0"
            >
              <GitBranch className="size-4" />
              تنظیم مشارکت سفارش در نقشه زنده
            </BigActionButton>
          </ProdCard>

          {limitsTarget ? (
            /* ═══════════ پنل محدودیت‌ها و دستگاه‌های ایستگاه ═══════════ */
            <ProdCard padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-3 dark:border-white/[0.12]">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff]">
                    <Sliders className="size-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                        {limitsTarget.station
                          ? `محدودیت‌ها و دستگاه‌های ایستگاه: ${limitsTarget.station.name}`
                          : "محدودیت‌های کارگاه و دستگاه‌ها"}
                      </h4>
                      {limitsTarget.station && (
                        <StationChip code={limitsTarget.station.code} size="sm" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      ابعاد میزکار، چند دستگاه هم‌زمان، اضافه‌سایز و قوانین کنترل فنی این ایستگاه
                    </p>
                  </div>
                </div>
                <BigActionButton
                  variant="secondary"
                  onClick={() => setLimitsTarget(null)}
                >
                  <X className="size-4" />
                  بازگشت به لیست ایستگاه‌ها
                </BigActionButton>
              </div>
              <WorkshopLimitsSettingsPanel
                compact
                stationFilter={limitsTarget.filter}
              />
            </ProdCard>
          ) : teamStation ? (
            /* ═══════════ پنل تنظیم تیم پیش‌فرض یک ایستگاه ═══════════ */
            <ProdCard padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-3 dark:border-white/[0.12]">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#7c3aed]/10 text-[#6d28d9] dark:text-[#c4b5fd]">
                    <Users className="size-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                        تیم و نیروهای ایستگاه: {teamStation.name}
                      </h4>
                      <StationChip code={teamStation.code} size="sm" />
                    </div>
                    <p className="mt-0.5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      می‌توانید چند نفر را با نقش و سهم پیش‌فرض برای این ایستگاه تعریف کنید.
                    </p>
                  </div>
                </div>
                <BigActionButton
                  variant="secondary"
                  onClick={() => setTeamStation(null)}
                >
                  <X className="size-4" />
                  بازگشت به لیست ایستگاه‌ها
                </BigActionButton>
              </div>

              {/* فرم افزودن عضو جدید به تیم ایستگاه */}
              <div className="space-y-3 rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <Label className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                  افزودن نیرو به تیم این ایستگاه
                </Label>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[1.4fr_0.8fr_1.2fr_auto]">
                  <select
                    aria-label="انتخاب پرسنل برای تیم ایستگاه"
                    value={newTeamUserId}
                    onChange={(e) => setNewTeamUserId(e.target.value)}
                    className="h-11 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                  >
                    <option value="">انتخاب فرد از پرسنل کارگاه...</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="سطح نقش در ایستگاه"
                    value={newTeamRole}
                    onChange={(e) => setNewTeamRole(e.target.value as "LEAD" | "HELPER")}
                    className="h-11 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-semibold text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                  >
                    <option value="LEAD">سرپرست</option>
                    <option value="HELPER">همکار</option>
                  </select>

                  <Input
                    placeholder="تخصص (مثلاً پاشش رنگ، سنباده، پرس روکش)"
                    value={newTeamRoleTitle}
                    onChange={(e) => setNewTeamRoleTitle(e.target.value)}
                    className="h-11 rounded-[12px] bg-white text-[13px] dark:bg-[#1c1c1e]"
                  />

                  <BigActionButton
                    variant="primary"
                    disabled={!newTeamUserId}
                    onClick={handleAddTeamMember}
                  >
                    <UserPlus className="size-4" />
                    افزودن به تیم
                  </BigActionButton>
                </div>

                {/* چیپ‌های آماده نقش‌های کارگاهی */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    نقش‌های آماده:
                  </span>
                  {ROLE_TITLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewTeamRoleTitle(preset)}
                      className={cn(
                        "min-h-[44px] rounded-[12px] border px-3 text-[13px] font-medium transition-colors",
                        newTeamRoleTitle === preset
                          ? "border-[#007aff] bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff]"
                          : "border-black/[0.1] bg-white text-[#1d1d1f] hover:bg-black/[0.04] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-white",
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* فهرست اعضای فعلی تیم ایستگاه */}
              {teamDraft.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-black/[0.14] p-6 text-center text-[13px] text-[#6e6e73] dark:border-white/[0.16] dark:text-[#a1a1a6]">
                  هنوز فردی برای تیم این ایستگاه انتخاب نشده است. از کادر بالا پرسنل را اضافه کنید.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {teamDraft.map((member, idx) => (
                    <div
                      key={member.userId}
                      className="rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                            {member.fullName}
                          </span>
                          <select
                            aria-label={`نقش ${member.fullName}`}
                            value={member.role || "HELPER"}
                            onChange={(e) => {
                              const role = e.target.value as "LEAD" | "HELPER";
                              setTeamDraft((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, role } : m)),
                              );
                            }}
                            className="h-11 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-semibold dark:border-white/[0.14] dark:bg-[#1c1c1e]"
                          >
                            <option value="LEAD">سرپرست</option>
                            <option value="HELPER">همکار</option>
                          </select>
                          <Input
                            placeholder="عنوان نقش (مثل پاشش رنگ)"
                            value={member.roleTitle || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTeamDraft((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, roleTitle: val } : m)),
                              );
                            }}
                            className="h-11 w-48 rounded-[12px] bg-white text-[13px] dark:bg-[#1c1c1e]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setTeamDraft((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#d70015]/20 bg-[#d70015]/10 text-[#d70015] transition-colors hover:bg-[#d70015]/20"
                          title="حذف از تیم"
                          aria-label={`حذف ${member.fullName} از تیم`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center gap-3">
                        <span className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          سهم پیش‌فرض:
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          aria-label={`سهم پیش‌فرض ${member.fullName}`}
                          value={Number(member.defaultSharePercent) || 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setTeamDraft((prev) =>
                              prev.map((m, i) =>
                                i === idx ? { ...m, defaultSharePercent: val } : m,
                              ),
                            );
                          }}
                          className="h-2 flex-1 accent-[#007aff]"
                        />
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={Number(member.defaultSharePercent) || 0}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setTeamDraft((prev) =>
                              prev.map((m, i) =>
                                i === idx ? { ...m, defaultSharePercent: val } : m,
                              ),
                            );
                          }}
                          className="h-11 w-20 rounded-[12px] bg-white text-center font-mono text-[13px] font-bold dark:bg-[#1c1c1e]"
                        />
                        <span className="text-[13px] font-bold text-[#6e6e73]">٪</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* فوتر ذخیره تیم ایستگاه */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] pt-3 dark:border-white/[0.12]">
                <StatPill
                  label="مجموع سهم پیش‌فرض تیم"
                  value={`${toFa(teamDraftSum)}٪`}
                  tone={
                    teamDraft.length === 0 || Math.abs(teamDraftSum - 100) <= 0.5
                      ? "success"
                      : "warning"
                  }
                />
                <div className="flex flex-wrap items-center gap-2">
                  <BigActionButton
                    variant="secondary"
                    onClick={handleEqualSplitTeam}
                    disabled={teamDraft.length === 0}
                  >
                    توزیع مساوی
                  </BigActionButton>
                  <BigActionButton
                    variant="success"
                    disabled={saveTeamMutation.isPending}
                    onClick={() =>
                      saveTeamMutation.mutate({
                        stationCode: teamStation.code,
                        members: teamDraft,
                      })
                    }
                  >
                    {saveTeamMutation.isPending && (
                      <RefreshCw className="size-4 animate-spin" />
                    )}
                    ذخیره تیم ایستگاه
                  </BigActionButton>
                </div>
              </div>
            </ProdCard>
          ) : isEditing ? (
            /* ═══════════ فرم افزودن / ویرایش ایستگاه کاری ═══════════ */
            <form onSubmit={handleSubmit} className="space-y-4">
              <ProdCard padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] pb-3 dark:border-white/[0.12]">
                  <h4 className="flex items-center gap-2 text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                    <Pencil className="size-4 text-[#007aff]" />
                    {editingStation
                      ? `ویرایش ایستگاه: ${editingStation.name}`
                      : "ساخت ایستگاه کاری جدید"}
                  </h4>
                  {editingStation ? (
                    <StationChip code={editingStation.code} size="sm" />
                  ) : (
                    <span className="rounded-[12px] bg-[#007aff]/10 px-3 py-1 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                      ایستگاه جدید
                    </span>
                  )}
                </div>

                {/* انتخاب سریع از ۱۵ ایستگاه استاندارد کارگاه */}
                {!editingStation && (
                  <div className="space-y-2 rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                    <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                      انتخاب سریع از ایستگاه‌های استاندارد کارگاه (۱۵ ایستگاه):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {WORKSHOP_STATION_REGISTRY.map((meta) => {
                        const selected =
                          normalizeWorkshopStationCode(code) === meta.code;
                        return (
                          <button
                            key={meta.code}
                            type="button"
                            onClick={() => {
                              setCode(meta.code);
                              setName(meta.nameFa);
                              setDescription(meta.helpFa);
                              setSortOrder(meta.order * 10);
                            }}
                            className={cn(
                              "min-h-[44px] rounded-[12px] border px-2.5 py-1.5 transition-colors",
                              selected
                                ? "border-[#007aff] bg-[#007aff]/10 ring-2 ring-[#007aff]/20"
                                : "border-black/[0.08] bg-white hover:border-[#007aff]/40 dark:border-white/[0.12] dark:bg-[#1c1c1e]",
                            )}
                          >
                            <StationChip code={meta.code} size="sm" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      نام کامل ایستگاه کاری
                    </Label>
                    <Input
                      placeholder="مثال: پرس روکش، اتاق رنگ، پرس وکیوم، برش ورق"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-11 rounded-[12px] text-[13px] font-medium"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      سرپرست یا مسئول اصلی ایستگاه
                    </Label>
                    <Select value={assignedUserId} onValueChange={setAssignedUserId}>
                      <SelectTrigger className="h-11 rounded-[12px] text-[13px]">
                        <SelectValue placeholder="انتخاب پرسنل مسئول..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">عمومی (بدون فرد اختصاصی)</SelectItem>
                        {users.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.fullName || u.username}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      برای معرفی تیم چندنفره، پس از ذخیره از دکمه «تنظیم تیم پیش‌فرض» استفاده کنید.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      ظرفیت استاندارد روزانه (دقیقه)
                    </Label>
                    <Input
                      type="number"
                      value={capacityMinutesPerDay}
                      onChange={(e) => setCapacityMinutesPerDay(Number(e.target.value))}
                      className="h-11 rounded-[12px] font-mono text-[13px]"
                    />
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      معادل {toFa((capacityMinutesPerDay / 60).toFixed(1))} ساعت کار در روز
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      نرخ کارمزدی ساعتی (ریال)
                    </Label>
                    <Input
                      type="number"
                      value={hourlyRate}
                      onChange={(e) => setHourlyRate(Number(e.target.value))}
                      className="h-11 rounded-[12px] font-mono text-[13px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      ترتیب نمایش در خط تولید
                    </Label>
                    <Input
                      type="number"
                      value={sortOrder}
                      onChange={(e) => setSortOrder(Number(e.target.value))}
                      className="h-11 rounded-[12px] font-mono text-[13px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">
                      توضیح کوتاه برای اپراتورها
                    </Label>
                    <Input
                      placeholder="مثال: پیش از شروع، لبه قطعه بررسی شود"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="h-11 rounded-[12px] text-[13px]"
                    />
                  </div>
                </div>

                {/* انتخاب رنگ و آیکون */}
                <div className="grid grid-cols-1 gap-4 border-t border-black/[0.08] pt-3 dark:border-white/[0.12] md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <Palette className="size-4 text-[#007aff]" />
                      رنگ شناسه ایستگاه
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => setColor(c.code)}
                          className={cn(
                            "h-11 w-11 rounded-[12px] border-2 transition-transform",
                            color === c.code
                              ? "scale-105 ring-2 ring-[#007aff] ring-offset-2"
                              : "opacity-85 hover:opacity-100",
                          )}
                          style={{
                            backgroundColor: c.code,
                            borderColor: color === c.code ? "#ffffff" : "transparent",
                          }}
                          title={c.label}
                          aria-label={`رنگ ${c.label}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-[13px] font-semibold">نماد ایستگاه</Label>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_ICONS.map((item) => {
                        const IconComp = item.icon;
                        const isSelected = icon === item.name;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => setIcon(item.name)}
                            className={cn(
                              "flex h-11 w-11 items-center justify-center rounded-[12px] border transition-colors",
                              isSelected
                                ? "border-[#007aff] bg-[#007aff] text-white"
                                : "border-black/[0.1] bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white",
                            )}
                            title={item.label}
                            aria-label={`نماد ${item.label}`}
                          >
                            <IconComp className="size-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* سوئیچ بازرسی کیفی الزامی */}
                <div className="flex min-h-[56px] items-center justify-between gap-3 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-[#248a3d]" />
                      <span className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                        الزام به بررسی کیفیت هنگام تحویل قطعه
                      </span>
                    </div>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      اپراتور هنگام دریافت قطعه، سلامت مرحله قبل را تأیید می‌کند.
                    </p>
                  </div>
                  <Switch
                    checked={requiresInspection}
                    onCheckedChange={setRequiresInspection}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-black/[0.08] pt-3 dark:border-white/[0.12]">
                  <BigActionButton variant="secondary" onClick={resetForm}>
                    انصراف
                  </BigActionButton>
                  <BigActionButton
                    type="submit"
                    variant="primary"
                    disabled={createMutation.isPending || updateMutation.isPending}
                  >
                    {(createMutation.isPending || updateMutation.isPending) && (
                      <RefreshCw className="size-4 animate-spin" />
                    )}
                    {editingStation ? "ذخیره تغییرات ایستگاه" : "ثبت و فعال‌سازی ایستگاه"}
                  </BigActionButton>
                </div>
              </ProdCard>
            </form>
          ) : (
            /* ═══════════ فهرست ایستگاه‌های کارگاه و افزودن ایستگاه‌های استاندارد ═══════════ */
            <div className="space-y-4">
              {missingCanonicalStations.length > 0 && (
                <ProdCard padding="md" className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                        ایستگاه‌های استاندارد آماده افزودن ({toFa(missingCanonicalStations.length)} ایستگاه)
                      </h4>
                      <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        برای افزودن هر کدام از ایستگاه‌های استاندارد کارگاه کافی است روی آن بزنید.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {missingCanonicalStations.map((meta) => (
                      <button
                        key={meta.code}
                        type="button"
                        onClick={() => startCreate(meta.code)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-dashed border-black/[0.15] bg-[#f5f5f7] px-3 py-1.5 text-[13px] font-medium text-[#1d1d1f] transition-colors hover:border-[#007aff] hover:bg-[#007aff]/[0.06] dark:border-white/[0.18] dark:bg-[#2c2c2e] dark:text-white"
                      >
                        <Plus className="size-4 text-[#007aff]" />
                        <StationChip code={meta.code} size="sm" />
                      </button>
                    ))}
                  </div>
                </ProdCard>
              )}

              {workstations.length === 0 && !isLoading ? (
                <ProdEmptyState
                  title="هنوز ایستگاه کاری فعالی تعریف نشده است"
                  description="با زدن دکمه «ایستگاه جدید» یا انتخاب یکی از ایستگاه‌های استاندارد بالا، خط تولید کارگاه را بسازید."
                  action={
                    <BigActionButton variant="primary" onClick={() => startCreate()}>
                      <Plus className="size-4" />
                      ساخت اولین ایستگاه
                    </BigActionButton>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {workstations.map((st) => {
                    const IconComp = getIconComponent(st.icon);
                    const isAssigned = !!st.assignedUserName;
                    const team = Array.isArray(st.teamMembers)
                      ? st.teamMembers.filter((m) => m.isActive !== false)
                      : [];
                    const canonicalMeta = getStationMeta(st.code);
                    const normalizedStationCode =
                      normalizeWorkshopStationCode(st.code) || st.code;
                    const stationLimitsFilter =
                      resolveStationLimitsFilter(normalizedStationCode);

                    return (
                      <ProdCard
                        key={st.id}
                        padding="md"
                        className={cn(
                          "relative flex flex-col justify-between gap-3 overflow-hidden",
                          !st.isActive && "opacity-65",
                        )}
                      >
                        <div
                          className="absolute left-0 right-0 top-0 h-1"
                          style={{ backgroundColor: st.color || "#007aff" }}
                        />

                        <div className="flex items-start justify-between gap-2 pt-1">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <div
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                              style={{
                                backgroundColor: `${st.color || "#007aff"}18`,
                                color: st.color || "#007aff",
                              }}
                            >
                              <IconComp className="size-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                                  {st.name}
                                </span>
                                <StationChip code={st.code} short size="sm" />
                                {st.isDedicatedMachineStation && (
                                  <span className="rounded-[10px] border border-[#248a3d]/25 bg-[#248a3d]/10 px-2 py-0.5 text-[12px] font-medium text-[#1d7232] dark:text-[#4cd964]">
                                    ایستگاه دستگاه
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                <UserCheck className="size-3.5" />
                                <span>{isAssigned ? st.assignedUserName : "عمومی"}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(st)}
                              className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] text-[#1d1d1f] transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white"
                              title="ویرایش ایستگاه"
                              aria-label={`ویرایش ایستگاه ${st.name}`}
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`آیا از غیرفعال‌سازی ایستگاه «${st.name}» اطمینان دارید؟`)) {
                                  deleteMutation.mutate(st.id);
                                }
                              }}
                              className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] text-[#d70015] transition-colors hover:bg-[#d70015]/10 dark:border-white/[0.12] dark:bg-[#2c2c2e]"
                              title="حذف / غیرفعال‌سازی"
                              aria-label={`غیرفعال‌سازی ایستگاه ${st.name}`}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>

                        {/* بخش نمایش تیم پیش‌فرض ایستگاه */}
                        <div className="space-y-2.5 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                              <Users className="size-4 text-[#007aff]" />
                              تیم پیش‌فرض ({toFa(team.length)} نفر)
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {stationLimitsFilter && (
                                <BigActionButton
                                  variant="secondary"
                                  data-testid={`station-limits-btn-${normalizedStationCode}`}
                                  onClick={() =>
                                    setLimitsTarget({
                                      station: st,
                                      filter: stationLimitsFilter,
                                    })
                                  }
                                  className="px-2.5"
                                >
                                  <Sliders className="size-4 text-[#007aff]" />
                                  محدودیت و دستگاه‌ها
                                </BigActionButton>
                              )}
                              <BigActionButton
                                variant="secondary"
                                onClick={() => openTeamEditor(st)}
                                className="px-3"
                              >
                                <UserPlus className="size-4 text-[#007aff]" />
                                تنظیم تیم
                              </BigActionButton>
                            </div>
                          </div>
                          {team.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {team.map((m) => (
                                <span
                                  key={m.userId}
                                  className="inline-flex items-center gap-1 rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-1 text-[12px] font-medium text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-white"
                                >
                                  <span className="font-semibold">{m.fullName}</span>
                                  {m.roleTitle && (
                                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                      ({m.roleTitle})
                                    </span>
                                  )}
                                  {m.defaultSharePercent != null && (
                                    <span className="font-mono font-bold text-[#007aff]">
                                      {toFa(m.defaultSharePercent)}٪
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              هنوز تیم چندنفره تعریف نشده است.
                            </p>
                          )}
                        </div>

                        <p className="line-clamp-2 text-[12px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
                          {st.description || canonicalMeta.helpFa}
                        </p>

                        <div className="grid grid-cols-2 gap-2 rounded-[12px] border border-black/[0.06] bg-[#f5f5f7] p-2.5 text-[12px] dark:border-white/[0.08] dark:bg-[#2c2c2e]">
                          <div>
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">ظرفیت روزانه:</span>{" "}
                            <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">
                              {toFa(st.capacityMinutesPerDay || 480)} دقیقه
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">نرخ ساعتی:</span>{" "}
                            <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">
                              {money(st.hourlyRate || 0)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">سفارش در صف:</span>{" "}
                            <span className="font-mono font-bold text-[#248a3d] dark:text-[#4cd964]">
                              {toFa(st.queuedOrdersCount || 0)} مورد
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">قطعه در صف:</span>{" "}
                            <span className="font-mono font-bold text-[#007aff]">
                              {toFa(st.queuedPartsCount || 0)} قطعه
                            </span>
                          </div>
                        </div>

                        {(() => {
                          const linked =
                            st.linkedMachines && st.linkedMachines.length > 0
                              ? st.linkedMachines
                              : [];
                          if (linked.length === 0) return null;
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-black/[0.06] bg-black/[0.02] px-2.5 py-1.5 text-[11px] dark:border-white/[0.08] dark:bg-white/[0.03]">
                              <span className="flex items-center gap-1 font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                                <Wrench className="size-3" />
                                دستگاه‌های متصل:
                              </span>
                              {linked.map((m) => {
                                const rounded =
                                  Math.round(Number(m.currentUsage || 0) * 100) / 100;
                                const u = m.usageUnit === "METERS" ? "متر" : "ساعت";
                                return (
                                  <Link
                                    key={m.id}
                                    href={`/admin/machines/${m.id}`}
                                    onClick={() => onOpenChange(false)}
                                    className="inline-flex items-center gap-1 rounded-[8px] border border-[#007aff]/25 bg-[#007aff]/8 px-2 py-0.5 font-medium text-[#005ecb] transition-colors hover:bg-[#007aff]/15 dark:text-[#66b0ff]"
                                  >
                                    <span className="font-mono font-bold">{m.code}</span>
                                    <span>{m.name}</span>
                                    <span className="font-mono text-[10px] opacity-80">
                                      ({toFa(rounded.toLocaleString("en-US"))} {u})
                                    </span>
                                  </Link>
                                );
                              })}
                            </div>
                          );
                        })()}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2 text-[12px] dark:border-white/[0.08]">
                          <span className="flex items-center gap-1 text-[#6e6e73] dark:text-[#a1a1a6]">
                            <Clock className="size-3.5" />
                            ترتیب: {toFa(st.sortOrder || 0)}
                          </span>
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/admin/wood-industry/station?station=${encodeURIComponent(
                                normalizeWorkshopStationCode(st.code) || st.code,
                              )}&tab=history`}
                              onClick={() => onOpenChange(false)}
                              className="inline-flex items-center gap-1 rounded-[10px] border border-[#007aff]/25 bg-[#007aff]/10 px-2.5 py-1 text-[12px] font-semibold text-[#005ecb] transition-colors hover:bg-[#007aff]/15 dark:text-[#66b0ff]"
                            >
                              <History className="size-3.5" />
                              <span>تاریخچه ایستگاه</span>
                            </Link>
                            {st.requiresInspection ? (
                              <span className="inline-flex items-center gap-1 rounded-[10px] bg-[#248a3d]/10 px-2 py-0.5 font-medium text-[#1d7232] dark:text-[#4cd964]">
                                <ShieldCheck className="size-3.5" />
                                کنترل کیفیت اجباری
                              </span>
                            ) : (
                              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">عبور آزاد</span>
                            )}
                          </div>
                        </div>
                      </ProdCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-black/[0.08] bg-white p-3.5 dark:border-white/[0.12] dark:bg-[#1c1c1e] sm:justify-between">
          <div className="flex items-center gap-2 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
            <ShieldCheck className="size-4 text-[#248a3d]" />
            <span>
              تعداد کل ایستگاه‌های تعریف شده: {toFa(workstations.length)} ایستگاه
            </span>
          </div>
          <BigActionButton variant="secondary" onClick={() => onOpenChange(false)}>
            <ArrowRight className="size-4" />
            بازگشت به کارگاه
          </BigActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
