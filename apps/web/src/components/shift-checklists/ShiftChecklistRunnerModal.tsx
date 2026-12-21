"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MessageSquare,
  Moon,
  Save,
  Sun,
} from "lucide-react";

import {
  SHIFT_CHECKLIST_TRIGGER_LABELS,
  submitShiftChecklist,
  type ActiveShiftChecklist,
  type ShiftChecklistTrigger,
} from "@/lib/shift-checklists-api";
import { ApiException } from "@/lib/api-error-messages";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type ChecklistModalFilter = ShiftChecklistTrigger | "ALL";

interface ChecklistDraftState {
  items: Record<string, { checked: boolean; note: string }>;
  note: string;
  expandedNotes: Record<string, boolean>;
}

function buildInitialDrafts(
  checklists: ActiveShiftChecklist[],
): Record<string, ChecklistDraftState> {
  const map: Record<string, ChecklistDraftState> = {};
  for (const cl of checklists) {
    const items: Record<string, { checked: boolean; note: string }> = {};
    const expandedNotes: Record<string, boolean> = {};
    for (const item of cl.items) {
      items[item.id] = {
        checked: Boolean(item.checked),
        note: item.note ?? "",
      };
      if (item.requiresNote || (item.note && item.note.trim().length > 0)) {
        expandedNotes[item.id] = true;
      }
    }
    map[cl.templateId] = {
      items,
      note: cl.note ?? "",
      expandedNotes,
    };
  }
  return map;
}

