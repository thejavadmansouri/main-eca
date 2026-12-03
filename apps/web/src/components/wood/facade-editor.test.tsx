import * as React from "react";
import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FacadeEditor } from "./facade-editor";
import type { CustomPartItem } from "./step2-smart-product-configurator";

it("keeps frame, grooves, crown and glass divisions on the same saved front", async () => {
  let parts: CustomPartItem[] = [];
  const {container} = render(<FacadeEditor product="DOOR" width={800} height={2000} thickness={40} count={1} material="MDF" parts={parts} save={update => {parts=typeof update==="function"?update(parts):update;}}/>);
  const tab=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
  tab("قاب");
  fireEvent.click(screen.getByLabelText("قاب داخلی"));
  tab("شیار");
  fireEvent.click(screen.getByLabelText("شیار نما"));
  tab("تاج");
  fireEvent.change(screen.getByLabelText(/ارتفاع قوس/),{target:{value:"100"}});
  tab("پنل");
  fireEvent.click(screen.getByLabelText("وسط شیشه‌ای"));
  fireEvent.change(screen.getByLabelText("ستون"),{target:{value:"2"}});
  expect(container.querySelectorAll("svg g").length).toBe(8);
  expect(container.querySelector("svg path")).toBeTruthy();
  const original = URL.createObjectURL;
  let file: Blob | undefined;
  URL.createObjectURL = (blob: Blob | MediaSource) => { file = blob as Blob; return "blob:facade-test"; };
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    tab("دریافت DXF نما");
    await vi.waitFor(() => expect(anchor).toHaveBeenCalledOnce());
    const dxf = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(file!);
    });
    expect(dxf.match(/^LINE\r?$/gm)).toHaveLength(12);
    expect(dxf.match(/^ARC\r?$/gm)).toHaveLength(1);
  } finally {
    anchor.mockRestore();
    URL.createObjectURL = original;
  }
  tab("افزودن نما به لیست قطعات");
  expect(parts[0].facade).toMatchObject({frame:true,style:"lines",rise:100,cols:2,glass:true});
});

it("keeps an unfinished cabinet drawing visible in the preview when another section opens", () => {
  const preview=document.createElement("aside");
  document.body.appendChild(preview);
  const cabinet=<FacadeEditor previewTarget={preview} previewLabel="کابینت" product="CABINET" width={0} height={0} thickness={18} count={1} material="MDF" parts={[]} save={()=>{}}/>;
  const {rerender,unmount}=render(<div hidden={false}>{cabinet}</div>);
  try {
    fireEvent.change(screen.getByLabelText("عرض (mm)"),{target:{value:"450"}});
    fireEvent.change(screen.getByLabelText("ارتفاع (mm)"),{target:{value:"720"}});
    expect(preview.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 450 720");
    rerender(<div hidden>{cabinet}</div>);
    expect(preview.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 450 720");
  } finally {unmount();preview.remove();}
});
