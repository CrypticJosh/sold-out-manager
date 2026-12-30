import { describe, expect, it } from "vitest";
import { getManufacturerRule } from "./manufacturers";
import { buildSupplierBatchQueue, classifySupplierAvailability, evaluateSupplierBatchInspection } from "./supplierBatch";

describe("manufacturer supplier batch queue", () => {
  it("normalises Kato supplier codes while preserving Shopify SKUs", () => {
    const queue = buildSupplierBatchQueue([
      { rowNumber: 2, sku: "KAT-23-164", vendor: "Kato", tags: [], warehouse: 0, shop: 0, station: 0 }
    ], getManufacturerRule("kato")!, "gaugemaster");
    expect(queue[0]).toMatchObject({ sku: "KAT-23-164", supplierCode: "23-164", status: "PENDING" });
  });

  it("holds missing, invalid and duplicate SKUs for manual review", () => {
    const queue = buildSupplierBatchQueue([
      { rowNumber: 2, sku: "DUP-1", vendor: "Kato", tags: [], warehouse: 0, shop: 0, station: 0 },
      { rowNumber: 3, sku: "DUP-1", vendor: "Kato", tags: [], warehouse: 0, shop: 0, station: 0 },
      { rowNumber: 4, sku: "", vendor: "Kato", tags: [], warehouse: 0, shop: 0, station: 0 },
      { rowNumber: 5, sku: "BAD SKU", vendor: "Kato", tags: [], warehouse: 0, shop: 0, station: 0 }
    ], getManufacturerRule("kato")!, "gaugemaster");
    expect(queue.map(item => item.status)).toEqual(["MANUAL_REVIEW", "MANUAL_REVIEW", "MANUAL_REVIEW", "MANUAL_REVIEW"]);
  });

  it("uses Dapol's own prefix rule when preparing the queue", () => {
    const queue = buildSupplierBatchQueue([
      { rowNumber: 2, sku: "DAP-4D-012", vendor: "Dapol", tags: [], warehouse: 0, shop: 0, station: 0 }
    ], getManufacturerRule("dapol")!, "gaugemaster");
    expect(queue[0].supplierCode).toBe("4D-012");
  });
});

describe("supplier availability interpretation", () => {
  it.each([
    ["In Stock | Only 1 left", "AVAILABLE"],
    ["https://schema.org/InStock | In Stock", "AVAILABLE"],
    ["Out of Stock", "UNAVAILABLE"],
    ["https://schema.org/OutOfStock", "UNAVAILABLE"],
    ["Available to Order", "AVAILABLE_TO_ORDER"],
    ["Contact supplier", "AMBIGUOUS"],
    ["", "AMBIGUOUS"]
  ] as const)("classifies %s as %s", (raw, expected) => {
    expect(classifySupplierAvailability(raw).availability).toBe(expected);
  });

  it("never classifies stock as confirmed when the product code is not verified", () => {
    expect(evaluateSupplierBatchInspection({
      exactCodeVerified: false, codeCandidates: ["WRONG"], availabilityText: "In Stock",
      productUrl: "https://example.com/item", productName: "Item"
    }).availability).toBe("AMBIGUOUS");
  });
});
