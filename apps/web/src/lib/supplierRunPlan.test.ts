import { describe, expect, it } from "vitest";
import type { JobProductSnapshot, SupplierCheckResult } from "@sold-out-manager/shared";
import { getManufacturerRule, getSupplierProductCode } from "./manufacturers";
import { buildSupplierRunPlan } from "./supplierRunPlan";

const row = (sku: string, rowNumber = 2): JobProductSnapshot => ({
  rowNumber, sku, vendor: "Test", tags: [], warehouse: 0, shop: 0, station: 0
});
const unavailable = (sku: string, supplierId: string, supplierName: string): SupplierCheckResult => ({
  sku, supplierId, supplierName, matchedCode: supplierId === "gaugemaster" && sku.startsWith("KAT-") ? sku.slice(4) : sku,
  availability: "UNAVAILABLE", rawAvailability: "Out of stock", productUrl: null,
  checkedAt: "2026-12-30T12:00:00.000Z"
});

describe("manufacturer supplier run planner", () => {
  it("queues Gaugemaster as the first live step for Kato", () => {
    const plan = buildSupplierRunPlan([row("KAT-10-008A")], getManufacturerRule("kato")!, []);
    expect(plan.items[0]).toMatchObject({ action: "LIVE_SITE", step: { id: "gaugemaster" } });
  });

  it("routes every remaining Gaugemaster-first brand through the shared live-site stage with its own SKU rule", () => {
    const cases = [
      { id: "lionheart", sku: "LHT-LHT-123", code: "LHT-123" },
      { id: "oxford-rail", sku: "OR-123", code: "OR-123" },
      { id: "dapol", sku: "DAP-456", code: "456" }
    ];
    for (const item of cases) {
      const rule = getManufacturerRule(item.id)!;
      const plan = buildSupplierRunPlan([row(item.sku)], rule, []);
      expect(plan.items[0]).toMatchObject({ action: "LIVE_SITE", step: { id: "gaugemaster" } });
      expect(getSupplierProductCode(item.sku, rule, "gaugemaster")).toBe(item.code);
    }
  });

  it("keeps Kato on the shared Gaugemaster stage while removing its internal Shopify prefix", () => {
    const rule = getManufacturerRule("kato")!;
    expect(buildSupplierRunPlan([row("KAT-10-008A")], rule, []).items[0]).toMatchObject({
      action: "LIVE_SITE", step: { id: "gaugemaster" }
    });
    expect(getSupplierProductCode("KAT-10-008A", rule, "gaugemaster")).toBe("10-008A");
  });
  it("queues the required stock list first for Oxford Diecast", () => {
    const plan = buildSupplierRunPlan([row("OX-123")], getManufacturerRule("oxford-diecast")!, []);
    expect(plan.items[0]).toMatchObject({ action: "STOCK_LIST", step: { id: "oxford-diecast-list" } });
  });

  it("queues Gaugemaster after Oxford Diecast's first stock-list step confirms unavailable", () => {
    const plan = buildSupplierRunPlan(
      [row("OX-123")], getManufacturerRule("oxford-diecast")!,
      [unavailable("OX-123", "oxford-diecast-list", "Oxford Diecast stock list")]
    );
    expect(plan.items[0]).toMatchObject({ action: "LIVE_SITE", step: { id: "gaugemaster" } });
  });

  it("moves Lionheart to its Dapol stock-list fallback only after Gaugemaster confirms unavailable", () => {
    const plan = buildSupplierRunPlan(
      [row("LHT-123")], getManufacturerRule("lionheart")!,
      [unavailable("LHT-123", "gaugemaster", "Gaugemaster")]
    );
    expect(plan.items[0]).toMatchObject({ action: "STOCK_LIST", step: { id: "dapol-stock-list" } });
  });

  it("does not advance after a technical failure", () => {
    const failed = { ...unavailable("DAP-123", "gaugemaster", "Gaugemaster"), availability: "CHECK_FAILED" as const };
    const plan = buildSupplierRunPlan([row("DAP-123")], getManufacturerRule("dapol")!, [failed]);
    expect(plan.items[0].action).toBe("MANUAL_REVIEW");
  });

  it("holds duplicate SKUs for review rather than scheduling duplicate supplier checks", () => {
    const plan = buildSupplierRunPlan([row("KAT-1", 2), row("KAT-1", 3)], getManufacturerRule("kato")!, []);
    expect(plan.counts.MANUAL_REVIEW).toBe(2);
    expect(plan.actionable).toBe(0);
  });

  it("marks no-restock manufacturers as an explicit confirmation task, not a live-site scrape", () => {
    const plan = buildSupplierRunPlan([row("CVX-1")], getManufacturerRule("cavalex-models")!, []);
    expect(plan.items[0]).toMatchObject({ action: "WHEN_ITS_GONE", step: { id: "when-its-gone" } });
  });
});
