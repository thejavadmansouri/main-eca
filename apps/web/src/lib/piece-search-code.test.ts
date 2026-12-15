import { describe, expect, it } from "vitest";
import {
  extractPieceSequence,
  parseScannedBarcode,
  pieceSearchCode,
  shortPieceCode,
} from "./piece-search-code";

describe("piece-search-code", () => {
  it("parses raw barcodes and legacy JSON QR payloads", () => {
    expect(parseScannedBarcode("  59C01K-007  ")).toBe("59C01K-007");
    expect(
      parseScannedBarcode('{"code":"59C01K-007","order":"Test","part":"درب","dims":"720x400","next":"CNC"}'),
    ).toBe("59C01K-007");
    expect(parseScannedBarcode('{"code":"CUT-00600-7"}')).toBe("CUT-00600-7");
    expect(parseScannedBarcode("۵۹C۰۱K-۰۰۷")).toBe("59C01K-007");
    expect(parseScannedBarcode("{not-valid-json")).toBe("{not-valid-json");
  });

  it("extracts piece sequence numbers for new, legacy, and short inputs", () => {
    expect(extractPieceSequence("59C01K-007")).toBe(7);
    expect(extractPieceSequence("59C01K-500")).toBe(500);
    expect(extractPieceSequence("007")).toBe(7);
    expect(extractPieceSequence("7")).toBe(7);
    expect(extractPieceSequence("CUT-00600-02")).toBe(2);
    expect(extractPieceSequence("600-14")).toBe(14);
    expect(extractPieceSequence("CUT-0da0cb405aa442318cd11966b0646969-2")).toBe(2);
    expect(extractPieceSequence("OFC-1200x600-A1B2-X9Z")).toBeNull();
  });

  it("normalizes new 59C01K-007 codes and preserves legacy matching", () => {
    expect(pieceSearchCode("59C01K-007")).toBe("59c01k-7");
    expect(pieceSearchCode("59C01K-7")).toBe("59c01k-7");
    expect(pieceSearchCode("۵۹C۰۱K-۰۰۷")).toBe("59c01k-7");
    expect(shortPieceCode("59C01K-007")).toBe("59c01k-7");

    // Legacy numeric codes
    expect(pieceSearchCode("CUT-00600-7")).toBe("600-7");
    expect(pieceSearchCode("CUT-00600")).toBe("600");
    expect(pieceSearchCode("007")).toBe("7");

    // Legacy UUID codes
    expect(shortPieceCode("CUT-0da0cb405aa442318cd11966b0646969-2")).toBe("6969-2");
  });
});
