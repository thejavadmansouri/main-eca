"use client";

import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MessageSquare, Send, Users, MessagesSquare } from "lucide-react";
import { toast } from "sonner";

import { getStaffOptions, listChatGroups, sendInternalMessage } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface SharePageChatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageTitle: string;
  pageUrl: string;
}

export function SharePageChatDialog({
  open,
  onOpenChange,
  pageTitle,
  pageUrl,
}: SharePageChatDialogProps) {
  const [targetMode, setTargetMode] = React.useState<"direct" | "channel">("direct");
  const [recipientId, setRecipientId] = React.useState("");
  const [channelId, setChannelId] = React.useState("");
  const [note, setNote] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setNote(`سلام، لطفاً این بخش را بررسی کنید:\n${pageTitle}\n${pageUrl}`);
  }, [open, pageTitle, pageUrl]);

  const staffQ = useQuery({
    queryKey: ["staff-options"],
    queryFn: getStaffOptions,
    enabled: open,
  });

  const groupsQ = useQuery({
    queryKey: ["chat-groups"],
    queryFn: listChatGroups,
    enabled: open && targetMode === "channel",
  });

  const sendMut = useMutation({
    mutationFn: () =>
      sendInternalMessage({
        recipientId: targetMode === "direct" ? recipientId : undefined,
        channelId: targetMode === "channel" ? channelId : undefined,
        content: note.trim(),
      }),
    onSuccess: () => {
      toast.success("پیام با پیوند این صفحه در پیام‌رسان کاردو ارسال شد");
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast.error(err?.message || "ارسال پیام ناموفق بود");
    },
  });

  const canSubmit =
    note.trim().length > 0 &&
    ((targetMode === "direct" && Boolean(recipientId)) ||
      (targetMode === "channel" && Boolean(channelId))) &&
    !sendMut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <MessageSquare className="size-4 text-primary" />
            ارسال سریع در پیام‌رسان کاردو
          </DialogTitle>
          <DialogDescription className="text-xs">
            ارسال لینک مستقیم «{pageTitle}» به همکار یا گروه کاری
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-1">
            <Button
              type="button"
              size="sm"
              variant={targetMode === "direct" ? "default" : "ghost"}
              onClick={() => setTargetMode("direct")}
              className="h-7 flex-1 gap-1.5 text-xs"
            >
              <Users className="size-3.5" />
              همکار (مستقیم)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={targetMode === "channel" ? "default" : "ghost"}
              onClick={() => setTargetMode("channel")}
              className="h-7 flex-1 gap-1.5 text-xs"
            >
              <MessagesSquare className="size-3.5" />
              گروه / کانال
            </Button>
          </div>

          {targetMode === "direct" ? (
            <div className="space-y-1.5">
              <Label className="text-xs">انتخاب همکار</Label>
              <Select value={recipientId} onValueChange={setRecipientId}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="همکار مورد نظر را انتخاب کنید..." />
                </SelectTrigger>
                <SelectContent>
                  {(staffQ.data ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} (@{u.username} - {ROLE_LABELS[u.role] || u.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs">انتخاب گروه یا کانال</Label>
              <Select value={channelId} onValueChange={setChannelId}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="گروه یا کانال را انتخاب کنید..." />
                </SelectTrigger>
                <SelectContent>
                  {(groupsQ.data ?? []).map((g) => (
                    <SelectItem key={g.channelId} value={g.channelId}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">متن پیام</Label>
            <Textarea
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="text-xs leading-relaxed"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            انصراف
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmit}
            onClick={() => sendMut.mutate()}
            className="gap-1.5"
          >
            <Send className="size-3.5" />
            {sendMut.isPending ? "در حال ارسال..." : "ارسال پیام"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
