import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Box, FolderOpen, LayoutTemplate, Plus, Search, Shapes, X } from "lucide-react";
import Link from "next/link";
import { KARDO_BUILT_IN_SAMPLES, type StudioRow } from "@warehouse-os/wood-engine";
import type { FreeEntryListItem } from "@/lib/studio-free-entry-api";
import { CafeDrawing, CafePreview } from "./CafePreview";

type Tab = "home" | "resume" | "samples";
interface Props {
  tab: Tab;
  change: (tab: Tab) => void;
  records: FreeEntryListItem[];
  loading: boolean;
  start: (title:string, rows?:StudioRow[]) => void;
  resume: (record:FreeEntryListItem) => void;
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
    else selected.current?.focus({preventScroll:true});
  },[tab]);
  const term = normalize(query);
  const projects = records.filter(r=>normalize(r.projectTitle ?? "").includes(term));
  const samples = KARDO_BUILT_IN_SAMPLES.filter(s=> normalize([s.nameFa,s.code,s.descriptionFa,s.dimensionsSummaryMm].join(" ")).includes(term));
  const close = () => change("home");
  const actions = [
    {id:"new-project",label:"پروژه جدید",icon:Plus,run:()=>start("پروژه جدید")},
    {id:"resume-projects",label:"ادامه طراحی",icon:FolderOpen,run:()=>change("resume"),tab:"resume"},
    {id:"from-template",label:"الگوهای کارگاه",icon:LayoutTemplate,run:templates},
    {id:"samples",label:"طرح‌های نمونه",icon:Shapes,run:()=>change("samples"),tab:"samples"},
  ];
  const row = (rec:FreeEntryListItem) => (
    <button key={rec.id} type="button" data-testid={`resume-project-item-${rec.id}`} onClick={()=>resume(rec)}
      className="flex w-full min-w-0 items-center gap-3 rounded-lg border border-[#30434e] bg-[#162731] px-4 py-3 text-right hover:border-teal-300">
      <FolderOpen size={19} className="shrink-0 text-teal-200"/>
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-sm">{rec.projectTitle}</strong>
        <span className="text-xs text-slate-300">{rec.draft ? rec.draft.rows.length : rec.partsCount} ردیف · نسخه {rec.revision}</span>
      </span>
      <span className="text-xs text-slate-300">{Number.isFinite(Date.parse(rec.updatedAt)) ? date.format(new Date(rec.updatedAt)) : ""}</span>
      <ArrowLeft size={16}/>
    </button>
  );
  return <section data-testid="studio-start-screen" dir="rtl"
    onKeyDown={e=>{ if(tab!=="home" && e.key==="Escape") {e.preventDefault();close();} }}
    className="min-h-[calc(100dvh-4rem)] w-full min-w-0 rounded-md bg-[#101f29] px-4 pb-10 text-slate-50 sm:px-8 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-teal-300">
    <div className="mx-auto max-w-[1060px]">
      <header className="mb-6 flex items-center justify-between border-b border-[#2c404c] py-4 sm:mb-14">
        <div className="flex items-center gap-2 font-bold"><Box className="text-teal-300" size={24}/>استودیو طراحی کاردو</div>
        <Link href="/admin/wood-industry" className="inline-flex items-center gap-2 rounded-md px-2 py-2 text-xs text-slate-300 hover:bg-white/10">
          <ArrowRight size={15}/> بازگشت
        </Link>
      </header>
      <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(230px,0.68fr)_minmax(0,1.32fr)] md:gap-10">
        <nav aria-label="پروژه" className="min-w-0">
          <h1 className="mb-3 text-sm font-semibold text-slate-300">پروژه</h1>
          <div className="grid gap-1">
            {actions.map(({id,label,icon:Icon,run,tab:target})=>(
              <button key={id} type="button" data-testid={`start-${id}-btn`}
                aria-expanded={target ? tab===target : undefined}
                onClick={e=>{ selected.current=e.currentTarget; run(); }}
                className={"flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-right text-sm font-medium " +
                  (id==="new-project" ? "mb-2 bg-teal-300 text-slate-950 hover:bg-teal-200" :
                  "text-slate-100 hover:bg-[#203743] aria-expanded:bg-[#204149] aria-expanded:text-teal-100")}>
                <Icon size={19} className={id==="new-project" ? "" : "text-teal-300"}/>
                {label}
                {target && <ArrowLeft className="mr-auto opacity-60" size={15}/>}
              </button>
            ))}
          </div>
        </nav>
        {tab==="home" && (records.length ? <section className="min-w-0">
          <h2 className="mb-3 text-sm font-semibold text-slate-300">پروژه‌های اخیر</h2>
          <div className="grid gap-2">{records.slice(0,4).map(row)}</div>
        </section> : <div className="mx-auto w-full max-w-[540px] self-center overflow-hidden rounded-md border border-[#2c404c] bg-[#102732]">
          <CafeDrawing />
        </div>)}
        {tab!=="home" &&
          <section className="min-w-0 rounded-md border border-[#34535e] bg-[#112630] p-4">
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
            <div className="max-h-[56dvh] space-y-2 overflow-y-auto p-1">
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
                {term ? "نتیجه‌ای پیدا نشد." : "هنوز پروژه‌ای ذخیره نشده است."}
              </p>}
            </div>
          </section>}
      </div>
    </div>
  </section>;
}
