"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, SlidersHorizontal, Trash2, Check, X } from "lucide-react";

import {
  createHrRulingType,
  deleteHrRulingType,
  getHrRulingTypes,
  updateHrRulingType,
} from "@/lib/api";
import type { HrRulingTypeRow } from "@/lib/types";
import { toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PayrollLawsEditor } from "./payroll-settings-dialog";

export function RulingTypesSettingsTab({ activeYear }: { activeYear?: number | null }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);

  const canEdit = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return (
      perms.includes("*") ||
      perms.includes("hr:manage") ||
      perms.includes("hr:payroll")
    );
  }, [user]);

  const { data: rulingTypes = [], isLoading } = useQuery<HrRulingTypeRow[]>({
    queryKey: ["hr-ruling-types"],
    queryFn: () => getHrRulingTypes(),
  });

  const [newCategory, setNewCategory] = React.useState<"DECREE" | "CONTRACT">("DECREE");
  const [newCode, setNewCode] = React.useState("");
  const [newLabel, setNewLabel] = React.useState("");
  const [newSortOrder, setNewSortOrder] = React.useState<number>(20);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editCode, setEditCode] = React.useState("");
  const [editCategory, setEditCategory] = React.useState<"DECREE" | "CONTRACT">("DECREE");
  const [editLabel, setEditLabel] = React.useState("");
  const [editSortOrder, setEditSortOrder] = React.useState<number>(0);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["hr-ruling-types"] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createHrRulingType({
        code: newCode.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_"),
        label: newLabel.trim(),
        category: newCategory,
        isActive: true,
        sortOrder: Number(newSortOrder) || 20,
      }),
    onSuccess: () => {
      invalidate();
      setNewCode("");
      setNewLabel("");
      toast({ title: "نوع حکم / قرارداد جدید ثبت شد" });
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت نوع حکم",
        description: err instanceof Error ? err.message : "خطایی رخ داد.",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      code,
      category,
      label,
      isActive,
      sortOrder,
    }: {
      id: string;
      code?: string;
      category?: "DECREE" | "CONTRACT";
      label?: string;
      isActive?: boolean;
      sortOrder?: number;
    }) => updateHrRulingType(id, { code, category, label, isActive, sortOrder }),
    onSuccess: () => {
      invalidate();
      setEditingId(null);
      toast({ title: "تغییرات ذخیره شد" });
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "خطا در ویرایش",
        description: err instanceof Error ? err.message : "خطایی رخ داد.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHrRulingType(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "نوع سفارشی حذف شد" });
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "حذف انجام نشد",
        description: err instanceof Error ? err.message : "خطایی رخ داد.",
      });
    },
  });

  const decreeRows = rulingTypes.filter((r) => r.category === "DECREE");
  const contractRows = rulingTypes.filter((r) => r.category === "CONTRACT");

  const renderGroup = (
    title: string,
    subtitle: string,
    rows: HrRulingTypeRow[],
  ) => (
    <Card className="overflow-hidden border-border/80 shadow-xs">
      <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 p-3.5">
        <div>
          <h3 className="text-xs font-bold text-foreground">{title}</h3>
          <p className="text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
        <Badge variant="secondary" className="font-mono text-[10px]">
          {toFa(rows.length)} مورد
        </Badge>
      </div>

      <div className="divide-y divide-border/50">
        {rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            {isLoading ? "در حال بارگذاری..." : "موردی ثبت نشده است."}
          </div>
        ) : (
          rows.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-muted/20"
              >
                <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                  {isEditing && !item.isSystem ? (
                    <Input
                      dir="ltr"
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                      className="h-7.5 w-32 font-mono text-xs uppercase"
                      title="کد سیستمی"
                    />
                  ) : (
                    <Badge variant="outline" className="font-mono text-[10px]" dir="ltr">
                      {item.code}
                    </Badge>
                  )}

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="h-7.5 w-52 text-xs"
                        placeholder="عنوان فارسی"
                      />
                      {!item.isSystem && (
                        <select
                          value={editCategory}
                          onChange={(e) =>
                            setEditCategory(e.target.value as "DECREE" | "CONTRACT")
                          }
                          className="h-7.5 rounded-md border border-input bg-background px-2 text-[11px]"
                        >
                          <option value="DECREE">حکم</option>
                          <option value="CONTRACT">قرارداد</option>
                        </select>
                      )}
                      <Input
                        type="number"
                        value={editSortOrder}
                        onChange={(e) => setEditSortOrder(Number(e.target.value) || 0)}
                        className="h-7.5 w-16 font-mono text-xs"
                        title="ترتیب نمایش"
                      />
                    </div>
                  ) : (
                    <span className="font-bold text-foreground">{item.label}</span>
                  )}
                  {item.isSystem ? (
                    <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                      پیش‌فرض سیستم
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[9px] h-4 px-1.5 border-primary/30 text-primary">
                      سفارشی
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">
                      {item.isActive ? "فعال" : "غیرفعال"}
                    </span>
                    <Switch
                      disabled={!canEdit}
                      checked={item.isActive}
                      onCheckedChange={(checked) =>
                        updateMutation.mutate({ id: item.id, isActive: checked })
                      }
                      aria-label={`وضعیت ${item.label}`}
                    />
                  </div>

                  {canEdit && (
                    <>
                      {isEditing ? (
                        <>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-emerald-600"
                            onClick={() =>
                              updateMutation.mutate({
                                id: item.id,
                                ...(!item.isSystem
                                  ? {
                                      code: editCode.trim(),
                                      category: editCategory,
                                    }
                                  : {}),
                                label: editLabel.trim(),
                                sortOrder: editSortOrder,
                              })
                            }
                            disabled={!editLabel.trim() || updateMutation.isPending}
                          >
                            <Check className="size-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-muted-foreground"
                            onClick={() => setEditingId(null)}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7 text-muted-foreground hover:text-primary"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditCode(item.code);
                            setEditCategory(
                              item.category === "CONTRACT" ? "CONTRACT" : "DECREE",
                            );
                            setEditLabel(item.label);
                            setEditSortOrder(item.sortOrder);
                          }}
                          title="ویرایش حکم / قرارداد"
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                      )}

                      {!item.isSystem && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            if (confirm(`آیا از حذف «${item.label}» اطمینان دارید؟`)) {
                              deleteMutation.mutate(item.id);
                            }
                          }}
                          title="حذف نوع سفارشی"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );

  return (
    <div className="space-y-6">
      {/* بخش ۱: قوانین، درصدها و ضرایب حقوق، بیمه، مالیات و مرخصی */}
      <PayrollLawsEditor initialYear={activeYear} canEdit={canEdit} />

      {/* بخش ۲: مدیریت انواع احکام و قراردادهای کارگزینی */}
      <Card className="p-4 border-border/80 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-primary" />
          <div>
            <h2 className="text-sm font-bold text-foreground">
              تعریف و ویرایش انواع احکام و قراردادهای کارگزینی
            </h2>
            <p className="text-xs text-muted-foreground">
              تمامی عناوین احکام پیش‌فرض و سفارشی قابل ویرایش هستند و به‌صورت خودکار در فرم صدور حکم، استخدام پرسنل و برگ رسمی چاپ A4 اعمال می‌شوند.
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-2 border-t text-xs">
            <div className="sm:col-span-3">
              <label className="font-semibold block mb-1">دسته‌بندی</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as "DECREE" | "CONTRACT")}
                className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
              >
                <option value="DECREE">نوع حکم کارگزینی</option>
                <option value="CONTRACT">نوع قرارداد استخدامی</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="font-semibold block mb-1">کد سیستمی (انگلیسی) *</label>
              <Input
                dir="ltr"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="PROJECT_BONUS"
                className="h-9 font-mono text-xs uppercase"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="font-semibold block mb-1">عنوان فارسی *</label>
              <Input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="مثلاً حکم پاداش پروژه‌ای"
                className="h-9 text-xs"
              />
            </div>

            <div className="sm:col-span-2 flex gap-2">
              <Button
                type="button"
                size="sm"
                className="h-9 w-full gap-1.5 font-bold text-xs"
                disabled={!newCode.trim() || !newLabel.trim() || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                <Plus className="size-3.5" />
                افزودن
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {renderGroup(
          "انواع احکام کارگزینی",
          "در فرم صدور حکم، فیلتر جدول احکام و چاپ A4 استفاده می‌شوند",
          decreeRows,
        )}
        {renderGroup(
          "انواع قراردادهای استخدامی",
          "در فرم استخدام پرسنل و صدور حکم استفاده می‌شوند",
          contractRows,
        )}
      </div>
    </div>
  );
}
