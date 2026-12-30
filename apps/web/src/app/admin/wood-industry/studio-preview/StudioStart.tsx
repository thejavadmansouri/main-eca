import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Box, FolderOpen, LayoutTemplate, Plus, Search, Shapes, X } from "lucide-react";
import Link from "next/link";
import { KARDO_BUILT_IN_SAMPLES, type StudioRow } from "@warehouse-os/wood-engine";
import type { FreeEntryDraftRecord } from "@/lib/studio-free-entry-api";
import { CafePreview } from "./CafePreview";

type Tab = "home" | "resume" | "samples";
interface Props {
  tab: Tab;
  change: (tab: Tab) => void;
  records: FreeEntryDraftRecord[];
  loading: boolean;
  start: (title:string, rows?:StudioRow[]) => void;
  resume: (record:FreeEntryDraftRecord) => void;
  templates: () => void;
}
const normalize = (s:string) => s.trim().toLowerCase().replace(/ي/g,"ی").replace(/ك/g,"ک")
  .replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15)).replace(/[\s‌-]/g,"");
const date = new Intl.DateTimeFormat("fa-IR",{dateStyle:"medium",timeStyle:"short"});

export function StudioStart({tab,change,records,loading,start,resume,templates}:Props) {
  const [query,setQuery] = useState("");
  const filter = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLButtonElement | null>(null);
  useEffect(()=>{
    setQuery("");
    if (tab !== "home") filter.current?.focus({preventScroll:true});
  },[tab]);
  const term = normalize(query);
  const projects = records.filter(r=>normalize(r.projectTitle ?? "").includes(term));
  const samples = KARDO_BUILT_IN_SAMPLES.filter(s=> normalize([s.nameFa,s.code,s.descriptionFa,s.dimensionsSummaryMm].join(" ")).includes(term));
  const close = () => { change("home"); selected.current?.focus(); };
  const actions = [
    {id:"new-project",label:"پروژه جدید",text:"شروع از بوم خالی",icon:Plus,run:()=>start("پروژه جدید")},
    {id:"resume-projects",label:"ادامه طراحی",text:"پروژه‌های ذخیره‌شده",icon:FolderOpen,run:()=>change("resume"),tab:"resume"},
    {id:"from-template",label:"از روی الگو",text:"الگوهای کارگاه",icon:LayoutTemplate,run:templates},
    {id:"samples",label:"نمونه‌ها",text:"طرح‌های قابل ویرایش",icon:Shapes,run:()=>change("samples"),tab:"samples"},
  ];
  const row = (rec:FreeEntryDraftRecord) => (
    <button key={rec.id} type="button" data-testid={`resume-project-item-${rec.id}`} onClick={()=>resume(rec)}
      className="flex w-full min-w-0 items-center gap-3 rounded-lg border border-[#30434e] bg-[#162731] px-4 py-3 text-right hover:border-teal-300">
      <FolderOpen size={19} className="shrink-0 text-teal-200"/>
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-sm">{rec.projectTitle}</strong>
        <span className="text-xs text-slate-300">{rec.draft.rows.length} ردیف · نسخه {rec.revision}</span>
      </span>
      <span className="text-xs text-slate-300">{Number.isFinite(Date.parse(rec.updatedAt)) ? date.format(new Date(rec.updatedAt)) : ""}</span>
      <ArrowLeft size={16}/>
    </button>
  );
  return <section data-testid="studio-start-screen" dir="rtl"
    onKeyDown={e=>{ if(tab!=="home" && e.key==="Escape") {e.preventDefault();close();} }}
    className="min-h-[calc(100dvh-4rem)] w-full min-w-0 rounded-xl bg-[#0d1b24] px-4 pb-10 text-slate-50 sm:px-8 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-teal-300">
    <div className={tab === "home" ? "mx-auto max-w-[820px]" : "mx-auto max-w-[1120px]"}>
      <header className="mb-6 flex items-center justify-between border-b border-[#2c404c] py-4 sm:mb-9">
        <div className="flex items-center gap-2 font-bold"><Box className="text-teal-300" size={24}/>استودیو طراحی کاردو</div>
        <Link href="/admin/wood-industry" className="inline-flex items-center gap-2 rounded-md px-2 py-2 text-xs text-slate-300 hover:bg-white/10">
          <ArrowRight size={15}/> بازگشت
        </Link>
      </header>
      <div className={tab === "home" ? "" : "grid min-w-0 items-start gap-6 lg:grid-cols-[0.91fr_1.09fr] lg:gap-12"}>
        <div className="min-w-0 lg:pt-2">
          <h1 className="text-2xl font-bold sm:text-3xl">از کجا شروع می‌کنید؟</h1>
          <p className="mt-2 text-sm leading-7 text-slate-300">می‌توانید مشتری و سفارش را بعد از طراحی مشخص کنید.</p>
          <div className={tab === "home" ? "mt-5 grid grid-cols-2 gap-3" : "mt-5 grid grid-cols-2 gap-3 lg:grid-cols-1"}>
            {actions.map(({id,icon:Icon,label,text,tab:target,run})=>(
              <button key={id} type="button" data-testid={`start-${id}-btn`}
                aria-expanded={target ? target===tab : undefined}
                onClick={e=>{
                  if(target && tab === target) return close();
                  selected.current=e.currentTarget;run();
                }}
                className={`group flex flex-col items-start gap-2 rounded-xl border p-3 text-right sm:p-4 lg:flex-row lg:items-center lg:gap-4 ${id==="new-project"
                  ? "border-teal-300 bg-[#65dfcd] text-[#092126] hover:bg-teal-200"
                  : "border-[#354954] bg-[#182a35] text-slate-50 hover:border-teal-400 aria-expanded:border-teal-300 aria-expanded:bg-[#124240]"}`}>
                <Icon size={22} className="shrink-0"/>
                <span className="flex-1"><strong className="block text-sm sm:text-base">{label}</strong>
                  <span className="mt-0.5 block text-xs opacity-85">{text}</span>
                </span>
                <ArrowLeft className="hidden lg:block" size={18}/>
              </button>
            ))}
          </div>
        </div>
        {tab!=="home" &&
          <section className="min-w-0 rounded-xl border border-[#34535e] bg-[#112630] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">{tab==="resume" ? "پروژه‌های ذخیره‌شده" : "نمونه‌های کاردو"}</h2>
              <button type="button" aria-label="بستن فهرست" onClick={close} className="rounded-md p-2 hover:bg-white/10"><X size={16}/></button>
            </div>
            <label className="mb-3 flex items-center gap-2 rounded-lg border border-[#47616d] bg-[#0e1d25] px-3 focus-within:border-teal-300">
              <Search size={16} className="text-slate-300"/>
              <input ref={filter} type="search" data-testid="studio-start-filter" value={query} onChange={e=>setQuery(e.target.value)}
                placeholder={tab==="resume" ? "جست‌وجوی نام پروژه" : "جست‌وجوی نام، کد یا ابعاد"}
                aria-label="جست‌وجو" className="h-11 min-w-0 flex-1 bg-transparent text-sm text-white outline-none"/>
            </label>
            <div className="max-h-[48dvh] space-y-2 overflow-y-auto p-1">
              {tab==="samples" && !term && <CafePreview open={r=>start("کافی‌بار قوسی",[r])}/>}
              {tab==="resume" ? projects.map(row) : samples.map(sample=>(
                <button key={sample.code} type="button" data-testid={`start-sample-${sample.code}`}
                  onClick={()=>start(sample.nameFa+" ("+sample.code+")",[sample.buildRow()])}
                  className="block w-full rounded-lg border border-[#354954] bg-[#182a35] p-3 text-right hover:border-teal-300">
                  <span className="flex justify-between gap-3 text-sm font-bold">{sample.nameFa}<bdi className="font-mono text-teal-200">{sample.code}</bdi></span>
                  <span className="mt-1 block text-xs leading-6 text-slate-300">{sample.descriptionFa}</span>
                  <bdi dir="ltr" className="font-mono text-xs text-sky-200">{sample.dimensionsSummaryMm} mm</bdi>
                </button>
              ))}
              {tab==="resume" && loading && <p role="status">در حال دریافت پروژه‌ها…</p>}
              {!(tab==="resume" ? projects.length || loading : samples.length) && <p role="status" className="text-sm text-slate-300">
                {term ? "موردی پیدا نشد. عبارت دیگری وارد کنید." : "هنوز پروژه‌ای ذخیره نشده است."}
              </p>}
            </div>
          </section>}
      </div>
      {tab==="home" && records.length>0 && <div className="mt-7 space-y-3 border-t border-[#2c404c] pt-5">
        <h2 className="font-bold">آخرین پروژه‌ها در این مرورگر</h2>
        <div className="grid gap-3 lg:grid-cols-2">{records.slice(0,2).map(row)}</div>
      </div>}
    </div>
  </section>;
}
