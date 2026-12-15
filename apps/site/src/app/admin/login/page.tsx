"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Layers, Loader2, ShieldCheck } from "lucide-react";
import { login } from "@/lib/api";
import { useSiteAuthStore } from "@/lib/auth-store";
import { ApiException } from "@/lib/api-error-messages";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";

const schema = z.object({
  username: z.string().min(1, "نام کاربری الزامی است"),
  password: z.string().min(1, "رمز عبور الزامی است"),
});

type FormValues = z.infer<typeof schema>;

export default function SiteAdminLoginPage() {
  const router = useRouter();
  const setAuth = useSiteAuthStore((s) => s.setAuth);
  const token = useSiteAuthStore((s) => s.token);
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

  React.useEffect(() => {
    const t = setTimeout(() => setHydrated(true), 0);
    return () => clearTimeout(t);
  }, []);

  React.useEffect(() => {
    if (hydrated && token) router.replace("/admin");
  }, [hydrated, token, router]);

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const res = await login(values.username, values.password);
      setAuth(res.access_token, res.user);
      router.replace("/admin");
    } catch (e) {
      if (e instanceof ApiException) {
        setError(e.message);
      } else {
        setError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
      }
    }
  };

  if (!hydrated) return null;

  return (
    <div className="pc-hero-stage flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center gap-2.5 text-center text-white">
          <span className="flex size-13 items-center justify-center rounded-2xl border border-white/15 bg-[#071F24]/80 text-[#EBAA84]">
            <Layers className="size-6" aria-hidden />
          </span>
          <h1 className="text-2xl font-black text-white">
            ورود به پنل مدیریت سایت
          </h1>
          <p className="text-xs text-[#CBE2E3]">
            مدیریت محتوا و مقالات، سفارش‌های آنلاین، بنرها و تنظیمات فروشگاه
          </p>
        </div>

        <div className="kardo-card border-[#D88C63]/50 p-6 shadow-2xl sm:p-7">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <label htmlFor="username" className="text-xs font-extrabold text-[#0C333A]">
                نام کاربری مدیر سایت
              </label>
              <Input
                id="username"
                autoComplete="username"
                placeholder="admin"
                className="rounded-xl"
                {...register("username")}
              />
              {errors.username && (
                <p className="text-xs text-destructive">{errors.username.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="text-xs font-extrabold text-[#0C333A]">
                رمز عبور
              </label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                className="rounded-xl"
                {...register("password")}
              />
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="pc-btn pc-btn-copper mt-2 w-full py-3"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  در حال ورود به پنل…
                </>
              ) : (
                "ورود به پنل مدیریت سایت"
              )}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t pt-3.5 text-xs text-muted-foreground">
            <Link
              href="/shop"
              className="inline-flex items-center gap-1 font-bold text-[#0C333A] hover:text-[#B8643B]"
            >
              <ArrowRight className="size-3.5" aria-hidden />
              بازگشت به فروشگاه
            </Link>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3.5 text-[#1D7A5F]" aria-hidden />
              دسترسی مدیر سایت
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
