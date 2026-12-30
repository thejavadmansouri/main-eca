import { useMemo, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { normalizePolyarc, type StudioRow } from "@warehouse-os/wood-engine";
import { archGeometry, fromClipboard } from "@/components/wood/door-facade-studio/arch-profile";
import { buildDesign } from "@/components/wood/door-facade-studio/guided-design";
import { createRowId } from "@/components/wood/door-facade-studio/shorthand-parser";

export function CafePreview({ open }: { open: (row: StudioRow) => void }) {
  const [width,setWidth] = useState(1800);
  const arch = useCafeArch(width);
  const create = () => {
    const spec = buildDesign({
      body:{width,height:900,depth:600,thickness:16,materialId:"raw_mdf_16"},
      front:true,attachment:arch,
    });
    open({ studioRowId:createRowId("bar"),kind:"PARAMETRIC_ASSEMBLY",label:spec.partName,quantity:1,spec:{...spec} });
  };
  return <section className="min-w-0 overflow-hidden rounded-md border border-[#34535e] bg-[#112c36]">
    <div className="flex items-center justify-between gap-2 px-5 pt-4 text-sm">
      <strong>کافی‌بار قوسی</strong>

    </div>
    <CafeDrawing width={width} />
    <div className="space-y-3 border-t border-[#34535e] bg-[#142731] p-4">
      <div className="flex items-center gap-3 text-xs">
        <label htmlFor="cafe-width">عرض</label>
        <input data-testid="cafe-width" id="cafe-width" type="range" dir="ltr" min={1200} max={2400} step={50}
          className="h-6 w-16 flex-1 cursor-pointer accent-teal-300" value={width}
          onChange={event=>setWidth(Number(event.target.value))}/>
        <output htmlFor="cafe-width" dir="ltr" className="font-mono text-teal-200">{width} mm</output>
        <button type="button" aria-label="بازنشانی عرض" onClick={()=>setWidth(1800)} disabled={width===1800}
          className="rounded p-2 text-white hover:bg-white/10 disabled:opacity-40"><RotateCcw size={15}/></button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-[#b5cbd3]">ورق ۱۶ · حفرهٔ ۶ میلی‌متری</span>
        <button type="button" data-testid="start-cafe" onClick={create}
          className="inline-flex items-center gap-2 rounded-lg border border-teal-400/50 px-3 py-2 text-xs font-bold text-teal-100 hover:bg-teal-900">
          ویرایش این نمونه <ArrowLeft size={15}/>
        </button>
      </div>
    </div>
  </section>;
}

function useCafeArch(width: number) {
  return useMemo(() => ({
    ...fromClipboard({
      ...normalizePolyarc(archGeometry(width-480,820,330)),
      nameFa:"قوس",sourceTabTitle:"کافی‌بار",archDepth:6,
    }), op:"pocket" as const,
  }),[width]);
}

export function CafeDrawing({ width = 1800 }: { width?: number }) {
  const arch = useCafeArch(width);
  // Face coordinates are measured from the bottom left. Use the same sampled
  // vertices for the sketch and the editable assembly, with a 240 mm side margin.
  const points = arch.points.map(p => `${240+p.xMm*arch.width},${860-p.yMm*820}`).join(" ");
  const w = width * 0.168;
  const x = 250-w/2;
  const y = 84-w*0.045;
  const rise = w*0.15;
  return (
    <svg viewBox="0 0 560 338" className="block w-full" role="img" aria-label={`کافی‌بار با عرض ${width}، ارتفاع ۹۰۰ و عمق ۶۰۰ میلی‌متر`} direction="ltr">
      <defs>
        <pattern id="cafe-grid" width="18" height="18" patternUnits="userSpaceOnUse">
          <path d="M18 0H0V18" fill="none" stroke="#87b9be" opacity=".13"/>
        </pattern>
        <pattern id="cafe-oak" width="65" height="120" patternUnits="userSpaceOnUse">
          <rect width="65" height="120" fill="#d6ac7c"/>
          <path d="M8 0Q14 65 8 120M19 0Q15 95 19 120M32 0Q30 45 32 120M46 0Q53 75 46 120M59 0V120" fill="none" stroke="#82582f" strokeWidth="2" opacity=".3"/>
        </pattern>
      </defs>
      <rect width="560" height="338" fill="url(#cafe-grid)"/>
      <g transform={`translate(${x} ${y})`} strokeLinejoin="round">
        <path d={`M-18 161l${w} ${rise} 122 -45 -${w} -${rise}Z`} fill="#071d25" />
        <g stroke="#ffdfb6" strokeWidth="1">
          <path d={`M0 0l80 -35 ${w} ${rise} -80 35Z`} fill="#eed0a2" />
          <path d={`M${w} ${rise}l80 -35v151l-80 35Z`} fill="#996c47"/>
          <path d={`M${w} ${rise+4}l80 -35M${w+4} ${rise+1}v148`} fill="none" stroke="#583e2d" />
        </g>
        <g transform="matrix(0.168 0.0252 0 0.168 0 0)">
          <rect width={width} height="900" fill="url(#cafe-oak)" stroke="#ffe4bc" strokeWidth="7"/>
          <polygon points={points} fill="#a16b43" stroke="#724327" strokeWidth="8"/>
          <polygon points={points} fill="#c88e59" transform="translate(0 7)" stroke="#f3c68d" strokeWidth="4"/>
        </g>
        <g fill="none" stroke="#8bcece" strokeWidth=".9">
          <path d={`M0 161v37M${w} ${rise+161}v37M0 185l${w} ${rise}M-9 0h-28M-9 151h-28M-28 0v151M${w+9} ${rise+159}l21 10M${w+89} ${rise+124}l21 10M${w+23} ${rise+166}l80 -35`}/>
        </g>
        <g fill="#dbf5ef" fontSize="13" fontFamily="monospace" textAnchor="middle">
          <text direction="ltr" x={w/2} y={rise/2+205}>{width} mm</text>
          <text transform="translate(-36 76) rotate(-90)">900</text>
          <text x={w+73} y={rise+166}>600</text>
        </g>
      </g>
    </svg>
  );
}
