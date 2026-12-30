import { describe, expect, it } from "vitest";
import { getManufacturerRule, getSupplierProductCode, isSupplierProductCodeMatch, INITIAL_MANUFACTURER_RULES, validateManufacturerRegistry } from "./manufacturers";

describe("initial manufacturer rule registry", () => {
  it("contains the ten agreed pilot manufacturers in the documented pilot sequence", () => {
    expect(INITIAL_MANUFACTURER_RULES.map(rule => rule.name)).toEqual([
      "Kato", "Lionheart", "Oxford Diecast", "Oxford Rail", "Rapido Trains UK", "Scalextric",
      "Scenecraft", "Cavalex Models", "Revolution Trains", "Heljan", "Accurascale", "Dapol"
    ]);
    expect(validateManufacturerRegistry()).toEqual([]);
  });

  it("normalises brand prefixes without changing the canonical Shopify SKU", () => {
    expect(getSupplierProductCode("DAP-12345", getManufacturerRule("dapol"), "gaugemaster")).toBe("12345");
    expect(getSupplierProductCode("LHT-LHT-12345", getManufacturerRule("lionheart"), "gaugemaster")).toBe("LHT-12345");
    expect(getSupplierProductCode("LHT-12345", getManufacturerRule("lionheart"), "gaugemaster")).toBe("LHT-12345");
    expect(getSupplierProductCode("RAP-12345", getManufacturerRule("rapido-trains-uk"), "rapido-order-portal")).toBe("12345");
    expect(getSupplierProductCode("ACC-ACC12345", getManufacturerRule("accurascale"), "when-its-gone")).toBe("ACC12345");
    expect(getSupplierProductCode("SCE-42-0096B", getManufacturerRule("scenecraft"), "bachmann")).toBe("42-0096B");
    expect(getSupplierProductCode("42-0096B", getManufacturerRule("scenecraft"), "bachmann")).toBe("42-0096B");
  });

  it("keeps When it's gone, it's gone manufacturers on a single supplier path", () => {
    for (const id of ["cavalex-models", "revolution-trains", "heljan"]) {
      const rule = getManufacturerRule(id);
      expect(rule?.supplierSteps).toHaveLength(1);
      expect(rule?.recommendation.unavailableAction).toBe("MARK_UNAVAILABLE");
    }
  });

  it("requires the Scalextric extra approval when supplier site availability is confirmed", () => {
    expect(getManufacturerRule("scalextric")?.recommendation.requireApprovalForAvailable).toBe(true);
  });

  it("keeps the Oxford Diecast workbook requirement explicit", () => {
    const rule = getManufacturerRule("oxford-diecast");
    expect(rule?.stockLists[0]).toMatchObject({ format: "XLS", required: true });
    expect(rule?.supplierSteps[0]).toMatchObject({
      id: "oxford-diecast-list", presenceMeansAvailable: true, missingCodeMeansFallback: true
    });
  });

  it("flags unsafe fallback configuration", () => {
    const rule = getManufacturerRule("heljan")!;
    const invalid = { ...rule, supplierSteps: [...rule.supplierSteps, { id: "other", name: "Other", method: "LIVE_SITE" as const }] };
    expect(validateManufacturerRegistry([invalid])).toContain("Heljan: When it's gone, it's gone must not have fallback suppliers.");
  });
});


describe("isSupplierProductCodeMatch", () => {
  const kato = getManufacturerRule("kato");
  const dapol = getManufacturerRule("dapol");

  it("accepts the K-prefixed Gaugemaster Kato catalogue SKU", () => {
    expect(isSupplierProductCodeMatch("K10-008A", "10-008A", kato, "gaugemaster")).toBe(true);
  });

  it("accepts K-prefixed Kato spare SKUs for 800-series Shopify codes", () => {
    expect(isSupplierProductCodeMatch("KSPARE Z01-0716", "800-Z01-0716", kato, "gaugemaster")).toBe(true);
    expect(isSupplierProductCodeMatch("K800-Z01-0716", "800-Z01-0716", kato, "gaugemaster")).toBe(true);
    expect(isSupplierProductCodeMatch("K800-74501F", "800-74501F", kato, "gaugemaster")).toBe(true);
  });

  it("does not apply Kato spare aliases to other manufacturers", () => {
    expect(isSupplierProductCodeMatch("KSPARE Z01-0716", "800-Z01-0716", dapol, "gaugemaster")).toBe(false);
  });

  it("accepts an exact Kato supplier code", () => {
    expect(isSupplierProductCodeMatch("10-008A", "10-008A", kato, "gaugemaster")).toBe(true);
  });

  it("does not apply the K prefix equivalence to other manufacturers or suppliers", () => {
    expect(isSupplierProductCodeMatch("K10-008A", "10-008A", dapol, "gaugemaster")).toBe(false);
    expect(isSupplierProductCodeMatch("K10-008A", "10-008A", kato, "other-supplier")).toBe(false);
  });

  it("rejects unrelated or partial codes", () => {
    expect(isSupplierProductCodeMatch("K10-008B", "10-008A", kato, "gaugemaster")).toBe(false);
    expect(isSupplierProductCodeMatch("10-008", "10-008A", kato, "gaugemaster")).toBe(false);
  });
});
