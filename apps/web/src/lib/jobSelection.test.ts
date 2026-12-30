import { describe, expect, it } from "vitest";
import { buildManufacturerJobDraft } from "./jobSelection";
import { getManufacturerRule } from "./manufacturers";
import { parseShopifyExport } from "./productImport";

const csv = [
  "Vendor,Tags,Variant SKU,Variant Inventory Policy,Inventory Available: Shop,Inventory Available: Station,Inventory Available: Warehouse",
  "Kato,,KAT-001,deny,0,0,0",
  "Kato,,KAT-002,deny,0,0,-2",
  "Oxford Rail,,OR-001,deny,0,0,0",
  "Kato,,KAT-003,continue,0,0,0"
].join("\n");

describe("manufacturer job selection", () => {
  it("snapshots only eligible products for the explicitly selected Vendor value", () => {
    const result = parseShopifyExport(csv, "products.csv");
    const job = buildManufacturerJobDraft(result, getManufacturerRule("kato")!, "Kato", "job-kato", "2026-12-30T09:00:00.000Z");
    expect(job).toMatchObject({
      status: "DRAFT",
      manufacturer: "Kato",
      manufacturerId: "kato",
      totalProducts: 2,
      currentStep: "Stock-list uploads"
    });
    expect(job.productRows?.map(product => product.sku)).toEqual(["KAT-001", "KAT-002"]);
  });

  it("does not silently map an unmatched Shopify vendor to a manufacturer", () => {
    const result = parseShopifyExport(csv, "products.csv");
    expect(() => buildManufacturerJobDraft(result, getManufacturerRule("kato")!, "KATO Model", "job-2")).toThrow("No eligible products");
  });

  it("requires an explicit vendor mapping", () => {
    const result = parseShopifyExport(csv, "products.csv");
    expect(() => buildManufacturerJobDraft(result, getManufacturerRule("kato")!, "", "job-3")).toThrow("Choose the matching Vendor");
  });
});
