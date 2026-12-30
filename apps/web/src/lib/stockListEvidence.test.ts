import { describe, expect, it } from "vitest";
import { getManufacturerRule } from "./manufacturers";
import { createStockListEvidence } from "./stockListEvidence";
import type { StockListMatch } from "./stockListMatch";

const match = (sku: string, status: StockListMatch["status"], quantity?: number): StockListMatch => ({
  sku, status, quantity, explanation: "test result"
});

describe("stock-list evidence conversion", () => {
  it("records positive Hornby quantity as verified available evidence", () => {
    const items = createStockListEvidence({
      jobId: "job-1", requirementId: "hornby-stock-list", fileName: "hornby.csv",
      uploadedAt: "2026-12-30T10:00:00.000Z", rule: getManufacturerRule("scalextric")!,
      matches: [match("SCA-123", "AVAILABLE", 4)], now: "2026-12-30T11:00:00.000Z"
    });
    expect(items[0]).toMatchObject({
      recordedBy: "STOCK_LIST",
      result: { supplierId: "hornby-stock-list", availability: "AVAILABLE", matchedCode: "SCA-123", matchType: "EXACT_PRODUCT" }
    });
  });

  it("advances to the Scalextric website when the exact list quantity is zero", () => {
    const items = createStockListEvidence({
      jobId: "job-1", requirementId: "hornby-stock-list", fileName: "hornby.csv",
      uploadedAt: "2026-12-30T10:00:00.000Z", rule: getManufacturerRule("scalextric")!,
      matches: [match("SCA-123", "CHECK_FALLBACK", 0)]
    });
    expect(items[0]?.result).toMatchObject({ availability: "UNAVAILABLE", matchedCode: "SCA-123" });
  });

  it("advances to the Scalextric website when the code is absent from the list", () => {
    const items = createStockListEvidence({
      jobId: "job-1", requirementId: "hornby-stock-list", fileName: "hornby.csv",
      uploadedAt: "2026-12-30T10:00:00.000Z", rule: getManufacturerRule("scalextric")!,
      matches: [match("SCA-123", "NOT_FOUND")]
    });
    expect(items[0]?.result).toMatchObject({ availability: "UNAVAILABLE", matchedCode: null, matchType: "NO_EXACT_RESULT" });
  });

  it("does not infer availability from a generic stock-list presence match", () => {
    const items = createStockListEvidence({
      jobId: "job-1", requirementId: "oxford-diecast-list", fileName: "oxford.xls",
      uploadedAt: "2026-12-30T10:00:00.000Z", rule: getManufacturerRule("oxford-diecast")!,
      matches: [match("OX-123", "PRESENT")]
    });
    expect(items).toHaveLength(0);
  });
});
