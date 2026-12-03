"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FolderTree,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Package,
  Layers,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from "@/lib/api";
import type { Category } from "@/lib/types";
import { toFa } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectCategory?: (category: Category) => void;
}

export function CategoryManagerDialog({ open, onOpenChange, onSelectCategory }: Props) {
  const qc = useQueryClient();

  // دریافت لیست دسته‌بندی‌ها
  const { data: categories = [], isLoading } = useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
    enabled: open,
  });

  // وضعیت‌های فرم ایجاد
  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");

  // وضعیت ویرایش
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editCode, setEditCode] = React.useState("");

  // میوتیشن ایجاد
  const createMutation = useMutation({
    mutationFn: (body: { name: string; code?: string }) => createCategory(body),
    onSuccess: (newCat) => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      setName("");
      setCode("");
      toast.success(`دسته‌بندی «${newCat.name}» با موفقیت افزوده شد.`);
      if (onSelectCategory) {
        onSelectCategory(newCat);
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ایجاد دسته‌بندی");
    },
  });

  // میوتیشن ویرایش
  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { name: string; code?: string } }) =>
      updateCategory(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      setEditingId(null);
      toast.success("دسته‌بندی با موفقیت ویرایش شد.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ویرایش دسته‌بندی");
    },
  });

  // میوتیشن حذف
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success("دسته‌بندی با موفقیت حذف شد.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در حذف دسته‌بندی");
    },
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("لطفاً نام دسته‌بندی را وارد نمایید.");
      return;
    }
    createMutation.mutate({
      name: name.trim(),
      code: code.trim() || undefined,
    });
  }

  function startEdit(cat: Category) {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditCode(cat.code || "");
  }

  function handleSaveEdit(id: string) {
    if (!editName.trim()) {
      toast.error("نام دسته‌بندی الزامی است.");
      return;
    }
    updateMutation.mutate({
      id,
      body: { name: editName.trim(), code: editCode.trim() || undefined },
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-card border-border shadow-2xl p-0 overflow-hidden font-sans dir-rtl">
        <DialogHeader className="p-6 border-b border-border/80 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FolderTree className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-black text-foreground">
                مدیریت دسته‌بندی‌های محصولات
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                تعریف گروه‌های اصلی کالاها و قطعات (کابینت، صفحات، لولا، یراق، اکسسوری و...) جهت استفاده در کاتالوگ و فرم سفارش
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 space-y-6">
          {/* فرم افزودن دسته‌بندی جدید */}
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-xl border border-dashed border-primary/40 bg-primary/5 space-y-3"
          >
            <div className="text-xs font-bold text-foreground flex items-center gap-2">
              <Plus className="size-4 text-primary" />
              تعریف دسته جدید
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                  نام دسته‌بندی *
                </label>
                <Input
                  placeholder="یونیت‌های دیواری، یراق‌آلات، صفحه کورین"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 text-xs bg-background"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                  کد رسته (اختیاری)
                </label>
                <Input
                  placeholder="WALL-UNIT"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="h-9 text-xs font-mono bg-background"
                />
              </div>

              <div className="sm:col-span-2 flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  disabled={createMutation.isPending || !name.trim()}
                  className="w-full h-9 text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                >
                  <Plus className="size-3.5" />
                  افزودن
                </Button>
              </div>
            </div>
          </form>

          {/* فهرست دسته‌های ثبت‌شده */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold px-1">
              <span>فهرست گروه‌های فعال ({toFa(categories.length)})</span>
              <span>کد سیستم / تعداد اقلام متصل</span>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                در حال بارگذاری دسته‌ها...
              </div>
            ) : categories.length === 0 ? (
              <div className="p-8 text-center border rounded-xl bg-muted/10 text-muted-foreground text-xs space-y-2">
                <Layers className="size-8 mx-auto opacity-40" />
                <p>هنوز دسته‌بندی‌ای برای محصولات ثبت نشده است.</p>
                <p className="text-[11px]">با افزودن اولین دسته، طبقه‌بندی کالاها و استعلام در فرم سفارش فعال می‌شود.</p>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-border/60 rounded-xl border border-border/80 bg-background">
                {categories.map((cat) => {
                  const isEditing = editingId === cat.id;
                  const count = cat._count?.products ?? 0;

                  return (
                    <div
                      key={cat.id}
                      className="p-3 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                    >
                      {isEditing ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-8 text-xs"
                            placeholder="نام دسته‌بندی"
                            autoFocus
                          />
                          <Input
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            className="h-8 text-xs font-mono"
                            placeholder="کد انگلیسی"
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <div className="size-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0">
                            <FolderTree className="size-4" />
                          </div>
                          <div>
                            <div className="font-bold text-xs text-foreground flex items-center gap-2">
                              {cat.name}
                              {cat.code && (
                                <span className="font-mono text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                  {cat.code}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                              <Package className="size-3" />
                              <span>{toFa(count)} محصول در این دسته</span>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1">
                        {isEditing ? (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleSaveEdit(cat.id)}
                              disabled={updateMutation.isPending}
                              className="size-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                              title="ذخیره"
                            >
                              <Check className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setEditingId(null)}
                              className="size-7 text-muted-foreground hover:bg-muted"
                              title="انصراف"
                            >
                              <X className="size-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => startEdit(cat)}
                              className="size-7 text-muted-foreground hover:text-foreground hover:bg-muted"
                              title="ویرایش"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => {
                                if (
                                  confirm(
                                    `آیا از حذف دسته‌بندی «${cat.name}» اطمینان دارید؟`
                                  )
                                ) {
                                  deleteMutation.mutate(cat.id);
                                }
                              }}
                              disabled={deleteMutation.isPending}
                              className="size-7 text-rose-500 hover:text-rose-700 hover:bg-rose-500/10"
                              title="حذف"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
