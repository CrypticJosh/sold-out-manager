import { describe, expect, it } from "vitest";
import { matchProductsToStockList } from "./stockListMatch";

describe("exact stock-list matching", () => {
  it("matches exact codes after trimming whitespace but does not change case", () => {
    const result = matchProductsToStockList(
      "Code,Qty\n ABC-1 ,4\nabc-2,2",
      [{ sku: "ABC-1" }, { sku: "ABC-2" }],
      { codeColumn: "Code" }
    );
    expect(result.map(item => item.status)).toEqual(["PRESENT", "NOT_FOUND"]);
  });

  it("uses positive quantity as available and zero as the configured fallback", () => {
    const result = matchProductsToStockList(
      "Code,Qty\nA,3\nB,0",
      [{ sku: "A" }, { sku: "B" }, { sku: "C" }],
      { codeColumn: "Code", quantityColumn: "Qty", positiveQuantityUsesFallback: true }
    );
    expect(result.map(item => item.status)).toEqual(["AVAILABLE", "CHECK_FALLBACK", "NOT_FOUND"]);
  });

  it("flags duplicate codes and malformed quantities for manual review", () => {
    const result = matchProductsToStockList(
      "Code,Qty\nA,2\nA,3\nB,not-a-number\nC,",
      [{ sku: "A" }, { sku: "B" }, { sku: "C" }],
      { codeColumn: "Code", quantityColumn: "Qty", positiveQuantityUsesFallback: true }
    );
    expect(result.map(item => item.status)).toEqual(["MANUAL_REVIEW", "MANUAL_REVIEW", "MANUAL_REVIEW"]);
  });

  it("rejects missing mappings instead of silently guessing", () => {
    expect(() => matchProductsToStockList("Code,Qty\nA,2", [{ sku: "A" }], { codeColumn: "SKU" }))
      .toThrow("mapped product-code column");
  });
});
