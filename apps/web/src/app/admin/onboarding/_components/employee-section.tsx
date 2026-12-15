"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, Plus, Users, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { createEmployee } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { EmployeeRow } from "@/lib/types";
import { toFa } from "@/lib/format";

interface EmployeeSectionProps {
  employees: EmployeeRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onContinueSetup: () => void;
  isFormOpen: boolean;
  setIsFormOpen: (open: boolean) => void;
}

export function EmployeeSection({
  employees,
  isLoading,
  isError,
  onRetry,
  onContinueSetup,
  isFormOpen,
  setIsFormOpen,
}: EmployeeSectionProps) {
  const qc = useQueryClient();
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [personnelCode, setPersonnelCode] = React.useState("");
  const [nationalId, setNationalId] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [jobTitle, setJobTitle] = React.useState("اپراتور کارگاه");

  React.useEffect(() => {
    if (isFormOpen && !personnelCode) {
      setPersonnelCode(`P-${1001 + employees.length}`);
    }
  }, [isFormOpen, employees.length, personnelCode]);

  const createMut = useMutation({
    mutationFn: () =>
      createEmployee({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        personnelCode: personnelCode.trim(),
        nationalId: nationalId.trim(),
        mobile: mobile.trim(),
        jobTitle: jobTitle.trim() || "پرسنل",
      }),
    onSuccess: (created) => {
      toast.success(`پرونده پرسنلی «${created.firstName} ${created.lastName}» ثبت شد`);
      qc.invalidateQueries({ queryKey: ["employees"] });
      setFirstName("");
      setLastName("");
      setPersonnelCode("");
      setNationalId("");
      setMobile("");
      setJobTitle("اپراتور کارگاه");
      setIsFormOpen(false);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "ثبت پرسنل ناموفق بود");
    },
  });

  const canSubmit =
    firstName.trim() &&
    lastName.trim() &&
    personnelCode.trim() &&
    nationalId.trim() &&
    mobile.trim() &&
    jobTitle.trim();

  return (
    <section
      id="onboarding-step-employees"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 border border-indigo-500/20">
            <Users className="size-4.5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-foreground">
              ۵. ثبت پرسنل کارگاه و فروش
            </h2>
            <p className="text-xs text-muted-foreground">
              تعریف پرونده کارمندی برای انتساب حساب کاربری، کارتابل و حقوق
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-bold gap-1">
            <BadgeCheck className="size-3.5 text-indigo-600" />
            {toFa(employees.length)} پرسنل
          </Badge>
          <Button
            size="sm"
            variant={isFormOpen ? "outline" : "default"}
            onClick={() => setIsFormOpen(!isFormOpen)}
            className="text-xs font-bold gap-1"
          >
            <Plus className="size-3.5" />
            {isFormOpen ? "بستن فرم" : "ثبت پرسنل جدید"}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">در حال بارگذاری لیست پرسنل...</p>
      ) : isError ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          تلاش دوباره
        </Button>
      ) : employees.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {employees.slice(0, 8).map((emp) => (
            <Badge key={emp.id} variant="secondary" className="text-xs py-1 px-2.5">
              {emp.firstName} {emp.lastName} ({emp.personnelCode})
            </Badge>
          ))}
        </div>
      ) : null}

      {isFormOpen && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="onb-emp-first" className="text-xs font-bold">نام *</Label>
              <Input
                id="onb-emp-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="مهدی"
                className="h-9 text-xs bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="onb-emp-last" className="text-xs font-bold">نام خانوادگی *</Label>
              <Input
                id="onb-emp-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="رضایی"
                className="h-9 text-xs bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="onb-emp-code" className="text-xs font-bold">کد پرسنلی *</Label>
              <Input
                id="onb-emp-code"
                dir="ltr"
                value={personnelCode}
                onChange={(e) => setPersonnelCode(e.target.value)}
                placeholder="P-1001"
                className="h-9 text-xs font-mono bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="onb-emp-nid" className="text-xs font-bold">کد ملی *</Label>
              <Input
                id="onb-emp-nid"
                dir="ltr"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                placeholder="0012345678"
                className="h-9 text-xs font-mono bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="onb-emp-mobile" className="text-xs font-bold">موبایل *</Label>
              <Input
                id="onb-emp-mobile"
                dir="ltr"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="09120000000"
                className="h-9 text-xs font-mono bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="onb-emp-job" className="text-xs font-bold">سمت شغلی *</Label>
              <Input
                id="onb-emp-job"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="اپراتور CNC / انباردار"
                className="h-9 text-xs bg-card"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              disabled={!canSubmit || createMut.isPending}
              onClick={() => createMut.mutate()}
              className="text-xs font-bold"
            >
              {createMut.isPending ? "در حال ثبت..." : "ثبت پرونده پرسنل"}
            </Button>
          </div>
        </div>
      )}

      {employees.length > 0 && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            onClick={onContinueSetup}
            className="text-xs font-bold gap-1"
          >
            ادامه به تعریف حساب کارگران
            <ArrowLeft className="size-3.5" />
          </Button>
        </div>
      )}
    </section>
  );
}
