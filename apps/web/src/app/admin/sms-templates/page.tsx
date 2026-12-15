"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquareText, RotateCcw, Save, Send, Sparkles, SlidersHorizontal } from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { getSmsTemplates, updateSmsTemplate } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { ApiException } from "@/lib/api-error-messages";
import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SmsConfigPanel } from "../settings/sms-config-panel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toFa } from "@/lib/format";
import type { SmsTemplate } from "@/lib/types";

/** برچسب‌های فارسی برای متغیرهای هوشمند پیامک */
const VAR_LABELS: Record<string, string> = {
  customer: "+ نام مشتری",
  shop: "+ نام کارگاه",
  balance: "+ مانده حساب",
  amount: "+ مبلغ تراکنش",
  chequeNumber: "+ شماره چک صیادی",
  dueDate: "+ تاریخ سررسید",
  invoiceNumber: "+ شماره فاکتور",
  product: "+ نام متریال / کالا",
  orderNumber: "+ شماره سفارش",
  status: "+ وضعیت سفارش",
  trackingCode: "+ کد رهگیری",
};

/** مقادیر نمونه برای پیش‌نمایش ارسال آزمایشی */
const SAMPLE_VALUES: Record<string, string> = {
  customer: "علیرضا رضایی",
  shop: "صنایع چوب کاردو",
  balance: "۴۵٬۰۰۰٬۰۰۰",
  amount: "۱۲۰٬۰۰۰٬۰۰۰",
  chequeNumber: "۸۷۶۵۴۳۲۱",
  dueDate: "۱۴۰۵/۰۳/۱۵",
  invoiceNumber: "INV-1405-082",
  product: "ورق هایگلاس سفید AGT",
  orderNumber: "ORD-9412",
  status: "تکمیل برش و تحویل به مونتاژ",
  trackingCode: "KD-88310",
};

/** محاسبه استاندارد تعداد کاراکتر و بخش‌های پیامک فارسی (Unicode/GSM) */
function getSmsParts(len: number): { chars: number; parts: number } {
  if (len === 0) return { chars: 0, parts: 0 };
  if (len <= 70) return { chars: len, parts: 1 };
  return { chars: len, parts: Math.ceil(len / 67) };
}

/** جای‌گذاری متغیرها با مقادیر نمونه در پیش‌نمایش */
function renderSample(body: string): string {
  return body.replace(/\{(\w+)\}/g, (whole, name: string) => SAMPLE_VALUES[name] ?? whole);
}

