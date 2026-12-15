"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Save, Shield, UserCheck } from "lucide-react";

import {
  setUserActiveStatus,
  setUserSiteAccess,
  updateUserPassword,
  updateUserRole,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { Role, User } from "@/lib/types";

interface EditStaffDialogProps {
  user: User | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditStaffDialog({ user, open, onOpenChange }: EditStaffDialogProps) {
  const qc = useQueryClient();

  const [role, setRole] = React.useState<Role>("STAFF");
  const [canManageSite, setCanManageSite] = React.useState(false);
  const [isActive, setIsActive] = React.useState(true);
  const [newPassword, setNewPassword] = React.useState("");
  const [showPwd, setShowPwd] = React.useState(true);

  React.useEffect(() => {
    if (user) {
      setRole(user.role);
      setCanManageSite(!!user.canManageSite);
      setIsActive(user.isActive !== false);
      setNewPassword("");
    }
  }, [user]);

  const updateRoleMut = useMutation({
    mutationFn: (r: Role) => (user ? updateUserRole(user.id, { role: r }) : Promise.reject()),
  });

  const updatePasswordMut = useMutation({
    mutationFn: (p: string) =>
      user ? updateUserPassword(user.id, { password: p }) : Promise.reject(),
  });

  const updateSiteMut = useMutation({
    mutationFn: (site: boolean) =>
      user ? setUserSiteAccess(user.id, site) : Promise.reject(),
  });

  const updateActiveMut = useMutation({
    mutationFn: (act: boolean) =>
      user ? setUserActiveStatus(user.id, act) : Promise.reject(),
  });

  const isSaving =
    updateRoleMut.isPending ||
    updatePasswordMut.isPending ||
    updateSiteMut.isPending ||
    updateActiveMut.isPending;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    try {
      if (role !== user.role) {
        await updateRoleMut.mutateAsync(role);
      }
      if (canManageSite !== !!user.canManageSite) {
        await updateSiteMut.mutateAsync(canManageSite);
      }
      if (isActive !== (user.isActive !== false)) {
        await updateActiveMut.mutateAsync(isActive);
      }
      if (newPassword.trim()) {
        if (newPassword.trim().length < 6) {
          toast.error("کلمه عبور جدید باید حداقل ۶ کاراکتر باشد.");
          return;
        }
        await updatePasswordMut.mutateAsync(newPassword.trim());
      }

      toast.success(`تغییرات پرسنل «${user.fullName || user.username}» ذخیره گردید.`);
      qc.invalidateQueries({ queryKey: ["users"] });
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err instanceof ApiException ? err.message : "خطا در بروزرسانی اطلاعات پرسنل");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" dir="rtl">
        <DialogHeader className="text-right border-b pb-3">
          <DialogTitle className="text-base font-black flex items-center gap-2">
            <UserCheck className="size-5 text-emerald-600" />
            ویرایش پرونده پرسنل و دسترسی‌ها
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {user?.fullName} ({user?.username})
          </DialogDescription>
        </DialogHeader>

        <form autoComplete="off" onSubmit={handleSave} className="space-y-4 pt-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">نقش سازمانی</Label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger className="h-8.5 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="ADMIN">مدیر ارشد (دسترسی کامل سیستم)</SelectItem>
                <SelectItem value="MANAGER">مدیر تولید و کارگاه</SelectItem>
                <SelectItem value="STAFF">اپراتور کارگاه / نصاب / راننده</SelectItem>
                <SelectItem value="SALES">کارشناس فروش و سفارشات</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold flex items-center gap-1">
              <KeyRound className="size-3 text-muted-foreground" />
              تغییر کلمه عبور (اختیاری)
            </Label>
            <div className="relative">
              <Input
                type={showPwd ? "text" : "password"}
                name="edit-staff-new-secret"
                dir="ltr"
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="در صورت عدم تغییر، خالی بگذارید (حداقل ۶ کاراکتر)"
                className="h-8.5 text-xs font-mono pe-9"
              />
              <button
                type="button"
                onClick={() => setShowPwd((s) => !s)}
                title={showPwd ? "مخفی کردن رمز" : "نمایش رمز"}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPwd ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-2.5 bg-muted/20">
            <div className="space-y-0.5">
              <Label className="text-xs font-bold">دسترسی به سایت و سفارشات آنلاین</Label>
              <p className="text-[11px] text-muted-foreground">مشاهده لیدها و سفارشات سایت</p>
            </div>
            <Switch checked={canManageSite} onCheckedChange={setCanManageSite} />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-2.5 bg-muted/20">
            <div className="space-y-0.5">
              <Label className="text-xs font-bold">وضعیت حساب کاربری</Label>
              <p className="text-[11px] text-muted-foreground">امکان ورود به سیستم</p>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>

          <DialogFooter className="gap-2 pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSaving}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5"
            >
              <Save className="size-3.5" />
              {isSaving ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
