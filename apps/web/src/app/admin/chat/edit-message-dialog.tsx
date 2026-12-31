import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { editInternalMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

export type EditTarget = { id: string; content: string; hasAttachments: boolean };

export function EditMessageDialog({ message, onClose, onSaved }: {
  message: EditTarget;
  onClose: () => void;
  onSaved: (result: Awaited<ReturnType<typeof editInternalMessage>>) => void;
}) {
  const [text, setText] = useState(message.content);
  const edit = useMutation({
    mutationFn: () => editInternalMessage(message.id, text.trim()),
    onSuccess: onSaved,
  });
  const valid = (message.hasAttachments || !!text.trim()) && text.trim() !== message.content.trim();
  const save = () => {
    if (valid && !edit.isPending) edit.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !edit.isPending) onClose(); }}>
      <DialogContent dir="rtl" className="sm:max-w-md" showCloseButton={!edit.isPending}>
        <DialogHeader>
          <DialogTitle>ویرایش پیام</DialogTitle>
          <DialogDescription>
            {message.hasAttachments ? "پیوست‌ها حفظ می‌شوند. می‌توانید توضیح پیام را هم پاک کنید." : "پس از ذخیره، پیام با برچسب «ویرایش‌شده» نمایش داده می‌شود."}
          </DialogDescription>
        </DialogHeader>
        <textarea
          aria-label="متن پیام برای ویرایش"
          rows={4}
          className="min-h-24 max-h-[45dvh] resize-y rounded-xl border bg-background p-3 text-sm leading-7 focus-visible:outline-2 focus-visible:outline-primary"
          value={text}
          disabled={edit.isPending}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              save();
            }
          }}
        />
        {edit.error && <p role="alert" className="text-xs text-destructive">{edit.error.message || "ویرایش پیام انجام نشد."}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={edit.isPending} onClick={onClose}>انصراف</Button>
          <Button disabled={!valid || edit.isPending} onClick={save}>
            {edit.isPending ? "در حال ذخیره…" : "ذخیره تغییرات"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
