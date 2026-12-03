"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Factory,
  Plus,
  Scissors,
  Layers,
  Wrench,
  Sparkles,
  Package,
  Truck,
  HardHat,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Trash2,
  RefreshCw,
  Clock,
  ShieldCheck,
  UserCheck,
  DollarSign,
  Palette,
  Hash,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  getWoodWorkstations,
  createWoodWorkstation,
  updateWoodWorkstation,
  deleteWoodWorkstation,
  getUsers,
} from "@/lib/api";
import { money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WorkstationRow, CreateWorkstationDto, User } from "@/lib/types";

const PRESET_ICONS = [
  { name: "Scissors", label: "قیچی / برش", icon: Scissors },
  { name: "Layers", label: "لایه‌ها / نوار لبه", icon: Layers },
  { name: "Wrench", label: "آچار / CNC", icon: Wrench },
  { name: "Sparkles", label: "درخشش / رنگ و پولیش", icon: Sparkles },
  { name: "Factory", label: "کارخانه / مونتاژ", icon: Factory },
  { name: "Package", label: "بسته / بسته‌بندی و کنترل", icon: Package },
  { name: "Truck", label: "کامیون / اعزام و نصب", icon: Truck },
  { name: "HardHat", label: "کلاه ایمنی / بازرسی", icon: HardHat },
  { name: "ShieldCheck", label: "سپر / تضمین کیفیت", icon: ShieldCheck },
];

const PRESET_COLORS = [
  { code: "#10b981", label: "زمردی (Emerald)" },
  { code: "#3b82f6", label: "آبی (Blue)" },
  { code: "#8b5cf6", label: "بنفش (Purple)" },
  { code: "#f59e0b", label: "کهربایی (Amber)" },
  { code: "#ec4899", label: "صورتی (Pink)" },
  { code: "#06b6d4", label: "فیروزه‌ای (Cyan)" },
  { code: "#6366f1", label: "نیلی (Indigo)" },
  { code: "#ef4444", label: "قرمز (Rose/Red)" },
  { code: "#64748b", label: "طوسی متالیک (Slate)" },
];

function getIconComponent(iconName?: string | null) {
  const match = PRESET_ICONS.find((i) => i.name === iconName);
  return match ? match.icon : Factory;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialStation?: WorkstationRow | null;
}

