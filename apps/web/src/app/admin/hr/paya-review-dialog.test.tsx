import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PayaReviewDialog } from "./paya-review-dialog";

afterEach(() => {
  cleanup();
  localStorage.removeItem("kardo.hr.paya.format.v1");
});
it("restores the operator's format without storing payroll files", () => {
  const show = () => {
    render(<PayaReviewDialog year={1404} month={3} />);
    fireEvent.click(screen.getByText("تطبیق فایل پایا"));
    fireEvent.click(screen.getByText("ویرایش قالب پاسخ بانک"));
  };
  show();
  fireEvent.change(screen.getByLabelText("ستون شبا"), {target:{value:"شماره شبا"}});
  fireEvent.change(screen.getByLabelText("مقدار موفق"), {target:{value:"واریز شد"}});
  fireEvent.change(screen.getByLabelText("جداکننده"), {target:{value:";"}});
  fireEvent.click(screen.getByText("ذخیره قالب در مرورگر"));
  cleanup();
  show();
  expect(screen.getByDisplayValue("شماره شبا")).toBeTruthy();
  expect(screen.getByDisplayValue("واریز شد")).toBeTruthy();
  expect((screen.getByLabelText("جداکننده") as HTMLSelectElement).value).toBe(";");
  fireEvent.click(screen.getByText("قالب پیش‌فرض"));
  expect(screen.getByDisplayValue("iban")).toBeTruthy();
});
