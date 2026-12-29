import { describe, expect, it } from "vitest";
import { parseCsv, parseShopifyExport } from "./productImport";

const headers = [
  "Vendor", "Tags", "Variant SKU", "Variant Inventory Policy",
  "Inventory Available: Shop", "Inventory Available: Station", "Inventory Available: Warehouse"
];
function csv(rows: string[][]): string {
  return [headers.join(","), ...rows.map(row => row.map(value => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }).join(","))].join("\r\n");
}
const row = (sku: string, policy = "deny", warehouse = "0", tags = "", vendor = "Kato", shop = "0", station = "0") =>
  [vendor, tags, sku, policy, shop, station, warehouse];

describe("Shopify export parser", () => {
  it("parses quoted commas and embedded newlines", () => {
    const parsed = parseCsv('Vendor,Title\r\n"Oxford, Ltd","Coach\nPack"\r\n');
    expect(parsed).toEqual([["Vendor", "Title"], ["Oxford, Ltd", "Coach\nPack"]]);
  });

  it("requires the agreed export columns", () => {
    expect(() => parseShopifyExport("Vendor,Variant SKU\nKato,K-1", "bad.csv")).toThrow(/Missing required columns/);
  });

  it("marks deny-policy rows with zero or negative warehouse stock as eligible", () => {
    const result = parseShopifyExport(csv([row("KAT-100")]), "sample.csv");
    expect(result.counts.ELIGIBLE).toBe(1);
    expect(result.products[0].reason).toContain("zero or negative");
  });

  it("excludes continue-selling rows", () => {
    const result = parseShopifyExport(csv([row("KAT-101", "continue")]), "sample.csv");
    expect(result.counts.CONTINUE_SELLING).toBe(1);
    expect(result.counts.ELIGIBLE).toBe(0);
  });

  it("excludes bargain-tagged products regardless of inventory policy", () => {
    const result = parseShopifyExport(csv([row("KAT-102", "continue", "0", "Bargain")]), "sample.csv");
    expect(result.counts.BARGAIN).toBe(1);
    expect(result.counts.ELIGIBLE).toBe(0);
  });

  it("excludes pre-owned SKUs", () => {
    const result = parseShopifyExport(csv([row("KAT-103-PO")]), "sample.csv");
    expect(result.counts.PRE_OWNED).toBe(1);
  });

  it("treats negative warehouse quantities as out of stock but flags blank and invalid values", () => {
    const result = parseShopifyExport(csv([
      row("KAT-104", "deny", "-1"),
      row("KAT-105", "deny", ""),
      row("KAT-106", "deny", "unknown")
    ]), "sample.csv");
    expect(result.products[0].disposition).toBe("ELIGIBLE");
    expect(result.products[0].reason).toContain("zero or negative");
    expect(result.counts.MANUAL_REVIEW).toBe(2);
  });

  it("marks every occurrence of a duplicate SKU for manual review", () => {
    const result = parseShopifyExport(csv([row("KAT-107"), row("KAT-107")]), "sample.csv");
    expect(result.counts.MANUAL_REVIEW).toBe(2);
    expect(result.counts.ELIGIBLE).toBe(0);
  });

  it("preserves blank Shop and Station values as null", () => {
    const result = parseShopifyExport(csv([row("KAT-108", "deny", "0", "", "Kato", "", "")]), "sample.csv");
    expect(result.products[0].shop).toBeNull();
    expect(result.products[0].station).toBeNull();
    expect(result.counts.ELIGIBLE).toBe(1);
  });

  it("sends negative or invalid Shop and Station quantities to manual review", () => {
    const result = parseShopifyExport(csv([
      row("KAT-112", "deny", "0", "", "Kato", "-1", "0"),
      row("KAT-113", "deny", "0", "", "Kato", "0", "not-a-number")
    ]), "sample.csv");
    expect(result.counts.MANUAL_REVIEW).toBe(2);
  });

  it("groups eligible products by vendor only", () => {
    const result = parseShopifyExport(csv([
      row("KAT-109", "deny", "0", "", "Kato"),
      row("DAP-110", "deny", "0", "", "Dapol"),
      row("KAT-111", "continue", "0", "", "Kato")
    ]), "sample.csv");
    expect(result.manufacturers).toEqual([{ vendor: "Dapol", count: 1 }, { vendor: "Kato", count: 1 }]);
  });
});
