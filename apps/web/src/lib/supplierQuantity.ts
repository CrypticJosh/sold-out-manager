import type { QuantityEvaluation, SupplierQuantityRule } from "./manufacturers";

export function evaluateSupplierQuantity(
  rule: SupplierQuantityRule,
  supplierId: string,
  found: boolean,
  quantity: number | null
): QuantityEvaluation {
  if (supplierId !== rule.supplierId) {
    return { status: "MANUAL_REVIEW", explanation: "The quantity was supplied by a different source than the configured rule." };
  }
  if (!found) {
    return rule.kind === "POSITIVE_OR_FALLBACK"
      ? { status: "CHECK_FALLBACK", fallbackSupplierId: rule.fallbackSupplierId, explanation: "The exact code was not found in the stock list; check the configured fallback supplier." }
      : { status: "NOT_FOUND", explanation: "The exact code was not found in the supplier list." };
  }
  if (quantity === null || !Number.isFinite(quantity)) {
    return { status: "MANUAL_REVIEW", explanation: "The supplier quantity is blank or invalid." };
  }
  if (rule.kind === "POSITIVE_OR_FALLBACK") {
    return quantity > 0
      ? { status: "AVAILABLE", explanation: "The supplier stock-list quantity is above zero." }
      : { status: "CHECK_FALLBACK", fallbackSupplierId: rule.fallbackSupplierId, explanation: "The supplier stock-list quantity is zero or below; check the configured fallback supplier." };
  }
  return quantity <= rule.threshold
    ? { status: "UNAVAILABLE", explanation: `The supplier quantity is ${quantity}, at or below the configured threshold of ${rule.threshold}.` }
    : { status: "AVAILABLE", explanation: `The supplier quantity is ${quantity}, above the configured threshold of ${rule.threshold}.` };
}
