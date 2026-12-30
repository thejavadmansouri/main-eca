"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { comparePayaFiles, defaultBankFormat, type BankFormat } from "./paya-review";

const templateKey = "kardo.hr.paya.format.v1";
const labels = {
  iban:"ستون شبا", amount:"ستون مبلغ ریال", status:"ستون وضعیت", reference:"ستون پیگیری",
  success:"مقدار موفق", failed:"مقدار ناموفق", returned:"مقدار برگشتی",
};
function readFormat():BankFormat {
  try {
    const raw = JSON.parse(localStorage.getItem(templateKey) || "null");
    if (raw && [",",";","\t"].includes(raw.separator) &&
        Object.keys(labels).every(key => typeof raw[key] === "string" && raw[key].length <= 80)) {
      return Object.fromEntries(Object.keys(defaultBankFormat).map(k=>[k,raw[k]])) as BankFormat;
    }
  } catch { /* Browser storage can be disabled. */ }
  return defaultBankFormat;
}

const rial = (value: number) => value.toLocaleString("fa-IR");

export function PayaReviewDialog({ year, month }: { year:number; month:number }) {
  const [format,setFormat] = useState<BankFormat>(defaultBankFormat);
  const [notice,setNotice] = useState("");
  function update(next:BankFormat) {
    setFormat(next);
    setNotice("");
    reset();
  }
  function save() {
    try {
      localStorage.setItem(templateKey,JSON.stringify(format));
      setNotice("قالب در همین مرورگر ذخیره شد.");
    } catch { setNotice("ذخیره در مرورگر ممکن نیست. قالب فعلی تا بستن پنجره قابل استفاده است."); }
  }
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState<File>();
  const [bank, setBank] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ReturnType<typeof comparePayaFiles>>();
  const [error, setError] = useState("");
  function reset() {
    setError("");
    setReport(undefined);
  }
  async function compare() {
    if (!original || !bank || busy) return;
    reset();
    if (!original.name.startsWith(`PAYA_PAYROLL_${year}_${String(month).padStart(2,"0")}_`)) {
      setError("فایل اصلی را با نام اولیهٔ خروجی همین دوره انتخاب کنید.");
      return;
    }
    if ([original,bank].some(f=>f.size > 4*1024*1024)) {
      setError("حداکثر حجم هر فایل ۴ مگابایت است.");
      return;
    }
    setBusy(true);
    try {
      const [sent, reply] = await Promise.all([original.text(),bank.text()]);
      setReport(comparePayaFiles(sent,reply,format));
    } catch (e) {
      setError(e instanceof Error ? e.message : "فایل خوانده نشد.");
    } finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" onClick={()=>{update(readFormat());setOpen(true);}}>تطبیق فایل پایا</Button>
    <Dialog open={open} onOpenChange={next=>{
      if (busy) return;
      if (!next) { setOriginal(undefined); setBank(undefined); reset(); }
      setOpen(next);
    }}>
      <DialogContent dir="rtl" className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>بررسی پاسخ واریز حقوق</DialogTitle>
          <DialogDescription>
            فقط دو فایل انتخاب‌شده روی همین دستگاه مقایسه می‌شوند. ثبت پرداخت و تغییر وضعیت فیش انجام نمی‌شود.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label>فایل اصلی پایای همین دوره
            <input className="block w-full rounded border p-2" type="file" accept=".csv" disabled={busy}
              onChange={e=>{setOriginal(e.target.files?.[0]);reset();}} />
          </label>
          <label>پاسخ تبدیل‌شده به CSV با کدگذاری UTF-8
            <input className="block w-full rounded border p-2" type="file" accept=".csv" disabled={busy}
              onChange={e=>{setBank(e.target.files?.[0]);reset();}} />
          </label>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer font-bold">ویرایش قالب پاسخ بانک</summary>
            <p className="my-3 text-xs leading-6">عنوان ستون‌ها را از سطر اول فایل وارد کنید. ترتیب آن‌ها مهم نیست. مقدار هر وضعیت باید با متن فایل یکسان باشد.</p>
            <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs">جداکننده
                <select className="rounded border bg-background p-2" value={format.separator}
                  onChange={e=>update({...format,separator:e.target.value})}>
                  <option value=",">کاما</option><option value=";">نقطه‌ویرگول</option><option value={"\t"}>تب</option>
                </select>
              </label>
              {(Object.keys(labels) as (keyof typeof labels)[]).map(k=>
                <label key={k} className="grid gap-1 text-xs">{labels[k]}
                  <input className="min-w-0 rounded border bg-background p-2" dir="auto" value={format[k]} maxLength={80}
                    onChange={e=>update({...format,[k]:e.target.value})}/>
                </label>)}
              <Button size="sm" disabled={Object.values(format).some(v=>!v)} onClick={save}>ذخیره قالب در مرورگر</Button>
              <Button variant="outline" size="sm" onClick={()=>update(defaultBankFormat)}>قالب پیش‌فرض</Button>
            </fieldset>
            {notice && <p role="status" className="mt-2 text-xs">{notice}</p>}
          </details>
          <p>مبلغ باید به ریال و بدون جداکننده باشد. برای هر واریز موفق شمارهٔ پیگیری یکتا لازم است.</p>
          <code dir="ltr" className="overflow-auto whitespace-pre rounded bg-muted p-2 text-left text-xs">{[format.iban,format.amount,format.status,format.reference].join(format.separator)}</code>
          {error && <p className="text-destructive" role="alert">{error}</p>}
          {report && <>
            <p role="status">{rial(report.count)} ردیف منطبق با جمع {rial(report.total)} ریال و {rial(report.exceptions.length)} مورد نیازمند بررسی</p>
            {report.exceptions.length > 0 && <div className="max-h-52 overflow-auto">
              <table className="w-full text-right text-xs">
                <thead className="sticky top-0 bg-muted"><tr><th>کد پرسنلی</th><th>پایان شبا</th><th>فایل</th><th>پاسخ</th><th>وضعیت</th></tr></thead>
                <tbody>{report.exceptions.map((r,i)=><tr key={i} className="border-b">
                  <td>{r.person || "—"}</td><td>{r.last4}</td><td>{r.amount ? rial(r.amount) : "—"}</td>
                  <td>{r.received ? rial(r.received) : "—"}</td><td className="py-2">{r.issue}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </>}
        </div>
        <DialogFooter>
          <Button disabled={busy || !original || !bank} onClick={compare}>{busy ? "در حال بررسی…" : "بررسی دو فایل"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
