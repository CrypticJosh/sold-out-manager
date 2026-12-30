import { describe, expect, it } from "vitest";
import type { SupplierCheckResult } from "@sold-out-manager/shared";
import { resolveSupplierSequence } from "./supplierSequence";
import type { SupplierStep } from "./manufacturers";

const steps: SupplierStep[] = [
  { id: "first", name: "First supplier", method: "LIVE_SITE" },
  { id: "second", name: "Second supplier", method: "LIVE_SITE" }
];
function result(overrides: Partial<SupplierCheckResult> = {}): SupplierCheckResult {
  return {
    sku: "SKU-1", supplierId: "first", supplierName: "First supplier",
    matchedCode: "SKU-1", availability: "UNAVAILABLE", rawAvailability: "Out of stock",
    productUrl: "https://supplier.example/item", checkedAt: "2026-12-30T10:00:00.000Z",
    ...overrides
  };
}

describe("ordered supplier sequence", () => {
  it("starts at the first configured supplier when there is no evidence", () => {
    expect(resolveSupplierSequence("SKU-1", steps, [])).toMatchObject({
      status: "CHECK_SUPPLIER", nextStep: { id: "first" }
    });
  });

  it("moves to the next supplier only after confirmed unavailability", () => {
    const decision = resolveSupplierSequence("SKU-1", steps, [result()]);
    expect(decision).toMatchObject({ status: "CHECK_SUPPLIER", nextStep: { id: "second" } });
  });

  it("stops immediately when a supplier confirms availability", () => {
    const available = result({ availability: "AVAILABLE", rawAvailability: "In stock" });
    expect(resolveSupplierSequence("SKU-1", steps, [available])).toMatchObject({
      status: "AVAILABLE", winningResult: available
    });
  });

  it("returns unavailable only after every configured supplier confirms unavailable", () => {
    const first = result();
    const second = result({ supplierId: "second", supplierName: "Second supplier" });
    expect(resolveSupplierSequence("SKU-1", steps, [first, second])).toMatchObject({
      status: "UNAVAILABLE", lastResult: second
    });
  });

  it("stops for technical failures rather than treating them as unavailable", () => {
    const failed = result({ availability: "CHECK_FAILED", rawAvailability: null });
    expect(resolveSupplierSequence("SKU-1", steps, [failed])).toMatchObject({ status: "MANUAL_REVIEW", result: failed });
  });

  it("stops when the supplier code is not an exact match", () => {
    const mismatch = result({ matchedCode: "SKU-10" });
    expect(resolveSupplierSequence("SKU-1", steps, [mismatch])).toMatchObject({ status: "MANUAL_REVIEW", result: mismatch });
  });

  it("requires a nonblank exact supplier code after trimming", () => {
    expect(resolveSupplierSequence("SKU-1", steps, [result({ matchedCode: null })])).toMatchObject({ status: "MANUAL_REVIEW" });
    expect(resolveSupplierSequence("SKU-1", steps, [result({ matchedCode: " SKU-1 " })])).toMatchObject({ status: "CHECK_SUPPLIER" });
  });

  it("accepts a supplier-specific code derived from an internal Shopify SKU", () => {
    const kato = result({ sku: "KAT-23-164", supplierId: "gaugemaster", supplierName: "Gaugemaster", matchedCode: "23-164" });
    const katoSteps: SupplierStep[] = [{ id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" }];
    expect(resolveSupplierSequence("KAT-23-164", katoSteps, [kato], () => "23-164")).toMatchObject({ status: "UNAVAILABLE" });
  });

  it("accepts configured manufacturer-specific equivalent supplier codes", () => {
    const kato = result({ sku: "KAT-10-008A", supplierId: "gaugemaster", supplierName: "Gaugemaster", matchedCode: "K10-008A" });
    const katoSteps: SupplierStep[] = [{ id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" }];
    expect(resolveSupplierSequence(
      "KAT-10-008A", katoSteps, [kato], () => "10-008A",
      (displayed, expected) => displayed === "K" + expected
    )).toMatchObject({ status: "UNAVAILABLE" });
  });

  it("advances from Gaugemaster after a settled first-ten search with no exact result", () => {
    const noExact = result({
      supplierId: "gaugemaster",
      supplierName: "Gaugemaster",
      matchedCode: null,
      availability: "UNAVAILABLE",
      matchType: "NO_EXACT_RESULT",
      rawAvailability: "No exact supplier product was present in the first 10 search results."
    });
    const dapolSteps: SupplierStep[] = [
      { id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" },
      { id: "dapol-stock-list", name: "Dapol stock list", method: "STOCK_LIST" }
    ];
    expect(resolveSupplierSequence("SKU-1", dapolSteps, [noExact])).toMatchObject({
      status: "CHECK_SUPPLIER", nextStep: { id: "dapol-stock-list" }
    });
  });

  it("does not accept a no-exact-result marker from an unconfigured live supplier", () => {
    const invalid = result({ matchType: "NO_EXACT_RESULT", matchedCode: null, availability: "UNAVAILABLE" });
    expect(resolveSupplierSequence("SKU-1", steps, [invalid])).toMatchObject({ status: "MANUAL_REVIEW" });
  });

  it("advances after a missing stock-list code only when the step explicitly allows fallback", () => {
    const missing = result({
      supplierId: "hornby-stock-list",
      supplierName: "Hornby stock list",
      matchedCode: null,
      availability: "UNAVAILABLE",
      matchType: "NO_EXACT_RESULT"
    });
    const configured: SupplierStep[] = [
      { id: "hornby-stock-list", name: "Hornby stock list", method: "STOCK_LIST", missingCodeMeansFallback: true },
      { id: "scalextric-site", name: "Scalextric", method: "LIVE_SITE" }
    ];
    const unconfigured: SupplierStep[] = [
      { id: "hornby-stock-list", name: "Hornby stock list", method: "STOCK_LIST" },
      { id: "scalextric-site", name: "Scalextric", method: "LIVE_SITE" }
    ];
    expect(resolveSupplierSequence("SKU-1", configured, [missing])).toMatchObject({
      status: "CHECK_SUPPLIER", nextStep: { id: "scalextric-site" }
    });
    expect(resolveSupplierSequence("SKU-1", unconfigured, [missing])).toMatchObject({ status: "MANUAL_REVIEW" });
  });

  it("flags out-of-order supplier evidence", () => {
    const second = result({ supplierId: "second", supplierName: "Second supplier" });
    expect(resolveSupplierSequence("SKU-1", steps, [second])).toMatchObject({ status: "MANUAL_REVIEW" });
  });

  it("requires manual review for inconclusive and unconfigured results", () => {
    expect(resolveSupplierSequence("SKU-1", steps, [result({ availability: "NOT_FOUND" })])).toMatchObject({ status: "MANUAL_REVIEW" });
    const unknown = result({ supplierId: "third", supplierName: "Third supplier" });
    expect(resolveSupplierSequence("SKU-1", steps, [unknown])).toMatchObject({ status: "MANUAL_REVIEW" });
  });
});
