"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  MessageSquare,
  ArrowUpRight,
  Hash,
  Users,
  Sparkles,
  ChevronLeft,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getChannelMessages } from "@/lib/api";
import { faTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

const CORPORATE_CHANNELS = [
  { id: "general", name: "عمومی و اعلانات", icon: "📢", desc: "اطلاعیه‌ها و هماهنگی سازمانی" },
  { id: "workshop", name: "کارگاه و خط تولید چوب", icon: "🔨", desc: "برش، نوار لبه، CNC و مونتاژ" },
  { id: "sales", name: "فروش و بازرگانی", icon: "💼", desc: "پیگیری سفارشات و مشتریان" },
  { id: "warehouse", name: "انبار متریال و پرتی", icon: "📦", desc: "ورود ورق MDF و یراق‌آلات" },
];

export function CompanyMessengerBell() {
  // دریافت پیام‌های کانال عمومی جهت بررسی پیام‌های زنده
  const generalQuery = useQuery({
    queryKey: ["channel-messages", "general"],
    queryFn: () => getChannelMessages("general"),
    refetchInterval: 25_000,
    retry: false,
  });

  // دریافت پیام‌های کانال کارگاه
  const workshopQuery = useQuery({
    queryKey: ["channel-messages", "workshop"],
    queryFn: () => getChannelMessages("workshop"),
    refetchInterval: 30_000,
    retry: false,
  });

  const generalMsgs = (generalQuery.data || []) as any[];
  const workshopMsgs = (workshopQuery.data || []) as any[];

  // پیام‌های خوانده‌نشده فرضی یا تعداد پیام‌های اخیر
  const latestGeneral = generalMsgs[generalMsgs.length - 1];
  const latestWorkshop = workshopMsgs[workshopMsgs.length - 1];
  const totalRecent = (generalMsgs.length > 0 ? 1 : 0) + (workshopMsgs.length > 0 ? 1 : 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "relative h-7 px-2.5 flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-all shadow-2xs cursor-pointer",
            totalRecent > 0
              ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
              : "border-border/80 bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
          )}
          title="پیام‌رسان و چت سازمانی شرکت"
        >
          <MessageSquare className="size-3.5 shrink-0 text-primary" />
          <span className="hidden sm:inline-block">پیام‌رسان</span>
          {totalRecent > 0 && (
            <span className="flex size-2 rounded-full bg-primary animate-pulse" />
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

          <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
            {toFa(CORPORATE_CHANNELS.length)} کانال
          </Badge>
        </div>

        {/* لیست کانال‌های سازمانی با آخرین پیام */}
        <div className="p-2 space-y-1">
          {CORPORATE_CHANNELS.map((ch) => {
            const lastMsg = ch.id === "general" ? latestGeneral : ch.id === "workshop" ? latestWorkshop : null;
            return (
              <Link
                key={ch.id}
                href={`/admin/chat?channel=${ch.id}`}
                className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-muted/60 transition-colors group text-right cursor-pointer"
              >
                <span className="text-base shrink-0 mt-0.5">{ch.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
                      {ch.name}
                    </span>
                    {lastMsg && (
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {faTime(lastMsg.createdAt)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {lastMsg ? `${lastMsg.sender?.fullName || "همکار"}: ${lastMsg.content}` : ch.desc}
                  </p>
                </div>
                <ChevronLeft className="size-3.5 text-muted-foreground/50 group-hover:text-primary self-center shrink-0 transition-transform group-hover:-translate-x-0.5" />
              </Link>
            );
          })}
        </div>

        {/* دکمه ورود به پیام‌رسان کامل */}
        <div className="p-2 border-t border-border/80 bg-muted/20">
          <Button
            asChild
            size="sm"
            className="w-full h-8 text-xs font-bold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs cursor-pointer"
          >
            <Link href="/admin/chat">
              <span>ورود به پیام‌رسان کامل شرکت</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