export function ShiftChecklistRunnerModal({
  open,
  onOpenChange,
  workDate,
  actorName,
  stationCode,
  deviceType = "STATION_TABLET",
  triggerFilter = "ALL",
  checklists,
  onCompletedAndContinue,
  continueLabel,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workDate: string;
  actorName?: string;
  stationCode?: string | null;
  deviceType?: "MOBILE" | "STATION_TABLET" | "WEB";
  triggerFilter?: ChecklistModalFilter;
  checklists: ActiveShiftChecklist[];
  onCompletedAndContinue?: () => void;
  continueLabel?: string;
  onSubmitted?: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const filtered = React.useMemo(() => {
    if (triggerFilter === "ALL") return checklists;
    return checklists.filter((c) => c.trigger === triggerFilter);
  }, [checklists, triggerFilter]);

  const [drafts, setDrafts] = React.useState<Record<string, ChecklistDraftState>>(
    () => buildInitialDrafts(checklists),
  );
  const [activeTemplateId, setActiveTemplateId] = React.useState<string>("");

  React.useEffect(() => {
    if (!open) return;
    setDrafts(buildInitialDrafts(checklists));
    const firstPending = filtered.find((c) => c.status !== "COMPLETED");
    setActiveTemplateId(firstPending?.templateId ?? filtered[0]?.templateId ?? "");
  }, [open, checklists, filtered]);

  const activeChecklist =
    filtered.find((c) => c.templateId === activeTemplateId) ?? filtered[0] ?? null;

  const submitMutation = useMutation({
    mutationFn: async (args: {
      checklist: ActiveShiftChecklist;
      finalize: boolean;
      continueAfter?: boolean;
    }) => {
      const draft = drafts[args.checklist.templateId];
      const payloadItems = args.checklist.items.map((item) => ({
        templateItemId: item.id,
        checked: draft?.items[item.id]?.checked ?? false,
        note: draft?.items[item.id]?.note?.trim() || null,
      }));
      return submitShiftChecklist(args.checklist.templateId, {
        workDate,
        stationCode: stationCode ?? null,
        deviceType,
        note: draft?.note?.trim() || null,
        finalize: args.finalize,
        items: payloadItems,
      });
    },
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["shift-checklists-my-active"] });
      queryClient.invalidateQueries({ queryKey: ["shift-checklists-runs"] });
      queryClient.invalidateQueries({ queryKey: ["shift-checklists-templates"] });
      queryClient.invalidateQueries({ queryKey: ["shift-checklists-count"] });
      onSubmitted?.();

      if (vars.finalize) {
        toast({
          title: "چک‌لیست با موفقیت ثبت شد",
          description: vars.checklist.title,
        });
        const remaining = filtered.filter(
          (c) =>
            c.templateId !== vars.checklist.templateId &&
            c.status !== "COMPLETED",
        );
        if (remaining.length > 0) {
          setActiveTemplateId(remaining[0].templateId);
        } else if (vars.continueAfter && onCompletedAndContinue) {
          onOpenChange(false);
          onCompletedAndContinue();
        } else {
          onOpenChange(false);
        }
      } else {
        toast({
          title: "پیش‌نویس ذخیره شد",
          description: `${toFa(res.checkedCount)} از ${toFa(res.totalCount)} مورد تیک خورده است.`,
        });
      }
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت چک‌لیست",
        description:
          err instanceof ApiException ? err.message : "ثبت چک‌لیست ناموفق بود.",
      });
    },
  });

  const toggleItem = (templateId: string, itemId: string) => {
    setDrafts((prev) => {
      const current = prev[templateId] ?? { items: {}, note: "", expandedNotes: {} };
      const existing = current.items[itemId] ?? { checked: false, note: "" };
      return {
        ...prev,
        [templateId]: {
          ...current,
          items: {
            ...current.items,
            [itemId]: { ...existing, checked: !existing.checked },
          },
        },
      };
    });
  };

  const setItemNote = (templateId: string, itemId: string, note: string) => {
    setDrafts((prev) => {
      const current = prev[templateId] ?? { items: {}, note: "", expandedNotes: {} };
      const existing = current.items[itemId] ?? { checked: false, note: "" };
      return {
        ...prev,
        [templateId]: {
          ...current,
          items: {
            ...current.items,
            [itemId]: { ...existing, note },
          },
        },
      };
    });
  };

  const toggleNoteInput = (templateId: string, itemId: string) => {
    setDrafts((prev) => {
      const current = prev[templateId] ?? { items: {}, note: "", expandedNotes: {} };
      return {
        ...prev,
        [templateId]: {
          ...current,
          expandedNotes: {
            ...current.expandedNotes,
            [itemId]: !current.expandedNotes[itemId],
          },
        },
      };
    });
  };

  const setGeneralNote = (templateId: string, note: string) => {
    setDrafts((prev) => {
      const current = prev[templateId] ?? { items: {}, note: "", expandedNotes: {} };
      return {
        ...prev,
        [templateId]: { ...current, note },
      };
    });
  };

  const TriggerIcon =
    triggerFilter === "SHIFT_START"
      ? Sun
      : triggerFilter === "SHIFT_END"
        ? Moon
        : ClipboardCheck;

  const modalTitle =
    triggerFilter === "ALL"
      ? "چک‌لیست‌های شیفت امروز"
      : `چک‌لیست ${SHIFT_CHECKLIST_TRIGGER_LABELS[triggerFilter]}`;

  const activeDraft = activeChecklist ? drafts[activeChecklist.templateId] : null;
  const checkedCount = activeChecklist
    ? activeChecklist.items.filter(
        (i) => activeDraft?.items[i.id]?.checked ?? false,
      ).length
    : 0;
  const totalCount = activeChecklist?.items.length ?? 0;
  const progressPct = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="max-w-2xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden"
      >
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/70 text-start">
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                "flex size-10 items-center justify-center rounded-xl shrink-0",
                triggerFilter === "SHIFT_START"
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  : triggerFilter === "SHIFT_END"
                    ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400"
                    : "bg-primary/15 text-primary",
              )}
            >
              <TriggerIcon className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-bold">{modalTitle}</DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                {actorName ? `اپراتور: ${actorName} • ` : ""}
                {stationCode ? `ایستگاه: ${stationCode} • ` : ""}
                تاریخ: {toFa(workDate)}
              </DialogDescription>
            </div>
          </div>

          {filtered.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-3 pb-0.5">
              {filtered.map((cl) => {
                const isSelected = cl.templateId === activeChecklist?.templateId;
                const isDone = cl.status === "COMPLETED";
                return (
                  <button
                    key={cl.templateId}
                    type="button"
                    onClick={() => setActiveTemplateId(cl.templateId)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors shrink-0 min-h-[38px]",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : isDone
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-border bg-muted/40 text-foreground hover:bg-muted",
                    )}
                  >
                    {isDone && <CheckCircle2 className="size-3.5" />}
                    <span>{cl.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </DialogHeader>

        {activeChecklist ? (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-bold text-sm">{activeChecklist.title}</p>
                  {activeChecklist.isMandatory && (
                    <Badge variant="destructive" className="text-[10px]">
                      الزامی
                    </Badge>
                  )}
                  {activeChecklist.status === "COMPLETED" && (
                    <Badge className="bg-emerald-600 text-white text-[10px]">
                      تکمیل‌شده
                    </Badge>
                  )}
                </div>
                {activeChecklist.description && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {activeChecklist.description}
                  </p>
                )}
              </div>
              <div className="text-end shrink-0">
                <p className="text-xs font-bold tabular-nums">
                  {toFa(checkedCount)} از {toFa(totalCount)} مورد
                </p>
                <div className="mt-1 h-2 w-28 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeChecklist.items.map((item, idx) => {
                const state = activeDraft?.items[item.id] ?? {
                  checked: false,
                  note: "",
                };
                const showNote =
                  activeDraft?.expandedNotes[item.id] ||
                  item.requiresNote ||
                  state.note.trim().length > 0;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "rounded-xl border transition-colors p-3",
                      state.checked
                        ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                        : "border-border bg-card",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleItem(activeChecklist.templateId, item.id)}
                        className={cn(
                          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border-2 transition-colors min-w-[28px] min-h-[28px]",
                          state.checked
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-muted-foreground/40 bg-background hover:border-primary",
                        )}
                        aria-label={`تیک ${item.title}`}
                      >
                        {state.checked && <Check className="size-4 stroke-[3]" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleItem(activeChecklist.templateId, item.id)}
                        className="flex-1 text-start min-w-0 min-h-[40px]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "text-sm font-semibold",
                              state.checked && "line-through opacity-75",
                            )}
                          >
                            {toFa(idx + 1)}. {item.title}
                          </span>
                          {item.isRequired && (
                            <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-600">
                              الزامی
                            </Badge>
                          )}
                          {item.requiresNote && (
                            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600">
                              یادداشت الزامی
                            </Badge>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {item.description}
                          </p>
                        )}
                      </button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0"
                        onClick={() =>
                          toggleNoteInput(activeChecklist.templateId, item.id)
                        }
                        title="افزودن یادداشت"
                      >
                        <MessageSquare className="size-4 text-muted-foreground" />
                      </Button>
                    </div>

                    {showNote && (
                      <div className="mt-2.5 ps-10">
                        <Input
                          value={state.note}
                          onChange={(e) =>
                            setItemNote(
                              activeChecklist.templateId,
                              item.id,
                              e.target.value,
                            )
                          }
                          placeholder={
                            item.requiresNote
                              ? "یادداشت الزامی برای این مورد..."
                              : "توضیح یا گزارش کوتاه (اختیاری)..."
                          }
                          className="h-9 text-xs"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-semibold text-muted-foreground">
                توضیحات کلی این چک‌لیست (اختیاری)
              </label>
              <Textarea
                value={activeDraft?.note ?? ""}
                onChange={(e) =>
                  setGeneralNote(activeChecklist.templateId, e.target.value)
                }
                placeholder="اگر مورد خاص یا خرابی مشاهده کردید اینجا بنویسید..."
                rows={2}
                className="text-xs"
              />
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-muted-foreground">
            چک‌لیست فعالی برای نمایش در این بخش وجود ندارد.
          </div>
        )}

        <DialogFooter className="px-5 py-3.5 border-t border-border/70 bg-muted/20 flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {onCompletedAndContinue && continueLabel ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[42px]"
                onClick={() => {
                  onOpenChange(false);
                  onCompletedAndContinue();
                }}
              >
                {continueLabel}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[42px]"
                onClick={() => onOpenChange(false)}
              >
                بستن
              </Button>
            )}
          </div>

          {activeChecklist && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-[42px] gap-1.5"
                disabled={submitMutation.isPending}
                onClick={() =>
                  submitMutation.mutate({
                    checklist: activeChecklist,
                    finalize: false,
                  })
                }
              >
                <Save className="size-4" />
                ذخیره موقت
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-h-[42px] gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={submitMutation.isPending}
                onClick={() =>
                  submitMutation.mutate({
                    checklist: activeChecklist,
                    finalize: true,
                    continueAfter: Boolean(onCompletedAndContinue),
                  })
                }
              >
                {submitMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
                {onCompletedAndContinue ? "ثبت و ادامه" : "تأیید و تکمیل چک‌لیست"}
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
