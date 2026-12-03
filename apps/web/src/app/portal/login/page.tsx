"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Crown,
  KeyRound,
  Lock,
  Phone,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Factory,
} from "lucide-react";
import { sendPortalOtp, loginPortalOtp, loginPortalPassword, setPortalToken } from "@/lib/api";

export default function PortalLoginPage() {
  const router = useRouter();

  const [authMode, setAuthMode] = React.useState<"otp" | "password">("otp");
  const [mobile, setMobile] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [otpCode, setOtpCode] = React.useState("");
  const [otpSent, setOtpSent] = React.useState(false);

  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      await sendPortalOtp(mobile);
      setOtpCode("");
      setOtpSent(true);
    } catch (err: any) {
      setErrorMessage(err.message || "خطا در ارسال کد تایید. لطفاً شماره موبایل را بررسی کنید.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await loginPortalOtp(mobile, otpCode);
      setPortalToken(res.token);
      router.push("/portal");
    } catch (err: any) {
      setErrorMessage(err.message || "کد تایید وارد شده نامعتبر یا منقضی است.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await loginPortalPassword(mobile, password);
      setPortalToken(res.token);
      router.push("/portal");
    } catch (err: any) {
      setErrorMessage(err.message || "شماره موبایل یا رمز عبور اشتباه است.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-950 text-white flex flex-col justify-center items-center p-4 relative overflow-hidden" dir="rtl">
      {/* Background Ambient Glow */}
      <div className="absolute top-1/4 -right-20 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-zinc-900/90 backdrop-blur-xl border border-zinc-800 rounded-3xl p-8 shadow-2xl space-y-6 relative z-10">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 mb-2 shadow-inner">
            <Crown className="w-9 h-9" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">پرتال مشتریان و همکاران کاردو</h1>
          <p className="text-xs text-zinc-400">
            سامانه سلف‌سرویس اختصاصی استعلام برش MDF، پیگیری آنلاین تولید و کیف‌پول وفاداری
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 bg-zinc-800/80 p-1.5 rounded-2xl border border-zinc-700/50">
          <button
            type="button"
            onClick={() => {
              setAuthMode("otp");
              setErrorMessage(null);
            }}
            className={`py-2 text-xs font-bold rounded-xl transition-all ${
              authMode === "otp"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            رمز یکبارمصرف پیامکی
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode("password");
              setErrorMessage(null);
            }}
            className={`py-2 text-xs font-bold rounded-xl transition-all ${
              authMode === "password"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            ورود با رمز ثابت
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs p-3.5 rounded-2xl flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* OTP Mode */}
        {authMode === "otp" && (
          <>
            {!otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="portal-mobile" className="text-xs font-bold text-zinc-300 block">شماره تلفن همراه:</label>
                  <div className="relative">
                    <input
                      id="portal-mobile" type="tel" autoComplete="tel" dir="ltr"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="09121234567"
                      required
                      className="w-full bg-zinc-800/90 border border-zinc-700 rounded-2xl px-4 py-3 text-sm text-white font-mono placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                    <Phone className="w-4 h-4 text-zinc-400 absolute left-4 top-3.5" />
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    کد فعال‌سازی ۶ رقمی به این شماره پیامک خواهد شد.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isLoading || !mobile}
                  className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-sm shadow-lg shadow-amber-500/25 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isLoading ? "در حال ارسال پیامک..." : "دریافت کد تأیید"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label htmlFor="portal-code" className="text-xs font-bold text-zinc-300">کد تأیید:</label>
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="text-[11px] text-amber-400 hover:underline"
                    >
                      ویرایش شماره ({mobile})
                    </button>
                  </div>
                  <input
                    id="portal-code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="کد پیامک‌شده"
                    required
                    maxLength={6}
                    className="w-full bg-zinc-800/90 border border-zinc-700 rounded-2xl px-4 py-3 text-center text-lg tracking-widest text-amber-400 font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading || !otpCode}
                  className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-sm shadow-lg shadow-amber-500/25 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isLoading ? "در حال اعتبارسنجی..." : "ورود به پرتال مشتری"}
                  <CheckCircle2 className="w-4 h-4" />
                </button>
              </form>
            )}
          </>
        )}

        {/* Password Mode */}
        {authMode === "password" && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="portal-mobile" className="text-xs font-bold text-zinc-300 block">شماره تلفن همراه:</label>
              <div className="relative">
                <input
                  id="portal-mobile" type="tel" autoComplete="tel" dir="ltr"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="09121234567"
                  required
                  className="w-full bg-zinc-800/90 border border-zinc-700 rounded-2xl px-4 py-3 text-sm text-white font-mono placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <Phone className="w-4 h-4 text-zinc-400 absolute left-4 top-3.5" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="portal-password" className="text-xs font-bold text-zinc-300 block">رمز عبور پرتال:</label>
              <div className="relative">
                <input
                  id="portal-password" type="password" autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  required
                  className="w-full bg-zinc-800/90 border border-zinc-700 rounded-2xl px-4 py-3 text-sm text-white font-mono placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
                <Lock className="w-4 h-4 text-zinc-400 absolute left-4 top-3.5" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !mobile || !password}
              className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-sm shadow-lg shadow-amber-500/25 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isLoading ? "در حال بررسی اطلاعات..." : "ورود به پرتال"}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Footer info */}
        <div className="pt-2 text-center border-t border-zinc-800/80">
          <p className="text-[11px] text-zinc-500">
            طراحی شده با کاردو OS ویژه کارگاه‌های خدماتی چوب و دکوراسیون
          </p>
        </div>
      </div>
    </div>
  );
}
