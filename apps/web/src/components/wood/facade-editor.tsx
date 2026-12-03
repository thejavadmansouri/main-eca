"use client";
import { createPortal } from "react-dom";
import * as React from "react";
import { toast } from "sonner";
import type { CustomPartItem, ProductType } from "./step2-smart-product-configurator";

export type Facade = { kind: string; style: "plain"|"lines"|"frame"; lines: number; horizontal: boolean; inset: number; frame?: boolean; borders?: number[]; rise?: number; rows?: number; cols?: number; glass?: boolean; color?: string; grainView?: "none"|"vertical"|"horizontal"; pitch?: number };
type Props = { previewLabel?:string; thumbnail?: CustomPartItem; previewTarget?: HTMLElement|null; product: ProductType; width: number; height: number; thickness: number; count: number; material: string; parts: CustomPartItem[]; save: React.Dispatch<React.SetStateAction<CustomPartItem[]>> };
export function FacadeEditor({previewLabel,thumbnail,previewTarget,product,width,height,thickness,count,material,parts,save}: Props) {
  const patternId=React.useId();
  const door = product === "DOOR";
  const [selected, select] = React.useState("");
  const [w, setw] = React.useState(0), [h,seth] = React.useState(0);
  const [t,sett] = React.useState(0);
  const [draftModel,set] = React.useState<Facade>({kind:door?"درب اتاق":"نمای درب",style:"plain",lines:3,horizontal:false,inset:0});
  const model = thumbnail?.facade ?? draftModel;
  const part = thumbnail ?? parts.find(p=>p.id===selected);
  const W=part?.widthMm ?? (door?width:w), H=part?.lengthMm ?? (door?height:h);
  const T=part?.thicknessMm ?? (door?thickness:t);
  const [tab,setTab]=React.useState("شیار");
  const [name,setName]=React.useState("");
  const [patterns,setPatterns]=React.useState<Record<string,Facade>>({});
  React.useEffect(()=>{try{setPatterns(JSON.parse(localStorage.getItem("kardo:facade-templates:v1")||"{}"));}catch{}},[]);
  const frame=model.frame??model.style==="frame";
  const borders=model.borders??Array(4).fill(model.style==="frame"?model.inset:40);
  const [left,top,right,bottom]=frame?borders:[0,0,0,0];
  const R=W-right,B=H-bottom,rise=model.rise??0, y0=top+rise;
  const rows=model.rows??1, cols=model.cols??1, d=model.style==="lines"?model.inset:0;
  const span=(model.horizontal?B-y0:R-left)-2*d;
  const pitch=model.pitch||span/(model.lines+1);
  const valid=W>0&&H>0&&borders.every(v=>v>=0)&&R>left&&B>y0&&rise>=0&&rise<=(R-left)/2&&
    [rows,cols].every(n=>Number.isInteger(n)&&n>=1&&n<=12)&&
    (model.style!=="lines"||(Number.isInteger(model.lines)&&model.lines>=1&&model.lines<=64&&pitch>0&&d>=0&&2*d<Math.min(B-y0,R-left)&&(model.lines-1)*pitch<span));
  const paths: [number,number,number,number][]=[];
  const groups:string[]=[];
  function line(group:string,x:number,y:number,a:number,b:number){paths.push([x,y,a,b]);groups.push(group);}
  if(valid){
    if(frame){line("قاب",left,top,R,top);line("قاب",R,top,R,B);line("قاب",R,B,left,B);line("قاب",left,B,left,top);}
    for(let i=1;i<cols;i++){const x=left+(R-left)*i/cols;line("پنل",x,y0,x,B);}
    for(let i=1;i<rows;i++){const y=y0+(B-y0)*i/rows;line("پنل",left,y,R,y);}
    if(model.style==="lines")for(let i=0;i<model.lines;i++){
      const delta=(i-(model.lines-1)/2)*pitch;
      const x=(left+R)/2+delta,y=(y0+B)/2+delta;
      if(model.horizontal)line("شیار",left+d,y,R-d,y);else line("شیار",x,y0+d,x,B-d);
    }
  }
  const radius=rise?(R-left)**2/(8*rise)+rise/2:0;
  async function download(){
    try{
      const {default:cad}=await import("makerjs");
      const outline=Object.assign(new cad.models.Rectangle(W,H), {layer:"OUTLINE"});
      const detail={layer:"FACE",paths:Object.fromEntries(paths.map(([x,y,a,b],i)=>[i,new cad.paths.Line([x,H-y],[a,H-b])]))};
      if(rise){const angle=Math.atan2(radius-rise,(R-left)/2)*180/Math.PI;Object.assign(detail.paths,{crown:new cad.paths.Arc([(R+left)/2,H-top-radius],radius,angle,180-angle)}); }
      const file=cad.exporter.toDXF({units:cad.unitType.Millimeter,models:{outline,detail}});
      const url=URL.createObjectURL(new Blob([file],{type:"application/dxf"}));const link=document.createElement("a");
      link.href=url;link.download=model.kind+"-"+W+"x"+H+".dxf";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{toast.error("ساخت فایل نما ناموفق بود");}
  }
  const placePreview=(view: React.ReactElement)=>previewTarget?createPortal(valid?<figure className="mb-3 rounded-xl border bg-gradient-to-b from-muted/30 to-background p-3"><figcaption className="mb-2 font-bold">{previewLabel} · {model.kind}</figcaption>{view}<p className="text-center text-xs" dir="ltr">{W} × {H} mm</p></figure>:null,previewTarget):view;
  const field="rounded-lg border bg-background p-2";
  const graphic = valid?<svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-56 w-full" aria-label={model.kind}><rect width={W} height={H} fill={model.color??"#dfc8a7"} onClick={()=>setTab("قاب")}/>
    {model.grainView && model.grainView!=="none" && <><defs><pattern id={patternId} width="30" height="30" patternUnits="userSpaceOnUse" patternTransform={model.grainView==="horizontal"?"rotate(90)":undefined}><path d="M5 0 Q10 15 5 30" stroke="#754a2a" fill="none" opacity=".35"/></pattern></defs><rect width={W} height={H} fill={"url(#"+patternId+")"} pointerEvents="none"/></>}
    <rect x={left} y={y0} width={R-left} height={B-y0} fill={model.glass?"#c8e8ef":"transparent"} onClick={()=>setTab("پنل")}/>
    {rise>0&&<path d={`M ${left} ${y0} A ${radius} ${radius} 0 0 1 ${R} ${y0}`} fill="none" stroke="#59432f" vectorEffect="non-scaling-stroke" strokeWidth="3" onClick={()=>setTab("تاج")}/>}
    {paths.map(([x,y,a,b],i)=><g key={i} onClick={()=>setTab(groups[i])}><line x1={x} y1={y} x2={a} y2={b} stroke="#59432f" vectorEffect="non-scaling-stroke" strokeWidth="2"/><line x1={x} y1={y} x2={a} y2={b} stroke="transparent" vectorEffect="non-scaling-stroke" strokeWidth="10"/></g>)}</svg>:<p role="alert">ابعاد، حاشیه‌ها، قوس و فاصله خطوط را بررسی کنید.</p>;
  if(thumbnail) return <div className="pointer-events-none">{graphic}</div>;
  return <fieldset className="space-y-3 rounded-xl border p-4"><legend className="font-bold">طراحی نمای درب و ستون</legend>
    <div className="flex flex-wrap gap-3">
    <label>قطعه <select className={field} value={part?.id??""} onChange={e=>{select(e.target.value);const p=parts.find(v=>v.id===e.target.value);set(p?.facade??{...model,style:"plain"});}}>
      <option value="">نمای جدید</option>{parts.filter(p=>p.partType==="DOOR"||p.facade).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>نوع نما <select className={field} value={model.kind} onChange={e=>set({...model,kind:e.target.value})}>{["نمای درب","نمای ستون","درب اتاق","درب لابی"].map(k=><option key={k}>{k}</option>)}</select></label>
    {!door&&!part&&[["عرض",w,setw],["ارتفاع",h,seth],["ضخامت",t,sett]].map(([label,value,change])=><label key={String(label)}>{String(label)} (mm) <input className={field+" w-20"} type="number" min="1" value={Number(value)||""} onChange={e=>(change as (v:number)=>void)(Number(e.target.value))}/></label>)}
    </div>
    <div className="flex flex-wrap gap-2">{["قاب","تاج","شیار","پنل","الگو"].map(k=><button type="button" key={k} aria-pressed={k===tab} className={field+(k===tab?" bg-primary text-primary-foreground":"")} onClick={()=>setTab(k)}>{k}</button>)}</div>
    <div className="flex flex-wrap items-center gap-3">
    {tab==="قاب"&&<><label><input type="checkbox" checked={frame} onChange={e=>set({...model,frame:e.target.checked})}/> قاب داخلی</label>{frame&&["چپ","بالا","راست","پایین"].map((k,i)=><label key={k}>{k} (mm) <input className={field+" w-20"} type="number" min="0" value={borders[i]} onChange={e=>set({...model,borders:borders.map((n,j)=>i===j?Number(e.target.value):n)})}/></label>)}</>}
    {tab==="تاج"&&<label>ارتفاع قوس داخلی (mm) <input className={field+" w-24"} type="number" min="0" value={rise} onChange={e=>set({...model,rise:Number(e.target.value)})}/></label>}
    {tab==="شیار"&&<><label><input type="checkbox" checked={model.style==="lines"} onChange={e=>set({...model,frame,style:e.target.checked?"lines":"plain"})}/> شیار نما</label>{model.style==="lines"&&<>
    {[["تعداد خط","lines",model.lines],["حاشیه (mm)","inset",d],["گام (mm)؛ صفر = خودکار","pitch",model.pitch??0]].map(([k,key,v])=><label key={key}>{k} <input className={field+" w-20"} type="number" min="0" value={v} onChange={e=>set({...model,[key]:Number(e.target.value)})}/></label>)}
    <label>جهت <select value={model.horizontal?"h":"v"} onChange={e=>set({...model,horizontal:e.target.value==="h"})}><option value="v">عمودی</option><option value="h">افقی</option></select></label></>}</>}
    {tab==="پنل"&&<><label><input type="checkbox" checked={!!model.glass} onChange={e=>set({...model,glass:e.target.checked})}/> وسط شیشه‌ای</label>
    {[["ردیف","rows",rows],["ستون","cols",cols]].map(([k,key,v])=><label key={key}>{k} <input type="number" className={field+" w-20"} min="1" max="12" value={v} onChange={e=>set({...model,[key]:Number(e.target.value)})}/></label>)}
    <label>رگهٔ نمایشی <select value={model.grainView??"none"} onChange={e=>set({...model,grainView:e.target.value as Facade["grainView"]})}><option value="none">یکدست</option><option value="vertical">عمودی</option><option value="horizontal">افقی</option></select></label><label>رنگ نمایشی <input type="color" value={model.color??"#dfc8a7"} onChange={e=>set({...model,color:e.target.value})}/></label></>}
    {tab==="الگو"&&<><input className={field} aria-label="نام الگو" placeholder="نام الگو" value={name} onChange={e=>setName(e.target.value)}/>
    <button type="button" disabled={!valid||!name.trim()} onClick={()=>{const next={...patterns,[name.trim()]:model};try{localStorage.setItem("kardo:facade-templates:v1",JSON.stringify(next));setPatterns(next);toast.success("الگو در این مرورگر ذخیره شد");}catch{toast.error("الگو ذخیره نشد");}}}>ذخیره در این مرورگر</button>
    <select aria-label="انتخاب الگو" value="" onChange={e=>{set(patterns[e.target.value]);setName(e.target.value)}}><option value="">انتخاب الگو</option>{Object.keys(patterns).map(k=><option key={k}>{k}</option>)}</select></>}
    </div>
    {placePreview(graphic)}
    <div className="flex gap-4"><button type="button" className={field} disabled={!valid||!(T>0)} onClick={()=>{
      if(part)save(rows=>rows.map(p=>p.id===part.id?{...p,facade:{...model}}:p));
      else{const id="face-"+Date.now();save(rows=>[...rows,{id,name:model.kind,widthMm:W,lengthMm:H,thicknessMm:T,count:door?count:1,material,partType:"DOOR",facade:{...model}}]);select(id);}
      toast.success("نما در لیست قطعات ثبت شد");}}>{part?"ذخیره طرح همین قطعه":"افزودن نما به لیست قطعات"}</button>
    <button type="button" disabled={!valid} className="underline" onClick={download}>دریافت DXF نما</button></div></fieldset>;
}
