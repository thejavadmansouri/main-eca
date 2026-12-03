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

import { getCategories, createCategory, updateCategory, deleteCategory } from "@/lib/api";
import type { Category } from "@/lib/types";
import { BrandsPanel } from "../brands/page";

// مشخصات فنی پیش‌فرض کارگاه چوب و مصنوعات
const DEFAULT_ATTRIBUTES = [
  { id: "thickness", name: "ضخامت ورق", unit: "میلی‌متر", values: ["۱۶", "۱۸", "۲۵", "۳۲"] },
  { id: "core_material", name: "جنس مغزی", unit: "نوع", values: ["MDF خام", "نئوپان", "پلای‌وود", "PVC ضدآب"] },
  { id: "coating", name: "نوع روکش", unit: "سطح", values: ["ملامینه مات", "های‌گلاس", "پلی‌گلاس", "روکش طبیعی چوب"] },
  { id: "edge_banding", name: "نوار لبه (پی‌وی‌سی)", unit: "میلی‌متر", values: ["۱ میل", "۲ میل", "همرنگ"] },
  { id: "color", name: "کد رنگ / طرح", unit: "کد", values: ["سفید صابونی", "طرح چوب گردو", "طرح بتن", "مشکی مات"] },
];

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
  return (
    <Card className="border shadow-xs">
      <CardHeader className="border-b bg-muted/20 pb-3">
        <CardTitle className="text-sm font-bold">ویژگی‌ها و مشخصات فنی استاندارد کارگاه</CardTitle>
        <CardDescription className="text-xs">
          مشخصات فنی متریال و محصولات برای فیلترینگ و صدور دستور کار تولید
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <Table className="text-xs">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="font-bold">عنوان ویژگی</TableHead>
              <TableHead className="w-28 font-bold">واحد سنجش</TableHead>
              <TableHead className="font-bold">مقادیر متداول</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {DEFAULT_ATTRIBUTES.map((attr) => (
              <TableRow key={attr.id} className="hover:bg-muted/20">
                <TableCell className="font-semibold text-foreground">{attr.name}</TableCell>
                <TableCell className="text-muted-foreground">{attr.unit}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    {attr.values.map((v) => (
                      <Badge key={v} variant="secondary" className="text-[10px] bg-muted/60">
                        {v}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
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
