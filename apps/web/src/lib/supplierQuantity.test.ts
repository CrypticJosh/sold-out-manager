import { describe, expect, it } from "vitest";
import { getManufacturerRule } from "./manufacturers";
import { evaluateSupplierQuantity } from "./supplierQuantity";

describe("manufacturer-specific quantity rules", () => {
  it("treats Rapido quantities of five or fewer as unavailable", () => {
    const rule = getManufacturerRule("rapido-trains-uk")!.quantityRule!;
    expect(evaluateSupplierQuantity(rule, "rapido-order-portal", true, 5).status).toBe("UNAVAILABLE");
    expect(evaluateSupplierQuantity(rule, "rapido-order-portal", true, 0).status).toBe("UNAVAILABLE");
    expect(evaluateSupplierQuantity(rule, "rapido-order-portal", true, 6).status).toBe("AVAILABLE");
  });

  it("sends Scalextric zero or absent Hornby-list stock to the Scalextric site", () => {
    const rule = getManufacturerRule("scalextric")!.quantityRule!;
    expect(evaluateSupplierQuantity(rule, "hornby-stock-list", true, 0)).toMatchObject({ status: "CHECK_FALLBACK", fallbackSupplierId: "scalextric-site" });
    expect(evaluateSupplierQuantity(rule, "hornby-stock-list", false, null)).toMatchObject({ status: "CHECK_FALLBACK", fallbackSupplierId: "scalextric-site" });
    expect(evaluateSupplierQuantity(rule, "hornby-stock-list", true, 2).status).toBe("AVAILABLE");
  });

  it("does not interpret blank, invalid or wrong-source quantities as stock decisions", () => {
    const rule = getManufacturerRule("rapido-trains-uk")!.quantityRule!;
    expect(evaluateSupplierQuantity(rule, "rapido-order-portal", true, null).status).toBe("MANUAL_REVIEW");
    expect(evaluateSupplierQuantity(rule, "rapido-order-portal", true, Number.NaN).status).toBe("MANUAL_REVIEW");
    expect(evaluateSupplierQuantity(rule, "other", true, 10).status).toBe("MANUAL_REVIEW");
  });
});
