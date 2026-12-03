"use client";

import * as React from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderTree,
  HardHat,
  HelpCircle,
  LayoutGrid,
  Layers,
  MapPin,
  Package,
  Phone,
  Plus,
  Ruler,
  Scissors,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wrench,
  Boxes,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { createDesignerOrder } from "@/lib/api";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function DesignerPortalPage() {
  const [designerName, setDesignerName] = React.useState<string>("");
  const [clientName, setClientName] = React.useState<string>("");
  const [clientPhone, setClientPhone] = React.useState<string>("");
  const [projectTitle, setProjectTitle] = React.useState<string>("پروژه طراحی کابینت و دکوراسیون");
  const [productType, setProductType] = React.useState<string>("CABINET");
  const [address, setAddress] = React.useState<string>("");
  const [estimatedBudget, setEstimatedBudget] = React.useState<number>(1800000000); // ۱۸۰ میلیون تومان
  const [renderUrl, setRenderUrl] = React.useState<string>("");
  const [notes, setNotes] = React.useState<string>("");

  // لیست قطعات و یونیت‌ها
  const [units, setUnits] = React.useState<
    Array<{ id: string; name: string; lengthMm: number; widthMm: number; count: number }>
  >([
    { id: "1", name: "یونیت زمینی دو درب سینک", lengthMm: 900, widthMm: 550, count: 1 },
    { id: "2", name: "یونیت کشویی سه‌طبقه بلوم", lengthMm: 800, widthMm: 550, count: 2 },
    { id: "3", name: "یونیت دیواری جک اونتوس HF", lengthMm: 1000, widthMm: 320, count: 2 },
  ]);

  const [newUnitName, setNewUnitName] = React.useState<string>("");
  const [newUnitLength, setNewUnitLength] = React.useState<number>(720);
  const [newUnitWidth, setNewUnitWidth] = React.useState<number>(550);
  const [newUnitCount, setNewUnitCount] = React.useState<number>(1);

  // Paste سریع از اکسل
  const [excelText, setExcelText] = React.useState<string>("");
  const [showExcelBox, setShowExcelBox] = React.useState<boolean>(false);

  // نتیجه ثبت
  const [submittedCode, setSubmittedCode] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState<boolean>(false);

  function handleAddUnit() {
    if (!newUnitName.trim()) {
      toast.error("عنوان قطعه یا یونیت را وارد فرمایید.");
      return;
    }
    setUnits((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        name: newUnitName.trim(),
        lengthMm: newUnitLength,
        widthMm: newUnitWidth,
        count: newUnitCount,
      },
    ]);
    setNewUnitName("");
    toast.success("قلم به لیست قطعات افزوده شد.");
  }

  function handleRemoveUnit(id: string) {
    setUnits((prev) => prev.filter((u) => u.id !== id));
  }

  function handleParseExcel() {
    if (!excelText.trim()) {
      toast.error("متن جدول کپی‌شده از اکسل را قرار دهید.");
      return;
    }
    const lines = excelText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const imported: Array<{ id: string; name: string; lengthMm: number; widthMm: number; count: number }> = [];

    for (let i = 0; i < lines.length; i++) {
      const cols = lines[i].split(/\t|,|;/).map((c) => c.trim());
      if (cols.length >= 2) {
        imported.push({
          id: `imp-${Date.now()}-${i}`,
          name: cols[0] || `قطعه سطر ${i + 1}`,
          lengthMm: Number(cols[1].replace(/[^\d.]/g, "")) || 800,
          widthMm: cols[2] ? Number(cols[2].replace(/[^\d.]/g, "")) || 500 : 500,
          count: cols[3] ? Number(cols[3].replace(/[^\d.]/g, "")) || 1 : 1,
        });
      }
    }

    if (imported.length > 0) {
      setUnits((prev) => [...prev, ...imported]);
      setExcelText("");
      setShowExcelBox(false);
      toast.success(`${toFa(imported.length)} قطعه از جدول اکسل وارد لیست شد.`);
    } else {
      toast.error("داده‌های کپی‌شده خوانده نشد. مطمئن شوید ستون‌ها شامل نام، طول، عرض و تعداد هستند.");
    }
  }

  async function handleSubmit() {
    if (!clientName.trim()) {
      toast.error("لطفاً نام کارفرما یا مالک پروژه را وارد کنید.");
      return;
    }
    if (!clientPhone.trim()) {
      toast.error("شماره تماس کارفرما جهت صدور پیش‌فاکتور الزامی است.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await createDesignerOrder({
        designerName: designerName.trim() || "مهندس معمار / طراح مهمان",
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        projectTitle: projectTitle.trim(),
        productType,
        address: address.trim(),
        units: units.map((u) => ({
          name: u.name,
          lengthMm: u.lengthMm,
          widthMm: u.widthMm,
          count: u.count,
        })),
        notes: notes.trim(),
        renderUrl: renderUrl.trim(),
        estimatedBudget: estimatedBudget || 0,
      });

      setSubmittedCode(res.code);
      toast.success(res.message);
    } catch (err: any) {
      toast.error(`خطا در ثبت: ${err.message || "ارتباط با سرور برقرار نشد."}`);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans dir-rtl py-10 px-4 sm:px-8 selection:bg-primary selection:text-white">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* هدر برندینگ کاردو */}
        <div className="text-center space-y-3 border-b border-white/10 pb-6">
          <div className="inline-flex items-center gap-2 bg-primary/20 text-primary border border-primary/40 px-3.5 py-1 rounded-full text-xs font-bold">
            <Sparkles className="size-3.5" />
            سامانه یکپارچه طراحان، همکاران و کارفرمایان
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            پورتال ثبت مستقیم ابعاد و سفارش طراحی صنایع چوب کاردو
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl mx-auto leading-relaxed">
            طراحان داخلی، معماران و کارفرمایان گرامی می‌توانند مشخصات ابعادی، لیست قطعات برش (Cutting List) و رندرهای ۳ بعدی پروژه خود را مستقیماً ثبت نمایند تا در کمتر از ۱۰ دقیقه پیش‌فاکتور رسمی و کد رهگیری تولید صادر گردد.
          </p>
        </div>

        {/* کارت پیام موفقیت و نمایش کد رهگیری در صورت ثبت */}
        {submittedCode && (
          <div className="p-6 rounded-3xl border-2 border-emerald-500/50 bg-emerald-500/10 text-center space-y-4 animate-in zoom-in-95">
            <div className="size-14 rounded-2xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/30">
              <Check className="size-8 stroke-[3]" />
            </div>
            <div>
              <h3 className="text-lg font-black text-emerald-400">سفارش و مشخصات طراحی با موفقیت ثبت شد</h3>
              <p className="text-xs text-slate-300 mt-1">
                کد رهگیری اختصاصی نقشه و قطعات شما صادر گردید:
              </p>
            </div>
            <div className="inline-flex items-center gap-3 bg-black/60 border border-emerald-500/40 px-6 py-3 rounded-2xl font-mono text-xl sm:text-2xl font-black text-emerald-300">
              <span>{submittedCode}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(submittedCode);
                  toast.success("کد پیگیری طراح در حافظه کپی شد.");
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
                title="کپی کد"
              >
                <Copy className="size-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              این کد را در تب «فرم آنلاین طراح» ویزارد کارگاه وارد نمایید تا تمام ابعاد و قطعات به صورت آنی بارگذاری شوند.
            </p>
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSubmittedCode(null)}
                className="text-xs text-slate-300 border-white/20 hover:bg-white/10"
              >
                ثبت سفارش طراحی جدید
              </Button>
            </div>
          </div>
        )}

        {/* فرم ثبت مشخصات */}
        {!submittedCode && (
          <div className="space-y-6">
            {/* بخش ۱: اطلاعات طراح و کارفرما */}
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-white/10 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2 border-b border-white/10 pb-3">
                <User className="size-4 text-primary" />
                مشخصات مهندس طراح و کارفرمای پروژه
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">نام مهندس طراح / دفتر معماری:</label>
                  <Input
                    placeholder="مهندس شایان فرهمند (استودیو دیزاین)"
                    value={designerName}
                    onChange={(e) => setDesignerName(e.target.value)}
                    className="bg-slate-950 border-white/15 h-10 text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">نام کارفرما / خریدار نهایی *:</label>
                  <Input
                    placeholder="مهندس آریا رادمنش (مالک پنت‌هاوس)"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="bg-slate-950 border-white/15 h-10 text-xs font-bold text-white"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">شماره همراه کارفرما *:</label>
                  <Input
                    placeholder="09121112233"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="bg-slate-950 border-white/15 h-10 text-xs font-mono text-white"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">عنوان و شناسه پروژه:</label>
                  <Input
                    placeholder="کابینت مدرن های‌گلاس و کمد دیواری واحد ۴۰۲"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    className="bg-slate-950 border-white/15 h-10 text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">نوع دسته‌بندی سازه:</label>
                  <select
                    value={productType}
                    onChange={(e) => setProductType(e.target.value)}
                    className="w-full h-10 rounded-lg bg-slate-950 border border-white/15 px-3 font-bold text-xs text-white"
                  >
                    <option value="CABINET">کابینت آشپزخانه مدرن / های‌گلاس</option>
                    <option value="DOOR">درب اتاقی و ساختمانی فریم‌لس</option>
                    <option value="CLOSET">کمد دیواری و واک‌این کلوزت</option>
                    <option value="DESK">میز اداری و کنفرانس</option>
                    <option value="CUSTOM">سازه و دکوراسیون سفارشی خاص</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">آدرس محل نصب و اجرای پروژه:</label>
                <Input
                  placeholder="تهران، الهیه، خیابان فرشته، برج آناهیتا، طبقه ۱۲"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="bg-slate-950 border-white/15 h-10 text-xs"
                />
              </div>
            </div>

            {/* بخش ۲: جدول یونیت‌ها و ابعاد با امکان Paste از اکسل */}
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <Ruler className="size-4 text-primary" />
                  لیست یونیت‌ها، باکس‌ها و قطعات برش ({toFa(units.length)} قلم)
                </h2>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowExcelBox(!showExcelBox)}
                    className="h-8 text-xs font-bold gap-1.5 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                  >
                    <FileSpreadsheet className="size-3.5" />
                    ورود مستقیم از اکسل (Paste)
                  </Button>
                </div>
              </div>

              {/* کادر اکسل پیست */}
              {showExcelBox && (
                <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 space-y-3 animate-in fade-in-50">
                  <div className="text-xs font-bold text-emerald-300">
                    ستون‌های اکسل را به فرمت زیر در کادر کپی کنید:
                    <span className="font-mono text-[11px] block mt-1 text-slate-300">
                      [نام قطعه] [طول به میلی‌متر] [عرض به میلی‌متر] [تعداد]
                    </span>
                  </div>
                  <Textarea
                    rows={3}
                    placeholder="یونیت زمینی دو درب&#9;900&#9;550&#9;2&#10;درب هایگلاس مات&#9;720&#9;396&#9;4"
                    value={excelText}
                    onChange={(e) => setExcelText(e.target.value)}
                    className="bg-slate-950 font-mono text-xs border-emerald-500/40 resize-y"
                    dir="ltr"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleParseExcel}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      افزودن اقلام به جدول
                    </Button>
                  </div>
                </div>
              )}

              {/* جدول اقلام */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="p-2.5 text-start">نام یونیت / قطعه</th>
                      <th className="p-2.5 text-center">طول (mm)</th>
                      <th className="p-2.5 text-center">عرض / عمق (mm)</th>
                      <th className="p-2.5 text-center">تعداد</th>
                      <th className="p-2.5 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {units.map((u) => (
                      <tr key={u.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-2.5 font-bold text-white">{u.name}</td>
                        <td className="p-2.5 text-center font-mono text-slate-300">{toFa(u.lengthMm)}</td>
                        <td className="p-2.5 text-center font-mono text-slate-300">{toFa(u.widthMm)}</td>
                        <td className="p-2.5 text-center font-mono font-bold text-primary">{toFa(u.count)} عدد</td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveUnit(u.id)}
                            className="text-rose-400 hover:text-rose-300 p-1"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* سطر افزودن قلم */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2 border-t border-dashed border-white/10">
                <div className="sm:col-span-2">
                  <Input
                    placeholder="نام قطعه (کاور هود یا شلف دیواری)..."
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    className="bg-slate-950 border-white/15 h-8 text-xs font-semibold"
                  />
                </div>
                <div>
                  <Input
                    type="number"
                    placeholder="طول (mm)"
                    value={newUnitLength}
                    onChange={(e) => setNewUnitLength(Number(e.target.value))}
                    className="bg-slate-950 border-white/15 h-8 text-xs font-mono text-center"
                  />
                </div>
                <div>
                  <Input
                    type="number"
                    placeholder="عرض (mm)"
                    value={newUnitWidth}
                    onChange={(e) => setNewUnitWidth(Number(e.target.value))}
                    className="bg-slate-950 border-white/15 h-8 text-xs font-mono text-center"
                  />
                </div>
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddUnit}
                    className="w-full h-8 text-xs font-bold text-primary border-primary/40 hover:bg-primary/20 gap-1"
                  >
                    <Plus className="size-3.5" />
                    افزودن قلم
                  </Button>
                </div>
              </div>
            </div>

            {/* بخش ۳: لینک رندر و نیازمندی‌های ویژه */}
            <div className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-white/10 space-y-4">
              <h2 className="text-sm font-black text-white flex items-center gap-2 border-b border-white/10 pb-3">
                <Sparkles className="size-4 text-primary" />
                فایل‌های رندر ۳ بعدی، یراق‌آلات و نیازمندی‌های ساخت
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">
                    لینک رندر سه‌بعدی یا نقشه اجرایی (گوگل‌درایو، دراپ‌باکس یا سایت):
                  </label>
                  <Input
                    placeholder="https://drive.google.com/file/..."
                    value={renderUrl}
                    onChange={(e) => setRenderUrl(e.target.value)}
                    className="bg-slate-950 border-white/15 h-10 text-xs font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1.5">
                    بودجه برآوردی پروژه (ریال):
                  </label>
                  <Input
                    type="number"
                    step="50000000"
                    value={estimatedBudget}
                    onChange={(e) => setEstimatedBudget(Number(e.target.value) || 0)}
                    className="bg-slate-950 border-white/15 h-10 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">
                  توضیحات تکمیلی، کد رنگ ورق‌ها و برند یراق‌آلات مد نظر:
                </label>
                <Textarea
                  rows={2}
                  placeholder="مثال: درب‌ها هایگلاس ترک AGT مات کد ۶۰۱، لولاها تماماً بلوم آرام‌بند، صفحه HPL ۵ سانت طرح کورین مشکی..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="bg-slate-950 border-white/15 text-xs resize-none"
                />
              </div>
            </div>

            {/* دکمه ارسال نهایی */}
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                size="lg"
                disabled={isSubmitting}
                onClick={handleSubmit}
                className="w-full sm:w-auto px-10 h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm gap-2 shadow-xl shadow-primary/30"
              >
                <Send className="size-4" />
                {isSubmitting ? "در حال ثبت و صدور کد..." : "ثبت نهایی و دریافت کد رهگیری طراح (DSGN)"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
