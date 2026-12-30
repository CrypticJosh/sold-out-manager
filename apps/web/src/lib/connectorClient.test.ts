import { describe, expect, it } from "vitest";
import { isValidSupplierUrl } from "./connectorClient";

describe("supplier URL validation", () => {
  it("accepts complete HTTPS URLs", () => {
    expect(isValidSupplierUrl("https://supplier.example/products/ABC-123")).toBe(true);
  });

  it("rejects HTTP and non-web protocols", () => {
    expect(isValidSupplierUrl("http://supplier.example/item")).toBe(false);
    expect(isValidSupplierUrl("javascript:alert(1)")).toBe(false);
    expect(isValidSupplierUrl("chrome://extensions")).toBe(false);
  });

  it("rejects credentials embedded in URLs", () => {
    expect(isValidSupplierUrl("https://user:pass@supplier.example/item")).toBe(false);
  });

  it("rejects malformed or empty input", () => {
    expect(isValidSupplierUrl("")).toBe(false);
    expect(isValidSupplierUrl("supplier.example/item")).toBe(false);
  });
});
