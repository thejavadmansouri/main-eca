"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Loader2,
  User,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  Scissors,
  Layers,
  Calculator,
  Sparkles,
  Factory,
} from "lucide-react";
import { login } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { landingPathForRole } from "@/lib/nav";
import { ApiException } from "@/lib/api-error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { TechnicalBlueprintBg } from "@/components/wood/technical-blueprint-bg";

const schema = z.object({
  username: z.string().min(1, "نام کاربری الزامی است"),
  password: z.string().min(1, "رمز عبور الزامی است"),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  /*
    از query string خوانده می‌شود نه از state، چون apiFetch با یک ریدایرکتِ کاملِ
    مرورگر به اینجا می‌آید و هیچ state ای زنده نمی‌ماند.
  */
  const [sessionReplaced, setSessionReplaced] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);

  React.useEffect(() => {
    setSessionReplaced(
      new URLSearchParams(window.location.search).get("reason") === "session"
    );
  }, []);

  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const [hydrated, setHydrated] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: "", password: "" },
  });

  React.useEffect(() => setHydrated(true), []);

  React.useEffect(() => {
    if (hydrated && token) router.replace(landingPathForRole(user?.role));
  }, [hydrated, token, user, router]);

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const res = await login(values.username, values.password);
      setAuth(res.access_token, res.user);
      router.replace(landingPathForRole(res.user?.role));
    } catch (e) {
      if (e instanceof ApiException) {
        setError(e.message);
      } else {
        setError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
      }
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background p-4 sm:p-6 lg:p-10" dir="rtl">
      {/* پس‌زمینه نقشه فنی مهندسی برش ورق‌های MDF */}
      <TechnicalBlueprintBg />

      {/* کانتینر اصلی با گرید مدرن دوقلو (Showcase + Auth Card) */}
      <div className="relative z-10 w-full max-w-5xl">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
          
          {/* ستون راست (ویترین و هویت برند کارگاه کاردو) - مخصوص دسکتاپ */}
          <div className="hidden lg:flex lg:col-span-6 flex-col justify-between space-y-7 select-none">
            {/* لوگو و نام پلتفرم */}
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/20 bg-primary/10 text-primary text-xs font-semibold shadow-xs">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span>سامانه یکپارچه مهندسی و مدیریت تولید کاردو</span>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="relative group">
                  <div className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-primary to-blue-600 opacity-40 blur-md group-hover:opacity-60 transition duration-300" />
                  <img
                    src="/logo.png"
                    alt="کاردو"
                    className="relative h-14 w-14 rounded-2xl shadow-xl ring-1 ring-border/60 bg-card p-1.5 object-contain"
                  />
                </div>
                <div>
                  <h1 className="text-3xl font-black tracking-tight text-foreground font-sans">
                    کاردو <span className="text-primary text-lg font-bold font-mono">Warehouse OS</span>
                  </h1>
                  <p className="text-xs text-muted-foreground font-medium mt-0.5">
                    اتوماسیون صنعتی، بهینه‌سازی برش MDF و کنترل لحظه‌ای خطوط تولید
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground/90 pt-1">
                پلتفرم متمرکز صنایع چوب و کابینت؛ از محاسبات نقشه برش ورق (Cutlist) و فرمول ساخت (BOM)، تا رهگیری بارکدی قطعات، اتاق رنگ، حسابداری صنعتی و تحویل پروژه.
              </p>
            </div>

            {/* کارت‌های شناور معرفی امکانات کلیدی */}
            <div className="space-y-3">
              {/* کارت ۱: بهینه‌ساز کات‌رایت */}
              <div className="group flex items-center justify-between p-3.5 rounded-2xl border border-border/80 bg-card/60 backdrop-blur-md shadow-xs hover:border-primary/40 hover:bg-card/80 transition-all duration-300">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 ring-1 ring-amber-500/20 group-hover:scale-105 transition-transform">
                    <Scissors className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">بهینه‌ساز پیشرفته برش ورق (Cutlist & CNC)</h4>
                    <p className="text-3xs text-muted-foreground mt-0.5">محاسبه کمترین دورریز ورق و صدور خروجی OptiCut</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-3xs font-mono font-bold text-emerald-600 border-emerald-500/30 bg-emerald-500/5">
                  بهره‌وری ۹۴٪
                </Badge>
              </div>

              {/* کارت ۲: ماتریس ایستگاه‌های کارگاهی */}
              <div className="group flex items-center justify-between p-3.5 rounded-2xl border border-border/80 bg-card/60 backdrop-blur-md shadow-xs hover:border-primary/40 hover:bg-card/80 transition-all duration-300">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600 ring-1 ring-blue-500/20 group-hover:scale-105 transition-transform">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">پایش لحظه‌ای ایستگاه‌ها (WIP Tracker)</h4>
                    <p className="text-3xs text-muted-foreground mt-0.5">کنترل همزمان خطوط برش، نوار لبه، CNC و مونتاژ</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-3xs font-mono font-bold text-blue-600 border-blue-500/30 bg-blue-500/5">
                  آنلاین
                </Badge>
              </div>

              {/* کارت ۳: حسابداری بهای تمام‌شده */}
              <div className="group flex items-center justify-between p-3.5 rounded-2xl border border-border/80 bg-card/60 backdrop-blur-md shadow-xs hover:border-primary/40 hover:bg-card/80 transition-all duration-300">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 group-hover:scale-105 transition-transform">
                    <Calculator className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">بهای تمام‌شده و سود لحظه‌ای سفارش (Job Costing)</h4>
                    <p className="text-3xs text-muted-foreground mt-0.5">تفکیک دقیق هزینه ورق MDF، یراق‌آلات، دستمزد و سربار</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-3xs font-mono font-bold text-primary border-primary/30 bg-primary/5">
                  دقت میلی‌متری
                </Badge>
              </div>
            </div>

            {/* پانویس سلامت سرور */}
            <div className="flex items-center justify-between pt-2 text-3xs text-muted-foreground border-t border-border/50">
              <span className="flex items-center gap-1.5 font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>پروتکل امنیتی TLS / رمزنگاری چندلایه‌ای داده‌ها</span>
              </span>
              <span className="font-mono">نسخه ۲.۴.۰ کارگاهی</span>
            </div>
          </div>

          {/* ستون چپ: کارت ورود شیشه‌ای مدرن (Glassmorphic Auth Card) */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto">
            {/* هدر مخصوص موبایل */}
            <div className="mb-6 flex flex-col items-center gap-2.5 text-center lg:hidden">
              <div className="relative group">
                <div className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-primary to-blue-600 opacity-30 blur-md" />
                <img
                  src="/logo.png"
                  alt="کاردو"
                  className="relative h-13 w-13 rounded-2xl shadow-xl ring-1 ring-border/60 bg-card p-1 object-contain"
                />
              </div>
              <div>
                <h1 className="text-2xl font-black text-foreground">کاردو</h1>
                <p className="text-xs font-medium text-muted-foreground mt-0.5">
                  سامانه مدیریت صنایع چوب و انبارداری
                </p>
              </div>
            </div>

            {/* کارت شیشه‌ای با عمق بصری بالا */}
            <div className="relative">
              {/* هاله تابش پشت کارت */}
              <div className="absolute -inset-1.5 rounded-3xl bg-gradient-to-b from-primary/20 via-blue-500/10 to-transparent opacity-70 blur-xl -z-10" />

              <Card className="rounded-3xl border border-white/20 dark:border-white/10 bg-card/85 dark:bg-card/75 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] backdrop-blur-2xl overflow-hidden p-6 sm:p-8">
                {/* سربرگ کارت لاگین */}
                <div className="space-y-1.5 pb-6 border-b border-border/60 text-right">
                  <div className="inline-flex items-center gap-1.5 text-3xs font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded-full border border-primary/20 mb-1">
                    <Factory className="size-3" />
                    <span>درگاه ورودی پرسنل و کارگاه</span>
                  </div>
                  <h2 className="text-xl font-black text-foreground">ورود به حساب کاربری</h2>
                  <p className="text-xs text-muted-foreground">
                    نام کاربری و کلمه عبور خود را جهت دسترسی وارد فرمایید
                  </p>
                </div>

                <div className="pt-6">
                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-right">
                    {/* پیام هشدار نشست همزمان */}
                    {sessionReplaced && (
                      <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs py-2.5">
                        <AlertDescription>
                          این حساب کاربری از دستگاه دیگری وارد شده است. جهت ادامه مجدداً وارد شوید.
                        </AlertDescription>
                      </Alert>
                    )}

                    {/* پیام خطا */}
                    {error && (
                      <Alert variant="destructive" className="text-xs py-2.5 animate-shake">
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    )}

                    {/* فیلد نام کاربری */}
                    <div className="space-y-1.5">
                      <label htmlFor="username" className="text-xs font-bold text-foreground flex items-center justify-between">
                        <span>نام کاربری</span>
                      </label>
                      <div className="relative">
                        <User className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/70 pointer-events-none" />
                        <Input
                          id="username"
                          autoComplete="username"
                          placeholder="نام کاربری"
                          className="h-10 ps-10 pe-3 text-xs rounded-xl bg-background/70 border-input hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                          {...register("username")}
                        />
                      </div>
                      {errors.username && (
                        <p className="text-3xs font-semibold text-destructive mt-1">
                          {errors.username.message}
                        </p>
                      )}
                    </div>

                    {/* فیلد رمز عبور */}
                    <div className="space-y-1.5">
                      <label htmlFor="password" className="text-xs font-bold text-foreground flex items-center justify-between">
                        <span>رمز عبور</span>
                      </label>
                      <div className="relative">
                        <Lock className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/70 pointer-events-none" />
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          className="h-10 ps-10 pe-9 text-xs rounded-xl bg-background/70 border-input hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                          {...register("password")}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          tabIndex={-1}
                          title={showPassword ? "مخفی‌سازی رمز" : "نمایش رمز"}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {errors.password && (
                        <p className="text-3xs font-semibold text-destructive mt-1">
                          {errors.password.message}
                        </p>
                      )}
                    </div>

                    {/* دکمه ورود پرقدرت با گرادینت */}
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="mt-3 w-full h-11 text-xs font-bold rounded-xl bg-gradient-to-r from-primary via-primary/95 to-blue-600 hover:from-primary/90 hover:to-blue-600/90 text-white shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all duration-200 active:scale-[0.99] gap-2 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>در حال تأیید هویت و ورود...</span>
                        </>
                      ) : (
                        <>
                          <span>ورود به سامانه کاردو</span>
                          <Sparkles className="h-3.5 w-3.5 opacity-80" />
                        </>
                      )}
                    </Button>
                  </form>
                </div>

                {/* پانویس امنیتی کارت لاگین */}
                <div className="mt-6 pt-4 border-t border-border/50 flex items-center justify-center gap-1.5 text-3xs text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>دسترسی امن فقط برای پرسنل و کاربران مجاز سیستم</span>
                </div>
              </Card>
            </div>

            <p className="mt-6 text-center text-3xs text-muted-foreground/80 font-mono">
              © {new Date().getFullYear()} KARDO WAREHOUSE OS — ALL RIGHTS RESERVED
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}
