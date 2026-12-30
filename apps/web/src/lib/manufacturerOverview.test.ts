import { describe, expect, it } from "vitest";
import { buildManufacturerOverview } from "./manufacturerOverview";
import type { ImportedProduct } from "./productImport";

const product = (vendor: string, sku: string, disposition: ImportedProduct["disposition"] = "ELIGIBLE", rowNumber = 2): ImportedProduct => ({
  rowNumber, sku, vendor, tags: [], inventoryPolicy: "deny", warehouse: 0, shop: 0, station: 0,
  disposition, reason: "Test fixture", raw: {}
});

describe("P1 manufacturer overview", () => {
  it("keeps registry priority order and explicitly includes manufacturers absent from the export", () => {
    const result = buildManufacturerOverview([product("Kato", "KAT-1")]);
    expect(result.manufacturers.map(item => item.manufacturer)).toEqual([
      "Kato", "Lionheart", "Oxford Diecast", "Oxford Rail", "Rapido Trains UK", "Scalextric",
      "Scenecraft", "Cavalex Models", "Revolution Trains", "Heljan", "Accurascale", "Dapol"
    ]);
    expect(result.manufacturers[0]).toMatchObject({ total: 1, eligible: 1, nextActions: { LIVE_SITE: 1 } });
    expect(result.manufacturers[1]).toMatchObject({ total: 0, eligible: 0 });
  });

  it("separates eligible, excluded and manual-review rows for a matched vendor", () => {
    const result = buildManufacturerOverview([
      product("Oxford Diecast", "OX-1", "ELIGIBLE", 2),
      product("Oxford Diecast", "OX-2", "STOCKED", 3),
      product("Oxford Diecast", "OX-3", "MANUAL_REVIEW", 4)
    ]);
    expect(result.manufacturers.find(item => item.manufacturerId === "oxford-diecast")).toMatchObject({
      total: 3, eligible: 1, excluded: 1, manualReview: 1, nextActions: { STOCK_LIST: 1 }
    });
  });

  it("does not silently map differently named Shopify vendors to a manufacturer rule", () => {
    const result = buildManufacturerOverview([product("Oxford Diecast Ltd", "OX-1")]);
    expect(result.manufacturers.find(item => item.manufacturerId === "oxford-diecast")?.total).toBe(0);
    expect(result.unmappedVendors).toEqual([{ vendor: "Oxford Diecast Ltd", total: 1, eligible: 1 }]);
  });
});