export function WorkstationsManagementDialog({ open, onOpenChange, initialStation }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [isEditing, setIsEditing] = React.useState(false);
  const [editingStation, setEditingStation] = React.useState<WorkstationRow | null>(null);

  // Form State
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assignedUserId, setAssignedUserId] = React.useState<string>("none");
  const [color, setColor] = React.useState("#3b82f6");
  const [icon, setIcon] = React.useState("Factory");
  const [capacityMinutesPerDay, setCapacityMinutesPerDay] = React.useState(480);
  const [hourlyRate, setHourlyRate] = React.useState(1200000);
  const [requiresInspection, setRequiresInspection] = React.useState(true);
  const [sortOrder, setSortOrder] = React.useState(0);

  // Data queries
  const { data: workstations = [], isLoading, refetch } = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: getWoodWorkstations,
    enabled: open,
  });

  const { data: users = [] } = useQuery<User[]>({
    queryKey: ["users-list"],
    queryFn: getUsers,
    enabled: open,
  });

  const resetForm = () => {
    setIsEditing(false);
    setEditingStation(null);
    setCode("");
    setName("");
    setDescription("");
    setAssignedUserId("none");
    setColor("#3b82f6");
    setIcon("Factory");
    setCapacityMinutesPerDay(480);
    setHourlyRate(1200000);
    setRequiresInspection(true);
    setSortOrder((workstations.length + 1) * 10);
  };

  const startCreate = () => {
    resetForm();
    setIsEditing(true);
  };

  const startEdit = (st: WorkstationRow) => {
    setEditingStation(st);
    setCode(st.code);
    setName(st.name);
    setDescription(st.description || "");
    setAssignedUserId(st.assignedUserId || "none");
    setColor(st.color || "#3b82f6");
    setIcon(st.icon || "Factory");
    setCapacityMinutesPerDay(st.capacityMinutesPerDay || 480);
    setHourlyRate(st.hourlyRate || 0);
    setRequiresInspection(st.requiresInspection ?? true);
    setSortOrder(st.sortOrder ?? 0);
    setIsEditing(true);
  };

  React.useEffect(() => {
    if (open && initialStation) {
      startEdit(initialStation);
    } else if (open && !initialStation) {
      resetForm();
    }
  }, [open, initialStation]);

  const createMutation = useMutation({
    mutationFn: (dto: CreateWorkstationDto) => createWoodWorkstation(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      toast({
        title: "ایستگاه کاری با موفقیت اضافه شد",
        description: `ایستگاه «${name}» در سامانه ثبت و فعال گردید.`,
      });
      setIsEditing(false);
      resetForm();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت ایستگاه کاری",
        description: err?.message || "امکان ثبت ایستگاه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: any }) => updateWoodWorkstation(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      toast({
        title: "ایستگاه کاری بروزرسانی شد",
        description: `تغییرات ایستگاه «${name}» با موفقیت ذخیره شد.`,
      });
      setIsEditing(false);
      resetForm();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ویرایش ایستگاه کاری",
        description: err?.message || "امکان ویرایش ایستگاه وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWoodWorkstation(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      toast({
        title: "ایستگاه غیرفعال شد",
        description: "ایستگاه کاری از صف تولید حذف گردید.",
      });
    },
    onError: (err: any) => {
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

    const payload = {
      code: code.trim().toUpperCase(),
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
      updateMutation.mutate({ id: editingStation.id, dto: payload });
    } else {
      if (!code.trim()) {
        toast({ title: "کد اختصاری ایستگاه الزامی است (مثال: CNC)", variant: "destructive" });
        return;
      }
      createMutation.mutate(payload);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] sm:max-w-6xl h-[92dvh] max-h-[92dvh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card/95 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به کارگاه
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-emerald-600/10 text-emerald-600 flex items-center justify-center">
                  <Factory className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    مدیریت ایستگاه‌های کاری، ظرفیت تولید و اپراتورها
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    پیکربندی هوشمند خط تولید کارگاه، انتساب تکنسین‌ها، الزامات کنترل کیفیت و زمان‌بندی سفارشات
                  </DialogDescription>
                </div>
              </div>
            </div>
            {!isEditing && (
              <Button
                size="sm"
                onClick={startCreate}
                className="gap-1.5 h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs font-bold"
              >
                <Plus className="size-3.5" />
                ایستگاه جدید
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
          {isEditing ? (
            /* فرم افزودن / ویرایش ایستگاه کاری */
            <form onSubmit={handleSubmit} className="space-y-4 animate-in fade-in-50 duration-200">
              <Card className="p-4 border border-border bg-card shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Pencil className="size-3.5 text-primary" />
                    {editingStation ? `ویرایش ایستگاه: ${editingStation.name}` : "تعریف ایستگاه کاری سفارشی جدید"}
                  </h4>
                  <Badge variant="outline" className="text-[10px]">
                    {editingStation ? editingStation.code : "ایستگاه جدید"}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">کد اختصاصی ایستگاه (لاتین)</Label>
                    <Input
                      placeholder="مثال: CNC, SANDER, PACKING"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      disabled={!!editingStation}
                      className="font-mono text-xs uppercase"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      کد منحصر به فرد در فرآیند روتینگ و بارکدها (غیرقابل تغییر پس از ساخت).
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">عنوان کامل ایستگاه کاری</Label>
                    <Input
                      placeholder="مثال: ماشین‌کاری CNC و سوراخ‌کاری دوبل"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="text-xs font-medium"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">تکنسین / اپراتور مسئول ایستگاه</Label>
                    <Select value={assignedUserId} onValueChange={setAssignedUserId}>
                      <SelectTrigger className="text-xs">
                        <SelectValue placeholder="انتخاب پرسنل مسئول..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">عمومی (بدون کارگر اختصاصی)</SelectItem>
                        {users.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.fullName || u.username} ({u.role})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground">
                      صف کارتابل این ایستگاه بر روی گوشی یا تبلت این اپراتور قفل می‌شود.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">ظرفیت اسمی استاندارد روزانه (دقیقه)</Label>
                    <div className="relative">
                      <Input
                        type="number"
                        value={capacityMinutesPerDay}
                        onChange={(e) => setCapacityMinutesPerDay(Number(e.target.value))}
                        className="text-xs font-mono"
                      />
                      <span className="absolute left-3 top-2 text-[10px] text-muted-foreground">دقیقه / روز</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      معادل {toFa((capacityMinutesPerDay / 60).toFixed(1))} ساعت کار در هر شیفت کاری.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">نرخ کارمزدی ساعتی ایستگاه (ریال)</Label>
                    <div className="relative">
                      <Input
                        type="number"
                        value={hourlyRate}
                        onChange={(e) => setHourlyRate(Number(e.target.value))}
                        className="text-xs font-mono"
                      />
                      <span className="absolute left-3 top-2 text-[10px] text-muted-foreground">ریال / ساعت</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      مبنای محاسبه دقیق بهای تمام شده (Job Costing) در هر سفارش.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">ترتیب نمایش در خط تولید (Sort Order)</Label>
                    <Input
                      type="number"
                      value={sortOrder}
                      onChange={(e) => setSortOrder(Number(e.target.value))}
                      className="text-xs font-mono"
                    />
                  </div>
                </div>

                {/* انتخاب رنگ و آیکون */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-border">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <Palette className="size-3.5 text-primary" />
                      رنگ شناسه در ماتریس
                    </Label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => setColor(c.code)}
                          className={cn(
                            "size-6 rounded-full border-2 transition-all",
                            color === c.code ? "ring-2 ring-primary ring-offset-2 scale-110" : "opacity-80 hover:opacity-100"
                          )}
                          style={{ backgroundColor: c.code, borderColor: color === c.code ? "#ffffff" : "transparent" }}
                          title={c.label}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">نماد گرافیکی ایستگاه</Label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {PRESET_ICONS.map((item) => {
                        const IconComp = item.icon;
                        const isSelected = icon === item.name;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => setIcon(item.name)}
                            className={cn(
                              "size-7 rounded-md border flex items-center justify-center transition-all",
                              isSelected
                                ? "bg-primary text-primary-foreground border-primary scale-105 shadow-xs"
                                : "bg-muted/50 text-muted-foreground hover:bg-muted border-border"
                            )}
                            title={item.label}
                          >
                            <IconComp className="size-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* سوئیچ بازرسی کیفی الزامی */}
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-emerald-600" />
                      <span className="text-xs font-bold text-foreground">الزام به تایید سلامت قطعه و بازرسی کیفی (Quality Gate)</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      در هنگام ورود سفارش به این ایستگاه، اپراتور باید سلامت ابعادی و کیفی مرحله قبل را تایید کند تا مسئولیت خطا مشخص شود.
                    </p>
                  </div>
                  <Switch
                    checked={requiresInspection}
                    onCheckedChange={setRequiresInspection}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">توضیحات و دستورالعمل اجرایی ایستگاه</Label>
                  <Input
                    placeholder="مثال: کنترل لب‌پریدگی قبل از سوراخ‌کاری دوبل الزامی است"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetForm}
                    className="text-xs h-8"
                  >
                    انصراف
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs gap-1.5"
                  >
                    {(createMutation.isPending || updateMutation.isPending) && (
                      <RefreshCw className="size-3.5 animate-spin" />
                    )}
                    {editingStation ? "ذخیره تغییرات ایستگاه" : "ثبت و فعال‌سازی ایستگاه"}
                  </Button>
                </div>
              </Card>
            </form>
          ) : (
            /* لیست ایستگاه‌های کاری موجود */
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {workstations.map((st) => {
                  const IconComp = getIconComponent(st.icon);
                  const isAssigned = !!st.assignedUserName;

                  return (
                    <Card
                      key={st.id}
                      className={cn(
                        "p-3.5 border border-border bg-card shadow-xs transition-all hover:shadow-md flex flex-col justify-between gap-3 relative overflow-hidden",
                        !st.isActive && "opacity-60 bg-muted/30"
                      )}
                    >
                      <div
                        className="absolute top-0 right-0 left-0 h-1"
                        style={{ backgroundColor: st.color || "#3b82f6" }}
                      />

                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="size-9 rounded-lg flex items-center justify-center shrink-0 shadow-xs"
                            style={{
                              backgroundColor: `${st.color || "#3b82f6"}18`,
                              color: st.color || "#3b82f6",
                            }}
                          >
                            <IconComp className="size-4.5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-foreground">{st.name}</span>
                              <Badge variant="outline" className="text-[9px] font-mono px-1 h-4">
                                {st.code}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
                              <UserCheck className="size-3 text-muted-foreground" />
                              <span>{isAssigned ? st.assignedUserName : "عمومی"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => startEdit(st)}
                            className="size-7 text-muted-foreground hover:text-foreground"
                            title="ویرایش ایستگاه"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              if (confirm(`آیا از غیرفعال‌سازی ایستگاه «${st.name}» اطمینان دارید؟`)) {
                                deleteMutation.mutate(st.id);
                              }
                            }}
                            className="size-7 text-muted-foreground hover:text-destructive"
                            title="حذف / غیرفعال‌سازی"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {st.description && (
                        <p className="text-[11px] text-muted-foreground bg-muted/40 p-1.5 rounded-sm line-clamp-2">
                          {st.description}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-2 text-[10px] bg-muted/20 p-2 rounded-md border border-border/50">
                        <div>
                          <span className="text-muted-foreground">ظرفیت روزانه:</span>{" "}
                          <span className="font-bold text-foreground font-mono">{toFa(st.capacityMinutesPerDay || 480)} دقیقه</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">نرخ ساعتی:</span>{" "}
                          <span className="font-bold text-foreground font-mono">{money(st.hourlyRate || 0)}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">سفارشات در صف:</span>{" "}
                          <span className="font-bold text-emerald-600 font-mono">{toFa(st.queuedOrdersCount || 0)} مورد</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">قطعات در صف:</span>{" "}
                          <span className="font-bold text-blue-600 font-mono">{toFa(st.queuedPartsCount || 0)} قطعه</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-border/60 text-[10px]">
                        <span className="text-muted-foreground flex items-center gap-1">
                          <Clock className="size-3" />
                          ترتیب: {toFa(st.sortOrder || 0)}
                        </span>
                        {st.requiresInspection ? (
                          <Badge variant="secondary" className="text-[9px] gap-1 h-4 bg-emerald-500/10 text-emerald-700 border-emerald-500/20">
                            <ShieldCheck className="size-2.5" />
                            بازرسی کیفی اجباری
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">عبور آزاد</span>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>

              {workstations.length === 0 && !isLoading && (
                <div className="text-center py-12 border border-dashed rounded-lg bg-muted/20">
                  <Factory className="size-8 text-muted-foreground/50 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-foreground">هیچ ایستگاه کاری فعالی یافت نشد</p>
                  <p className="text-[11px] text-muted-foreground mt-1">با کلیک روی «ایستگاه جدید» اولین ایستگاه کارگاهی را ثبت کنید.</p>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex items-center justify-between sm:justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 text-emerald-600" />
            <span>تعداد کل ایستگاه‌های تعریف شده: {toFa(workstations.length)} ایستگاه</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold h-8">
            <ArrowRight className="size-4" />
            بازگشت به کارگاه
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
