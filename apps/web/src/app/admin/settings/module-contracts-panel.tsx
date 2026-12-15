import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { activateModuleContract, activeCompanyModules, contractCompanies, companyContracts, saveModuleContract } from "@/lib/api";
import { useInstallationModules } from "@/lib/installation-modules";
import { MODULE_CATALOG, moduleLabel } from "@/lib/module-catalog";
import { Button } from "@/components/ui/button";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { faDateTime } from "@/lib/format";

const periods: Record<string,string> = { once:"یک‌باره", monthly:"ماهانه", yearly:"سالانه" };

export function ModuleContractsPanel() {
  const license = useInstallationModules();
  if (license.data?.modules !== null) return <section className="p-4"><h3>ماژول‌های فعال این نصب</h3>
    <p>{license.isError ? "دریافت وضعیت مجوز ناموفق بود" : !license.data ? "در حال دریافت…" : license.data.modules?.map(moduleLabel).join("، ") || "هیچ ماژولی فعال نیست"}</p></section>;
  return <SellerContractsPanel />;
}

function SellerContractsPanel() {
  const companies = useQuery({queryKey:["contract-companies"],queryFn:contractCompanies});
  const [company,setCompany] = React.useState("");
  return <section className="space-y-4 p-4"><label>شرکت طرف قرارداد <select value={company} onChange={e=>setCompany(e.target.value)}>
    <option value="">انتخاب شرکت</option>{companies.data?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
  </select></label>
    {companies.isError && <p role="alert">فهرست شرکت‌ها دریافت نشد.</p>}
    {companies.data?.length === 0 && <p>ابتدا شرکت طرف قرارداد را در اطلاعات پایه ثبت کنید.</p>}
    {company && <ContractEditor key={company} company={company}/>}
  </section>;
}

function ContractEditor({company}:{company:string}) {
  const active = useQuery({queryKey:["active-modules",company],queryFn:()=>activeCompanyModules(company),refetchInterval:60000});
  const history = useQuery({queryKey:["module-contracts",company],queryFn:()=>companyContracts(company)});
  const [period,setPeriod] = React.useState("once");
  const [prices,setPrices] = React.useState<Record<string,string>>({});
  const request = React.useRef("");
  const lines = Object.entries(prices).filter(([,v])=>v!=="").map(([code,v])=>({code,priceToman:Number(v)}));
  const total = lines.reduce((sum,line)=>sum+line.priceToman,0);
  const save = useMutation({
    mutationFn:()=>saveModuleContract(company,{id:request.current ||= crypto.randomUUID(),period,lines}),
    onSuccess:()=>{setPrices({});request.current="";void history.refetch();}
  });
  return <>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(lines.length && !save.isPending)save.mutate();}}>
      <fieldset disabled={save.isPending} className="space-y-3"><legend>ثبت توافق جدید</legend>
      <label>دوره <select value={period} onChange={e=>{request.current="";setPeriod(e.target.value);}}>{Object.entries(periods).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <p>برای ماژول‌های قرارداد قیمت به تومان وارد کنید. مبلغ صفر یعنی رایگان.</p>
      <div className="grid gap-2 sm:grid-cols-3">{MODULE_CATALOG.map(({code,label:name})=><label key={code}>{name}
        <input type="number" min="0" max="1000000000000" step="1" className="block w-full rounded border p-2" value={prices[code]??""}
          onChange={e=>{request.current="";setPrices({...prices,[code]:e.target.value});}} /></label>)}</div>
      <p>جمع {total.toLocaleString("fa-IR")} تومان</p>
      <Button type="submit" disabled={!lines.length || save.isPending}>ثبت قرارداد</Button>
      </fieldset>{save.isError && <p role="alert">ثبت قرارداد ناموفق بود.</p>}
    </form>
    <h3 className="font-bold">ماژول‌های فعال شرکت</h3>
    {active.isError && <p role="alert">دریافت وضعیت فعال‌سازی ناموفق بود.</p>}
    {active.data && <p>{active.data.modules.map(moduleLabel).join("، ") || "ماژول فعالی ثبت نشده است."} · {active.data.day} (تهران)</p>}
    <h3 className="font-bold">قراردادهای ثبت‌شده</h3>
    {history.isError && <p role="alert">سابقهٔ قرارداد دریافت نشد.</p>}
    {history.data?.length===0 && <p>قراردادی برای این شرکت ثبت نشده است.</p>}
    {history.data?.map(c=><details key={c.id}><summary>{faDateTime(c.createdAt)} · {periods[c.period]} · {c.lines.reduce((sum,l)=>sum+l.priceToman,0).toLocaleString("fa-IR")} تومان</summary>
      {c.lines.map(l=><p key={l.code}>{moduleLabel(l.code)} · {l.priceToman.toLocaleString("fa-IR")} تومان</p>)}
      {c.startsOn ? <p>بازهٔ دسترسی از {c.startsOn} تا {c.endsOn || "بدون پایان"}</p> :
        <ActivationForm company={company} contract={c.id} recurring={c.period !== "once"} done={()=>{void history.refetch();void active.refetch();}} />}
    </details>)}
  </>;
}

function ActivationForm({company,contract,recurring,done}:{company:string;contract:string;recurring:boolean;done:()=>void}) {
  const [startsOn,setStart] = React.useState("");
  const [endsOn,setEnd] = React.useState("");
  const activation = useMutation({mutationFn:()=>activateModuleContract(company,contract,{startsOn,endsOn:endsOn || undefined}),onSuccess:done});
  return <form className="flex flex-wrap items-center gap-3" onSubmit={e=>{e.preventDefault();if(!startsOn||(recurring&&!endsOn))return;activation.mutate();}}>
    <div className="flex items-center gap-2 text-xs"><span>روز شروع</span><JalaliDateInput value={startsOn || undefined} onChange={setStart} /></div>
    <div className="flex items-center gap-2 text-xs"><span>آخرین روز دسترسی</span><JalaliDateInput value={endsOn || undefined} onChange={iso=>{if(!startsOn||iso>=startsOn)setEnd(iso);}} /></div>
    <Button disabled={activation.isPending || !startsOn || (recurring && !endsOn)} type="submit">ثبت بازهٔ دسترسی</Button>
    {activation.isError && <p role="alert">{activation.error.message}</p>}
  </form>;
}
