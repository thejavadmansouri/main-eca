import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { exportStructuredExcel, printElementAsPdf, sanitizeExportFilename } from "./document-export";

const writeFileMock = vi.fn();
const aoaToSheetMock = vi.fn((aoa: unknown[][]) => ({ __aoa: aoa }));
const bookNewMock = vi.fn(() => ({ Sheets: {}, SheetNames: [] }));
const bookAppendSheetMock = vi.fn();

vi.mock("xlsx", () => ({
  utils: {
    aoa_to_sheet: (aoa: unknown[][]) => aoaToSheetMock(aoa),
    book_new: () => bookNewMock(),
    book_append_sheet: (...args: unknown[]) => bookAppendSheetMock(...args),
  },
  writeFile: (...args: unknown[]) => writeFileMock(...args),
}));

describe("document-export utilities", () => {
  beforeEach(() => {
    writeFileMock.mockClear();
    aoaToSheetMock.mockClear();
    bookNewMock.mockClear();
    bookAppendSheetMock.mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    document.title = "";
  });

  it("sanitizes invalid filename characters while keeping Persian letters", () => {
    expect(sanitizeExportFilename('حکم کارگزینی: 1405/04*01?')).toBe("حکم-کارگزینی-1405-04-01");
    expect(sanitizeExportFilename("   ")).toBe("kardo-document");
  });

  it("exports structured RTL Excel with metadata, rows, and summary rows", async () => {
    await exportStructuredExcel({
      filename: "حکم-کارگزینی/1405",
      sheetName: "حکم پرسنل",
      title: "حکم کارگزینی پرسنل",
      subtitle: "شرکت کاردو",
      meta: [["شماره حکم", "HR-101"]],
      columns: [
        { header: "ردیف", key: "row", width: 8 },
        { header: "شرح", key: "title", width: 32 },
        { header: "مبلغ", key: "amount", width: 18 },
      ],
      rows: [{ row: 1, title: "دستمزد پایه", amount: 150000000 }],
      summaryRows: [["مجموع ناخالص", 150000000]],
    });

    expect(aoaToSheetMock).toHaveBeenCalledTimes(1);
    const ws = aoaToSheetMock.mock.results[0]!.value as { "!views"?: unknown[]; __aoa: unknown[][] };
    expect(ws["!views"]).toEqual([{ RTL: true }]);
    expect(ws.__aoa[0]).toEqual(["حکم کارگزینی پرسنل"]);
    expect(ws.__aoa[1]).toEqual(["شرکت کاردو"]);
    expect(ws.__aoa).toContainEqual(["شماره حکم", "HR-101"]);
    expect(ws.__aoa).toContainEqual([1, "دستمزد پایه", 150000000]);
    expect(ws.__aoa).toContainEqual(["مجموع ناخالص", 150000000]);
    expect(writeFileMock).toHaveBeenCalledWith(expect.anything(), "حکم-کارگزینی-1405.xlsx");
  });

  it("prints element inside a clean hidden iframe, strips no-print children, and restores title", async () => {
    document.title = "صفحه اصلی";
    const card = document.createElement("div");
    card.innerHTML = `<div class="no-print">دکمه مخفی</div><h1>متن رسمی حکم</h1>`;

    const mockPrint = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreateElement(tag);
      if (tag.toLowerCase() === "iframe") {
        const fakeDoc = origCreateElement("html").ownerDocument.implementation.createHTMLDocument("print");
        Object.defineProperty(el, "contentDocument", { value: fakeDoc, configurable: true });
        Object.defineProperty(el, "contentWindow", {
          value: {
            document: fakeDoc,
            focus: vi.fn(),
            print: mockPrint,
            addEventListener: vi.fn(),
            requestAnimationFrame: (cb: FrameRequestCallback) => {
              cb(0);
              return 1;
            },
          },
          configurable: true,
        });
      }
      return el;
    });

    const ok = await printElementAsPdf(card, { title: "حکم/1405", pageSize: "A4" });
    spy.mockRestore();

    expect(ok).toBe(true);
    expect(mockPrint).toHaveBeenCalledTimes(1);
    expect(document.title).toBe("صفحه اصلی");
    const iframe = document.querySelector('iframe[data-print-frame="true"]') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.contentDocument?.body.textContent).toContain("متن رسمی حکم");
    expect(iframe?.contentDocument?.body.textContent).not.toContain("دکمه مخفی");
  });
});
