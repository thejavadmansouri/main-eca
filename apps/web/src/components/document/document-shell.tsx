"use client";

import * as React from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import {
  COMMAND_GROUPS,
  COMMANDS,
  GROUP_COLOR,
  commandsOf,
  type CommandId,
  type CommandSpec,
} from "./commands";

/**
 * یک فرمان چطور به یک صفحه وصل می‌شود.
 *
 * `undefined` یعنی این سند آن فرمان را ندارد — دکمه سر جایش می‌ماند و خاموش
 * می‌شود. این عمدی است: اگر دکمه‌ها با نوع سند جابه‌جا شوند، فروشنده هر بار
 * باید از نو دنبالشان بگردد و کارِ کیبوردی بی‌معنی می‌شود.
 */
export interface CommandBinding {
  run: () => void;
  /** بازنویسیِ برچسب برای همین سند — مثلاً «ثبت اصلاح» به‌جای «ثبت سند». */
  label?: string;
  /** موقتاً غیرفعال (مثلاً سبد خالی)، ولی همچنان متعلق به این سند. */
  disabled?: boolean;
  /** در حال اجرا — دکمه قفل می‌شود. */
  pending?: boolean;
}

export type CommandMap = Partial<Record<CommandId, CommandBinding>>;

export interface DocumentShellProps {
  /** نامِ سند، مثل «فاکتور فروش». روی نوار وضعیت می‌نشیند. */
  title: string;
  /** شماره‌ی سند — خالی برای سندِ ثبت‌نشده. */
  number?: string | null;
  /** وضعیت خوانا: «پیش‌نویس»، «روی فاکتور ۱۰۲۳۹»، … */
  state?: string | null;
  /**
   * سندی که به یک فاکتورِ ثبت‌شده قفل است، همین نوار را کهربایی می‌کند.
   *
   * جای یک کادرِ هشدارِ جداگانه را می‌گیرد: آن کادر سه سطر ارتفاع می‌گرفت و
   * هر بار وسطِ صفحه می‌نشست، در حالی که تنها کاری که باید بکند این است که
   * از گوشه‌ی چشم بگوید «اینجا فروشِ عادی نیست».
   */
  tone?: "normal" | "warning";
  commands: CommandMap;
  /** تکه‌های نوار وضعیت (کاربر، انبار، تاریخ…). */
  status?: React.ReactNode;
  /** نوار پایین — کلیدهای مخصوصِ همین صفحه. */
  keystrip?: React.ReactNode;
  /**
   * وقتی false است، هیچ کلیدی گرفته نمی‌شود.
   *
   * لازم است چون صفحه‌ها پنجره‌های خودشان را دارند و کلیدِ سراسری نباید از
   * پشتِ یک پنجره‌ی باز شلیک کند.
   */
  keysEnabled?: boolean;
  children: React.ReactNode;
}

/**
 * پوسته‌ی مشترکِ همه‌ی سندها.
 *
 * چرا وجود دارد: تا حالا هر صفحه نوار دکمه‌ی خودش را می‌ساخت، با کلیدهای
 * خودش، و «چاپ» در فاکتور یک جا بود و در پیش‌فاکتور جای دیگر. این پوسته
 * جدولِ فرمان‌ها (`commands.ts`) را می‌گیرد و همه‌جا یک نوار می‌سازد؛ صفحه
 * فقط می‌گوید کدام فرمان چه‌کار می‌کند.
 */
