import { describe, expect, it } from "vitest";
import { getManufacturerRule, INITIAL_MANUFACTURER_RULES, validateManufacturerRegistry } from "./manufacturers";

describe("initial manufacturer rule registry", () => {
  it("contains the ten agreed pilot manufacturers in the documented pilot sequence", () => {
    expect(INITIAL_MANUFACTURER_RULES.map(rule => rule.name)).toEqual([
      "Kato", "Lionheart", "Oxford Diecast", "Oxford Rail", "Rapido Trains UK",
      "Scalextric", "Scenecraft", "Cavalex Models", "Revolution Trains", "Heljan"
    ]);
    expect(validateManufacturerRegistry()).toEqual([]);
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
    expect(rule?.stockLists[0]).toMatchObject({ format: "XLSX", required: true });
  });

  it("flags unsafe fallback configuration", () => {
    const rule = getManufacturerRule("heljan")!;
    const invalid = { ...rule, supplierSteps: [...rule.supplierSteps, { id: "other", name: "Other", method: "LIVE_SITE" as const }] };
    expect(validateManufacturerRegistry([invalid])).toContain("Heljan: When it's gone, it's gone must not have fallback suppliers.");
  });
});