function TemplateEditor({
  template,
  onSaved,
}: {
  template: SmsTemplate;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = React.useState(template.title);
  const [body, setBody] = React.useState(template.body);
  const [isActive, setIsActive] = React.useState(template.isActive);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const saved = React.useRef({
    title: template.title,
    body: template.body,
    isActive: template.isActive,
  });

  const dirty =
    title !== saved.current.title ||
    body !== saved.current.body ||
    isActive !== saved.current.isActive;

  const saveMut = useMutation({
    mutationFn: () =>
      updateSmsTemplate(template.id, {
        ...(title !== saved.current.title ? { title } : {}),
        ...(body !== saved.current.body ? { body } : {}),
        ...(isActive !== saved.current.isActive ? { isActive } : {}),
      }),
    onSuccess: (r) => {
      saved.current = { title: r.title, body: r.body, isActive: r.isActive };
      setTitle(r.title);
      setBody(r.body);
      setIsActive(r.isActive);
      toast({ title: "قالب ذخیره شد", description: r.title });
      onSaved();
    },
    onError: (e: unknown) => {
      const msg = e instanceof ApiException ? e.message : "خطا در ذخیره‌ی قالب";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  const { chars, parts } = getSmsParts(body.length);
  const sampleBody = renderSample(body);

  const insertVariable = (varName: string) => {
    const el = textareaRef.current;
    const tag = `{${varName}}`;
    if (!el) {
      setBody((prev) => prev + " " + tag);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const nextBody = body.substring(0, start) + tag + body.substring(end);
    setBody(nextBody);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    }, 0);
  };

  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`title-${template.id}`} className="text-xs font-bold text-foreground">
            عنوان قالب پیامک
          </Label>
          <Input
            id={`title-${template.id}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 text-xs"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label className="text-xs font-bold text-foreground">شناسه سیستمی قالب (کلید یکتا)</Label>
          <div className="h-9 px-3 flex items-center rounded-lg border border-border bg-muted/40 font-mono text-xs text-muted-foreground" dir="ltr">
            {template.key}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={`body-${template.id}`} className="text-xs font-bold text-foreground">
            متن پیامک ارسالی
          </Label>

          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                parts > 2
                  ? "bg-rose-500/10 text-rose-600 border border-rose-500/30"
                  : "bg-muted text-muted-foreground border border-border/60"
              }`}
            >
              {toFa(chars)} کاراکتر • {toFa(parts)} پیامک
            </span>

            {template.defaultBody ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setBody(template.defaultBody!)}
                disabled={body === template.defaultBody || saveMut.isPending}
                title="بازگرداندن متن به مقدار اولیه‌ی سیستم"
              >
                <RotateCcw className="size-3" />
                متن پیش‌فرض
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-primary border-primary/30 hover:bg-primary/10"
              onClick={() => setPreviewOpen(true)}
            >
              <Send className="size-3" />
              پیش‌نمایش آزمایشی
            </Button>
          </div>
        </div>

        <Textarea
          ref={textareaRef}
          id={`body-${template.id}`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          className="text-xs leading-relaxed font-sans"
        />
      </div>

      {/* چیپ‌های کلیک‌پذیر متغیرها */}
      {template.vars && template.vars.length > 0 ? (
        <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-muted/30 border border-border/60">
          <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
            <Sparkles className="size-3 text-amber-500" />
            افزودن متغیر هوشمند (با کلیک، در محل نشانگر درج می‌شود):
          </span>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {template.vars.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => insertVariable(v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background text-primary hover:bg-primary hover:text-primary-foreground border border-primary/30 text-xs font-bold transition-all shadow-2xs active:scale-95"
                title={`درج متغیر {${v}} در متن`}
              >
                {VAR_LABELS[v] || `+ ${v}`}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t border-border/60 pt-3">
        <div className="flex items-center gap-2">
          <Switch
            id={`active-${template.id}`}
            checked={isActive}
            onCheckedChange={setIsActive}
          />
          <Label htmlFor={`active-${template.id}`} className="text-xs font-semibold cursor-pointer">
            ارسال خودکار این پیامک فعال باشد
          </Label>
        </div>

        <Button
          size="sm"
          onClick={() => saveMut.mutate()}
          disabled={!dirty || saveMut.isPending}
          className="h-8 gap-1.5 px-4 bg-primary text-primary-foreground font-bold text-xs"
        >
          {saveMut.isPending ? (
            <LoadingState className="py-0" />
          ) : (
            <>
              <Save className="size-3.5" />
              ذخیره تغییرات
            </>
          )}
        </Button>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">پیش‌نمایش زنده پیامک «{title}»</DialogTitle>
            <DialogDescription className="text-xs">
              نمونه واقعی پیامکی که به گوشی مشتری ارسال خواهد شد (شبیه‌سازی متغیرها).
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl rounded-ss-sm bg-primary/10 border border-primary/20 p-4 text-xs leading-relaxed text-foreground font-sans">
            {sampleBody}
          </div>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
            <span>تعداد پیامک تخمینی:</span>
            <span className="font-bold text-foreground font-mono">
              {toFa(getSmsParts(sampleBody.length).chars)} کاراکتر • {toFa(getSmsParts(sampleBody.length).parts)} پیامک
            </span>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPreviewOpen(false)} className="text-xs">
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** داخلِ صفحه‌ی میزبان سرتیترِ خودش را نشان نمی‌دهد. */
export function SmsTemplatesPanel({ embedded }: { embedded?: boolean } = {}) {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const isAdmin = user?.role === "ADMIN";

  const q = useQuery({
    queryKey: ["sms-templates"],
    queryFn: getSmsTemplates,
  });

  if (!user || !["ADMIN", "MANAGER"].includes(user.role)) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>دسترسی غیرمجاز</AlertTitle>
          <AlertDescription>
            ویرایش قالب‌های پیامک فقط برای نقش‌های ADMIN و MANAGER است.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const templatesContent = q.isLoading ? (
    <LoadingState label="در حال بارگذاری قالب‌ها..." />
  ) : q.isError ? (
    <ErrorState
      message="خطا در بارگذاری قالب‌های پیامک"
      onRetry={() => q.refetch()}
    />
  ) : (
    <Card className="border-border/80 shadow-xs overflow-hidden">
      <Accordion type="single" collapsible defaultValue={q.data?.[0]?.id} className="w-full">
        {q.data?.map((t) => {
          const { chars, parts } = getSmsParts(t.body.length);
          return (
            <AccordionItem key={t.id} value={t.id} className="px-4 border-b border-border/70 last:border-b-0">
              <AccordionTrigger className="hover:no-underline py-3.5">
                <div className="flex items-center justify-between w-full pl-3 gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-xs text-foreground text-right">{t.title || "بدون عنوان"}</span>
                    <Badge
                      variant={t.isActive ? "default" : "secondary"}
                      className="text-[10px] h-4.5 px-1.5"
                    >
                      {t.isActive ? "فعال" : "غیرفعال"}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2 mr-auto font-mono text-[11px] text-muted-foreground">
                    <span className="hidden sm:inline bg-muted px-2 py-0.5 rounded-md text-[10px]">
                      {toFa(chars)} کاراکتر • {toFa(parts)} پیامک
                    </span>
                    <span className="hidden md:inline text-[10px]" dir="ltr">
                      {t.key}
                    </span>
                  </div>
                </div>
              </AccordionTrigger>
              <AccordionContent className="pb-4">
                <TemplateEditor
                  template={t}
                  onSaved={() => qc.invalidateQueries({ queryKey: ["sms-templates"] })}
                />
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </Card>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        compact={embedded}
        title="قالب‌ها و تنظیمات درگاه پیامک"
        description="متن پیامک‌های خودکار و پیکربندی API ارائه‌دهنده پیامک"
        icon={MessageSquareText}
      />

      {isAdmin && !embedded ? (
        <Tabs defaultValue="templates" className="w-full">
          <TabsList>
            <TabsTrigger value="templates" className="gap-1.5 text-xs font-bold">
              <MessageSquareText className="size-3.5" />
              قالب‌های پیامک
            </TabsTrigger>
            <TabsTrigger value="gateway" className="gap-1.5 text-xs font-bold">
              <SlidersHorizontal className="size-3.5" />
              تنظیمات درگاه و API
            </TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="mt-4">
            {templatesContent}
          </TabsContent>

          <TabsContent value="gateway" className="mt-4">
            <SmsConfigPanel compact />
          </TabsContent>
        </Tabs>
      ) : (
        templatesContent
      )}
    </div>
  );
}

/** مسیرِ مستقل — پیوندهای قدیمی نباید بشکنند. */
export default function SmsTemplatesPage() {
  return <SmsTemplatesPanel />;
}