export function DocumentShell({
  title,
  number,
  state,
  tone = "normal",
  commands,
  status,
  keystrip,
  keysEnabled = true,
  children,
}: DocumentShellProps) {
  const isProposed = useKardoDesignMode() === "proposed";
  /*
   * فرمان‌ها در یک ref آینه می‌شوند تا شنونده‌ی کلید فقط یک بار بسته شود.
   * بدون این، هر رندرِ صفحه‌ی فروش (که با هر حرفِ تایپ‌شده اتفاق می‌افتد)
   * شنونده را برمی‌داشت و دوباره می‌بست.
   */
  const ref = React.useRef(commands);
  // بعد از هر رندر تازه می‌شود؛ تا وقتی کاربر کلیدی بزند، مقدارِ روز است.
  React.useEffect(() => { ref.current = commands; });

  React.useEffect(() => {
    if (!keysEnabled) return;

    const onKey = (e: KeyboardEvent) => {
      const typing = isTyping(e.target);

      for (const spec of allCommands) {
        if (!spec.match(e)) continue;

        /*
         * کلیدِ تنها (Insert، Delete) وقتی مکان‌نما داخل یک خانه‌ی متنی است
         * نباید فرمانِ سند را بزند — Delete آنجا یعنی پاک‌کردنِ یک حرف، نه
         * حذفِ ردیفِ فاکتور. کلیدهای F و ترکیبی این محدودیت را ندارند: آن‌ها
         * در هیچ خانه‌ای معنای تایپی ندارند.
         */
        if (typing && !isSafeWhileTyping(e)) return;

        const b = ref.current[spec.id];
        /*
         * فرمانی که این سند ندارد، کلیدش هم نباید بگیرد — ولی جلوی مرورگر
         * را هم نمی‌گیریم. Ctrl+P روی صفحه‌ای که «چاپ» ندارد باید همان چاپِ
         * مرورگر باشد، نه هیچ‌کاری.
         */
        if (!b || b.disabled || b.pending) return;

        e.preventDefault();
        b.run();
        return;
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keysEnabled]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isProposed ? (
        <ProposedDocumentBar
          title={title}
          number={number}
          state={state}
          tone={tone}
          commands={commands}
          status={status}
        />
      ) : (
        <div
          className={cn(
            "flex shrink-0 items-center gap-3 border-b",
            tone === "warning" && "border-warning/60 bg-warning/15",
          )}
        >
          <CommandBar commands={commands} />

          <div
            className={cn(
              "flex items-center gap-3 overflow-x-auto whitespace-nowrap pe-3 text-xs",
              tone === "warning" ? "text-warning" : "text-muted-foreground",
            )}
          >
            <span className={cn("font-bold", tone === "normal" && "text-foreground")}>
              {title}
            </span>
            {number ? (
              <span>
                شماره:{" "}
                <b className={cn("tabular-nums", tone === "normal" && "text-foreground")}>
                  {number}
                </b>
              </span>
            ) : null}
            {state ? <span>{state}</span> : null}
            {status}
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>

      {keystrip}
    </div>
  );
}

const PRIMARY_POS_COMMAND_IDS: CommandId[] = [
  "new",
  "find",
  "party",
  "quotes",
  "quickReturn",
  "print",
  "help",
];

function ProposedDocumentBar({
  title,
  number,
  state,
  tone,
  commands,
  status,
}: {
  title: string;
  number?: string | null;
  state?: string | null;
  tone: "normal" | "warning";
  commands: CommandMap;
  status?: React.ReactNode;
}) {
  const primarySpecs = PRIMARY_POS_COMMAND_IDS.map((id) =>
    COMMANDS.find((c) => c.id === id),
  ).filter((c): c is CommandSpec => !!c);

  const primarySet = new Set<CommandId>(PRIMARY_POS_COMMAND_IDS);
  const overflowGroups = COMMAND_GROUPS.map((group) => ({
    group,
    items: commandsOf(group).filter((spec) => !primarySet.has(spec.id) && commands[spec.id]),
  })).filter((g) => g.items.length > 0);

  return (
    <div
      dir="rtl"
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5",
        tone === "warning" ? "bg-amber-500/12 border-amber-500/40" : "bg-card",
      )}
    >
      {/* راست: عنوان سند + وضعیت + انبار */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className="rounded-[6px] bg-primary/12 px-2 py-0.5 font-bold text-[#0B5550] dark:text-[#5EEAD4]">
          {title}
        </span>
        {number ? (
          <span className="font-mono font-bold tabular-nums text-foreground">
            #{number}
          </span>
        ) : null}
        {state ? (
          <span className="text-[11.5px] text-muted-foreground truncate max-w-[260px]">
            {state}
          </span>
        ) : null}
        {status ? (
          <div className="hidden xl:flex items-center gap-2.5 border-s border-border ps-2.5 text-[11.5px] text-muted-foreground">
            {status}
          </div>
        ) : null}
      </div>

      {/* چپ: فرمان‌های کلیدی با برچسب واضح + منوی کشویی سایر عملیات */}
      <div
        role="toolbar"
        aria-label="فرمان‌های سند"
        className="flex flex-wrap items-center gap-1"
      >
        {primarySpecs.map((spec) => {
          const binding = commands[spec.id];
          const off = !binding || binding.disabled || binding.pending;
          const Icon = spec.icon;
          const label = binding?.label ?? spec.label;
          return (
            <Button
              key={spec.id}
              type="button"
              variant="ghost"
              size="sm"
              disabled={off}
              onClick={() => binding?.run()}
              title={`${label} — ${spec.keyLabel}`}
              className="h-7 gap-1.5 rounded-[7px] px-2 text-[11.5px] font-medium text-foreground/90 hover:bg-primary/10 hover:text-primary disabled:opacity-35"
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="hidden sm:inline">{label}</span>
              <kbd className="hidden md:inline rounded border border-border bg-muted px-1 py-0 text-[9.5px] font-mono text-muted-foreground">
                {spec.keyLabel}
              </kbd>
            </Button>
          );
        })}

        {overflowGroups.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 rounded-[7px] px-2.5 text-[11.5px] font-semibold"
              >
                <MoreHorizontal className="size-3.5" />
                <span>سایر عملیات</span>
                <ChevronDown className="size-3 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 p-1.5 text-xs">
              {overflowGroups.map((g, gi) => (
                <React.Fragment key={g.group}>
                  {gi > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="px-2 py-1 text-[10.5px] font-bold text-muted-foreground">
                    {g.group}
                  </DropdownMenuLabel>
                  {g.items.map((spec) => {
                    const binding = commands[spec.id];
                    const off = !binding || binding.disabled || binding.pending;
                    const Icon = spec.icon;
                    return (
                      <DropdownMenuItem
                        key={spec.id}
                        disabled={off}
                        onClick={() => binding?.run()}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-[6px] cursor-pointer",
                          spec.destructive && "text-destructive focus:text-destructive",
                        )}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <Icon className="size-3.5" />
                          <span>{binding?.label ?? spec.label}</span>
                        </span>
                        <kbd className="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {spec.keyLabel}
                        </kbd>
                      </DropdownMenuItem>
                    );
                  })}
                </React.Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

const allCommands = COMMAND_GROUPS.flatMap(commandsOf);

function CommandBar({ commands }: { commands: CommandMap }) {
  return (
    <div
      className="flex shrink-0 items-center gap-0.5 overflow-x-auto px-2 py-1"
      role="toolbar"
      aria-label="فرمان‌های سند"
    >
      {COMMAND_GROUPS.map((group, i) => (
        <div key={group} role="group" aria-label={group} className="flex items-center gap-0.5">
          {/* فاصله‌ی گروه‌ها فقط یک خطِ نازک است — نه قاب، نه عنوان. */}
          {i > 0 && <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />}
          {commandsOf(group).map((spec) => (
            <CommandButton
              key={spec.id}
              spec={spec}
              binding={commands[spec.id]}
              color={GROUP_COLOR[group]}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function CommandButton({
  spec,
  binding,
  color,
}: {
  spec: CommandSpec;
  binding?: CommandBinding;
  /** رنگِ گروه — چراییِ رنگی‌بودن کنار GROUP_COLOR نوشته شده. */
  color: string;
}) {
  // نبودنِ binding = این سند چنین فرمانی ندارد. دکمه می‌ماند، خاموش.
  const off = !binding || binding.disabled || binding.pending;
  const Icon = spec.icon;

  return (
    <button
      type="button"
      disabled={off}
      onClick={() => binding?.run()}
      title={`${binding?.label ?? spec.label} — ${spec.keyLabel}`}
      aria-label={binding?.label ?? spec.label}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded",
        "transition-colors disabled:cursor-not-allowed disabled:opacity-30",
        spec.primary
          ? "bg-primary text-primary-foreground enabled:hover:brightness-95"
          : cn(color, "enabled:hover:bg-accent/15"),
        // خاموش‌ها بی‌رنگ می‌شوند تا رنگ فقط یعنی «این در دسترس است».
        off && !spec.primary && "text-muted-foreground",
        spec.destructive && !spec.primary && "text-destructive/80 enabled:hover:text-destructive",
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

/** مکان‌نما داخل یک خانه‌ی متنی است؟ */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

/** کلیدهایی که داخل خانه‌ی متنی هم بی‌خطرند: F1..F12 و هر ترکیبِ مُدیفایردار. */
function isSafeWhileTyping(e: KeyboardEvent): boolean {
  return /^F\d{1,2}$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey;
}
