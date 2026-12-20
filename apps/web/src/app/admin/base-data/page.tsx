"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderTree, Tags, Sliders, Plus, Pencil, Trash2, LibraryBig } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { getCategories, createCategory, updateCategory, deleteCategory, getCustomFieldSchema, createCustomField, type CustomFieldSchemaRow } from "@/lib/api";
import type { Category } from "@/lib/types";
import { BrandsPanel } from "../brands/page";

function CategoriesPanel() {
  const qc = useQueryClient();
  const { data: categories = [], isLoading } = useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: getCategories,
  });

  const [isOpen, setIsOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState<Category | null>(null);
  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editingCategory) {
        return updateCategory(editingCategory.id, { name: name.trim(), code: code.trim() || undefined });
      }
      return createCategory({ name: name.trim(), code: code.trim() || undefined });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      setIsOpen(false);
      setEditingCategory(null);
      setName("");
      setCode("");
      toast.success(editingCategory ? "دسته‌بندی با موفقیت ویرایش شد" : "دسته‌بندی جدید ایجاد شد");
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ثبت دسته‌بندی");
    },
  });

  const deleteM = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      toast.success("دسته‌بندی حذف شد");
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در حذف دسته‌بندی");
    },
  });

  const openCreate = () => {
    setEditingCategory(null);
    setName("");
    setCode("");
    setIsOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditingCategory(c);
    setName(c.name);
    setCode(c.code || "");
    setIsOpen(true);
  };

  return (
    <Card className="border shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between border-b bg-muted/20 pb-3">
        <div>
          <CardTitle className="text-sm font-bold">دسته‌بندی‌های کاتالوگ و محصولات</CardTitle>
          <CardDescription className="text-xs">
            دسته‌بندی کالاهای استاندارد، ورق‌های MDF، یراق‌آلات و اقلام مصرفی
          </CardDescription>
        </div>
        <Button size="sm" onClick={openCreate} className="h-8 gap-1.5 text-xs font-bold">
          <Plus className="size-3.5" />
          دسته‌بندی جدید
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <Table className="text-xs">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="font-bold">نام دسته‌بندی</TableHead>
              <TableHead className="w-36 font-bold">کد شناسه</TableHead>
              <TableHead className="w-28 text-center">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                  در حال دریافت دسته‌بندی‌ها...
                </TableCell>
              </TableRow>
            ) : categories.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                  هنوز دسته‌بندی تعریف نشده است.
                </TableCell>
              </TableRow>
            ) : (
              categories.map((c) => (
                <TableRow key={c.id} className="hover:bg-muted/20">
                  <TableCell className="font-semibold text-foreground">{c.name}</TableCell>
                  <TableCell>
                    {c.code ? (
                      <span dir="ltr" className="font-mono text-xs bg-muted/60 px-1.5 py-0.5 rounded">
                        {c.code}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-foreground"
                        onClick={() => openEdit(c)}
                        title="ویرایش"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:bg-destructive/10"
                        onClick={() => {
                          if (confirm(`آیا از حذف دسته‌بندی «${c.name}» اطمینان دارید؟`)) {
                            deleteM.mutate(c.id);
                          }
                        }}
                        title="حذف"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingCategory ? "ویرایش دسته‌بندی" : "ایجاد دسته‌بندی جدید"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              نام و کد اختصاری دسته‌بندی کالا را وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">نام دسته‌بندی</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: ورق‌های MDF، یراق‌آلات بلوم، چسب و رنگ..."
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">کد شناسه (اختیاری)</label>
              <Input
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="MDF-SHT"
                className="h-9 font-mono text-left text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setIsOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!name.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? "در حال ذخیره..." : "ذخیره دسته‌بندی"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function AttributesPanel() {
  const qc = useQueryClient();
  const { data: fields = [], isLoading, isError, error, refetch } = useQuery<CustomFieldSchemaRow[]>({
    queryKey: ["custom-fields-schema", "PRODUCT"],
    queryFn: () => getCustomFieldSchema("PRODUCT"),
  });

  const [openAdd, setOpenAdd] = React.useState(false);
  const [label, setLabel] = React.useState("");
  const [name, setName] = React.useState("");
  const [optionsText, setOptionsText] = React.useState("");

  const addMutation = useMutation({
    mutationFn: () =>
      createCustomField({
        entityType: "PRODUCT",
        name: name.trim(),
        label: label.trim(),
        type: optionsText.trim() ? "SELECT" : "TEXT",
        options: optionsText
          .split(/[،,]/)
          .map((s) => s.trim())
          .filter(Boolean),
        order: fields.length,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["custom-fields-schema", "PRODUCT"] });
      toast.success("ویژگی فنی در دیتابیس ثبت شد.");
      setOpenAdd(false);
      setLabel("");
      setName("");
      setOptionsText("");
    },
    onError: (err: any) => {
      toast.error(err?.message || "ثبت ویژگی ناموفق بود.");
    },
  });

  const errStatus = (error as any)?.status;

  return (
    <Card className="border shadow-xs">
      <CardHeader className="border-b bg-muted/20 pb-3 flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="text-sm font-bold">ویژگی‌ها و مشخصات فنی استاندارد کارگاه</CardTitle>
          <CardDescription className="text-xs">
            فیلدهای اختصاصی ثبت‌شده در سرویس CustomFields برای کالاها و تولید
          </CardDescription>
        </div>
        <Button size="sm" className="gap-1.5 text-xs" onClick={() => setOpenAdd(true)}>
          <Plus className="size-3.5" />
          ویژگی جدید
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-muted-foreground">در حال بارگذاری مشخصات فنی از سرور…</div>
        ) : isError ? (
          <div role="alert" className="p-6 text-center text-xs space-y-2">
            <p className="text-rose-600 font-bold">
              {errStatus === 403
                ? "شما مجوز مشاهده فیلدهای اختصاصی را ندارید."
                : "خطا در دریافت فیلدهای اختصاصی از سرور."}
            </p>
            {errStatus !== 403 && (
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                تلاش مجدد
              </Button>
            )}
          </div>
        ) : fields.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            هنوز هیچ ویژگی اختصاصی در دیتابیس ثبت نشده است.
          </div>
        ) : (
          <Table className="text-xs">
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="font-bold">عنوان ویژگی</TableHead>
                <TableHead className="w-36 font-bold">کلید سیستم / نوع</TableHead>
                <TableHead className="font-bold">مقادیر مجاز / گزینه‌ها</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fields.map((attr) => (
                <TableRow key={attr.id} className="hover:bg-muted/20">
                  <TableCell className="font-semibold text-foreground">{attr.label}</TableCell>
                  <TableCell className="text-muted-foreground font-mono text-[11px]">
                    {attr.name} ({attr.type})
                  </TableCell>
                  <TableCell>
                    {attr.options && attr.options.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {attr.options.map((v) => (
                          <Badge key={v} variant="secondary" className="text-[10px] bg-muted/60">
                            {v}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">ورودی متنی آزاد</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent className="dir-rtl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">افزودن ویژگی فنی کالا</DialogTitle>
            <DialogDescription className="text-xs">
              این ویژگی در جدول CustomField ذخیره می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">عنوان فارسی ویژگی</label>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="مثلاً ضخامت ورق (میلی‌متر)" />
            </div>
            <div className="space-y-1">
              <label className="font-bold">نام کلید لاتین</label>
              <Input dir="ltr" value={name} onChange={(e) => setName(e.target.value)} placeholder="thickness_mm" />
            </div>
            <div className="space-y-1">
              <label className="font-bold">گزینه‌ها (اختیاری، با کاما جدا کنید)</label>
              <Input value={optionsText} onChange={(e) => setOptionsText(e.target.value)} placeholder="16, 18, 25" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpenAdd(false)}>انصراف</Button>
            <Button
              size="sm"
              disabled={!label.trim() || !name.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
            >
              {addMutation.isPending ? "در حال ذخیره..." : "ثبت ویژگی"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default function BaseDataPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="داده‌های پایه کاتالوگ"
        description="مدیریت دسته‌بندی کالاها، برندهای تجاری و مشخصات فنی متریال کارگاه"
        icon={LibraryBig}
      />

      <Tabs defaultValue="categories" className="space-y-4">
        <TabsList className="bg-muted/60 p-1">
          <TabsTrigger value="categories" className="gap-2 text-xs font-bold">
            <FolderTree className="size-3.5 text-primary" />
            دسته‌بندی کالاها
          </TabsTrigger>
          <TabsTrigger value="brands" className="gap-2 text-xs font-bold">
            <Tags className="size-3.5 text-emerald-600" />
            برندها و تولیدکنندگان
          </TabsTrigger>
          <TabsTrigger value="attributes" className="gap-2 text-xs font-bold">
            <Sliders className="size-3.5 text-indigo-600" />
            ویژگی‌ها و مشخصات فنی
          </TabsTrigger>
        </TabsList>

        <TabsContent value="categories">
          <CategoriesPanel />
        </TabsContent>

        <TabsContent value="brands">
          <BrandsPanel embedded />
        </TabsContent>

        <TabsContent value="attributes">
          <AttributesPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
