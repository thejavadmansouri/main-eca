import * as React from "react";
import type { DesignPartSnapshot } from "@/lib/design-library/types";

export function SurfaceSpecification({ snapshot }: { snapshot?: Partial<DesignPartSnapshot> | null }) {
  const material = snapshot?.material;
  const gloss = material?.glossLevel;
  const face = snapshot?.workFace;
  return (
    <section className="space-y-2 rounded-xl border p-3">
      <h3 className="font-bold">مشخصات پرداخت قطعه</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt>وجه کار</dt><dd>{face && ({ FRONT: "رو", BACK: "پشت", EDGE: "لبه" })[face] || "تعیین نشده"}</dd>
        <dt>پرداخت</dt><dd>{material?.finish || "تعیین نشده"}</dd>
        <dt>براقیت</dt><dd>{gloss && ({ MATTE: "مات", SATIN: "نیمه‌براق", GLOSS: "براق" })[gloss] || "تعیین نشده"}</dd>
        <dt>کد نمونهٔ کارگاه</dt><dd>{material?.realSampleCode || "ثبت نشده"}</dd>
        {material?.backFinish && <><dt>پرداخت پشت</dt><dd>{material.backFinish}</dd></>}
        {material?.displayColor && <><dt>رنگ نمایشی طرح</dt><dd className="flex items-center gap-2">
          <span aria-hidden className="size-5 rounded border" style={{ backgroundColor: material.displayColor }} />
          <bdi>{material.displayColor}</bdi>
        </dd></>}
      </dl>
    </section>
  );
}
