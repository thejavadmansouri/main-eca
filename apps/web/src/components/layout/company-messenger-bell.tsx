"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  MessageSquare,
  ArrowUpRight,
  Users,
  ChevronLeft,
  BellOff,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getChatUnreadSummary } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useFallbackPoll } from "@/lib/use-live-events";
import { faTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

const KNOWN_CHANNEL_META = new Map<string, { name: string; icon: string; desc: string }>([
  ["general", { name: "عمومی و اعلانات کاردو", icon: "📢", desc: "اطلاعیه‌ها و هماهنگی سازمانی" }],
  ["workshop", { name: "کارگاه، CNC و تولید چوب", icon: "🔨", desc: "برش، نوار لبه، CNC و مونتاژ" }],
  ["sales", { name: "فروش، بازرگانی و CRM", icon: "💼", desc: "پیگیری سفارشات و مشتریان" }],
  ["warehouse", { name: "انبار متریال و پرتی‌ها", icon: "📦", desc: "ورود ورق MDF و یراق‌آلات" }],
  ["installers", { name: "نصاب‌ها و تحویل در محل", icon: "📐", desc: "هماهنگی اعزام نصاب و نصب پروژه" }],
  ["design", { name: "آتلیه طراحی و رندر ۳D", icon: "🎨", desc: "مدل‌سازی سه‌بعدی و نقشه‌های شاپ" }],
]);

export function CompanyMessengerBell() {
  const userId = useAuthStore((s) => s.user?.id);
  const pollInterval = useFallbackPoll(20_000);
  // خوانده‌نشده‌های واقعی: کانال‌ها با کرسر خواندن و پیام‌های مستقیم با isRead
  const summaryQ = useQuery({
    queryKey: ["chat-unread-summary", userId],
    enabled: !!userId,
    queryFn: getChatUnreadSummary,
    refetchInterval: pollInterval,
    retry: false,
  });

  const channels = summaryQ.data?.channels ?? [];
  const direct = summaryQ.data?.direct ?? [];
  const totalUnread = summaryQ.data?.totalUnread ?? 0;
  const directUnread = direct.reduce((sum, d) => sum + d.unread, 0);

  const displayChannels = React.useMemo(() => {
    return channels.map((c) => {
      const fb = KNOWN_CHANNEL_META.get(c.channelId);
      const kind = c.kind ?? (c.channelId.startsWith("group:") ? "group" : "default");
      return {
        id: c.channelId,
        kind,
        name: c.name || fb?.name || c.channelId,
        icon: c.icon || fb?.icon || (kind === "group" ? "👥" : "💬"),
        desc: c.description || fb?.desc || "گروه کاری سازمانی",
        unread: c.unread ?? 0,
        isMuted: c.isMuted === true,
        lastMessage: c.lastMessage ?? null,
      };
    });
  }, [channels]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "relative h-7 px-2.5 flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-all shadow-2xs cursor-pointer",
            totalUnread > 0
              ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
              : "border-border/80 bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
          )}
          title={
            totalUnread > 0
              ? `پیام‌رسان سازمانی — ${toFa(totalUnread)} پیام خوانده‌نشده`
              : "پیام‌رسان و چت سازمانی شرکت"
          }
        >
          <MessageSquare className="size-3.5 shrink-0 text-primary" />
          <span className="hidden sm:inline-block">پیام‌رسان</span>
          {totalUnread > 0 && (
            <span className="flex min-w-4 h-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white shadow-xs">
              {toFa(totalUnread > 99 ? "99+" : totalUnread)}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-84 p-0 shadow-lg border-border/80">
        {/* هدر دراپ‌داون پیام‌رسان */}
        <div className="flex items-center justify-between border-b px-3.5 py-2.5 bg-muted/40">
          <div className="flex items-center gap-2">
            <div className="flex size-6 items-center justify-center rounded-md bg-primary/15 text-primary">
              <MessageSquare className="size-3.5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-foreground">پیام‌رسان سازمانی شرکت</h3>
              <p className="text-[10px] text-muted-foreground">کانال‌های کاری و گفتگوهای پرسنل</p>
            </div>
          </div>

          {summaryQ.isError ? (
            <Badge variant="destructive" className="text-[10px] h-4.5 px-1.5">
              خطا
            </Badge>
          ) : summaryQ.isLoading ? (
            <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5">
              در حال دریافت
            </Badge>
          ) : totalUnread > 0 ? (
            <Badge variant="destructive" className="text-[10px] h-4.5 px-1.5 font-mono">
              {toFa(totalUnread)} خوانده‌نشده
            </Badge>
          ) : (
            <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
              بدون پیام جدید
            </Badge>
          )}
        </div>

        {/* لیست کانال‌های سازمانی و گروه‌ها با آخرین پیام و شمار خوانده‌نشده */}
        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {summaryQ.isLoading ? (
            <div className="p-4 text-center text-xs text-muted-foreground">در حال دریافت گفتگوها…</div>
          ) : summaryQ.isError ? (
            <div role="alert" className="p-4 text-center text-xs space-y-2">
              <p className="text-rose-600 font-bold">
                {(summaryQ.error as any)?.status === 403
                  ? "شما مجوز دسترسی به پیام‌رسان را ندارید."
                  : "خطا در دریافت اطلاعات پیام‌رسان از سرور."}
              </p>
              {(summaryQ.error as any)?.status !== 403 && (
                <Button variant="outline" size="sm" onClick={() => summaryQ.refetch()}>
                  تلاش مجدد
                </Button>
              )}
            </div>
          ) : displayChannels.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              هنوز کانال یا گفتگویی ثبت نشده است.
            </div>
          ) : displayChannels.map((ch) => {
            const lastMsg = ch.lastMessage;
            const unread = ch.unread;

            return (
              <Link
                key={ch.id}
                href={`/admin/chat?channel=${encodeURIComponent(ch.id)}`}
                prefetch={false}
                className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-muted/60 transition-colors group text-right cursor-pointer"
              >
                <span className="text-base shrink-0 mt-0.5">{ch.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate flex items-center gap-1">
                      <span className="truncate">{ch.name}</span>
                      {ch.isMuted && (
                        <BellOff
                          className="size-3 shrink-0 text-muted-foreground"
                          aria-label="بی‌صدا شده"
                        />
                      )}
                      {ch.kind === "group" && (
                        <span className="text-[9px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-1 rounded font-bold shrink-0">
                          گروه
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {unread > 0 && (
                        <span className="rounded-full bg-rose-600 px-1.5 text-[9px] font-black text-white">
                          {toFa(unread)}
                        </span>
                      )}
                      {lastMsg && (
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {faTime(lastMsg.createdAt)}
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {lastMsg
                      ? `${lastMsg.senderName || "همکار"}: ${lastMsg.content || (lastMsg.hasAttachments ? "پیوست" : "")}`
                      : ch.desc}
                  </p>
                </div>
                <ChevronLeft className="size-3.5 text-muted-foreground/50 group-hover:text-primary self-center shrink-0 transition-transform group-hover:-translate-x-0.5" />
              </Link>
            );
          })}
        </div>

        {/* پیام‌های مستقیم خوانده‌نشده */}
        {directUnread > 0 && (
          <div className="border-t border-border/80 px-3 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-bold text-foreground">
                <Users className="size-3.5 text-primary" />
                {toFa(direct.length)} گفتگوی مستقیم با پیام جدید
              </span>
              <span className="rounded-full bg-rose-600 px-1.5 text-[9px] font-black text-white">
                {toFa(directUnread)}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {direct.slice(0, 3).map((d) => (
                <Link
                  key={d.userId}
                  href={`/admin/chat?direct=${encodeURIComponent(d.userId)}`}
                  prefetch={false}
                  className="inline-flex items-center gap-1 rounded-md bg-muted/60 hover:bg-primary/10 hover:text-primary px-2 py-0.5 text-[10px] font-bold transition-colors"
                >
                  <span>{d.fullName}</span>
                  <span className="text-rose-600 font-mono">({toFa(d.unread)})</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* دکمه ورود به پیام‌رسان کامل */}
        <div className="p-2 border-t border-border/80 bg-muted/20">
          <Button
            asChild
            size="sm"
            className="w-full h-8 text-xs font-bold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs cursor-pointer"
          >
            <Link href="/admin/chat" prefetch={false}>
              <span>ورود به پیام‌رسان کامل شرکت</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
