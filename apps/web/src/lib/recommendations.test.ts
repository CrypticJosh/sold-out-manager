import { describe, expect, it } from "vitest";
import { recommendFromSupplierResult, type RecommendationPolicy } from "./recommendations";
import type { SupplierCheckResult } from "@sold-out-manager/shared";

const policy: RecommendationPolicy = { availableAction: "CONTINUE_SELLING", unavailableAction: "ARCHIVE" };
function result(overrides: Partial<SupplierCheckResult> = {}): SupplierCheckResult {
  return {
    sku: "KAT-100", supplierId: "gaugemaster", supplierName: "Gaugemaster",
    matchedCode: "KAT-100", availability: "AVAILABLE", rawAvailability: "In stock",
    productUrl: "https://supplier.example/item", checkedAt: "2026-12-29T12:00:00.000Z",
    ...overrides
  };
}

describe("supplier recommendation engine", () => {
  it("recommends continuing selling only after an exact code match", () => {
    expect(recommendFromSupplierResult(result(), policy).recommendation).toBe("CONTINUE_SELLING");
  });
  it("recommends archive for confirmed unavailable stock when policy says archive", () => {
    expect(recommendFromSupplierResult(result({ availability: "UNAVAILABLE", rawAvailability: "Out of stock" }), policy).recommendation).toBe("ARCHIVE");
  });
  it("maps when-it's-gone policies to unavailable rather than automatic archive", () => {
    const decision = recommendFromSupplierResult(result({ availability: "UNAVAILABLE" }), { ...policy, unavailableAction: "MARK_UNAVAILABLE" });
    expect(decision.recommendation).toBe("DISABLE_ONLINE_STORE");
    expect(decision.explanation).toContain("do not archive");
  });
  it("never treats a failed supplier check as unavailable", () => {
    const decision = recommendFromSupplierResult(result({ availability: "CHECK_FAILED" }), policy);
    expect(decision.recommendation).toBe("MANUAL_REVIEW");
    expect(decision.requiresManualReview).toBe(true);
  });
  it("requires exact product-code confirmation", () => {
    expect(recommendFromSupplierResult(result({ matchedCode: "KAT-101" }), policy).recommendation).toBe("MANUAL_REVIEW");
    expect(recommendFromSupplierResult(result({ matchedCode: null }), policy).recommendation).toBe("MANUAL_REVIEW");
  });
  it("does not assume available-to-order means in stock", () => {
    expect(recommendFromSupplierResult(result({ availability: "AVAILABLE_TO_ORDER" }), policy).recommendation).toBe("MANUAL_REVIEW");
  });
  it("supports additional approval for confirmed available products", () => {
    const decision = recommendFromSupplierResult(result(), { ...policy, requireApprovalForAvailable: true });
    expect(decision.recommendation).toBe("CONTINUE_SELLING");
    expect(decision.requiresManualReview).toBe(true);
    expect(decision.explanation).toContain("additional approval");
  });
});
