import type { JobProductSnapshot, SupplierAvailability } from "@sold-out-manager/shared";
import { getSupplierProductCode, type ManufacturerRule } from "./manufacturers";

export type SupplierBatchItemStatus = "PENDING" | "VERIFIED" | "MANUAL_REVIEW" | "CHECK_FAILED";

export interface SupplierBatchItem {
  id: string;
  rowNumber: number;
  sku: string;
  title?: string;
  supplierCode: string;
  status: SupplierBatchItemStatus;
  reason?: string;
}

export interface SupplierBatchInspection {
  exactCodeVerified: boolean;
  expectedCode?: string;
  codeCandidates: string[];
  availabilityText: string;
  productUrl: string;
  productName: string;
}

export interface SupplierBatchDecision {
  availability: SupplierAvailability;
  reason: string;
}

/**
 * Build a deterministic manufacturer queue from the job's eligible product
 * snapshot. Duplicate SKUs are held for review rather than checked twice.
 */
export function buildSupplierBatchQueue(
  rows: JobProductSnapshot[],
  rule: ManufacturerRule,
  supplierId: string
): SupplierBatchItem[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const sku = row.sku.trim();
    if (sku) counts.set(sku, (counts.get(sku) ?? 0) + 1);
  }
  return rows.map(row => {
    const sku = row.sku.trim();
    const duplicate = Boolean(sku) && (counts.get(sku) ?? 0) > 1;
    const missing = !sku;
    const invalid = /[^A-Za-z0-9._/-]/.test(sku);
    const reason = missing ? "Missing SKU" : duplicate ? "Duplicate SKU in this manufacturer batch" : invalid ? "SKU contains unsupported search characters" : undefined;
    return {
      id: `${row.rowNumber}:${sku || "missing"}`,
      rowNumber: row.rowNumber,
      sku,
      supplierCode: sku ? getSupplierProductCode(sku, rule, supplierId) : "",
      status: reason ? "MANUAL_REVIEW" : "PENDING",
      reason
    };
  });
}

/** Conservative interpretation of supplier wording; never guesses on unclear text. */
export function classifySupplierAvailability(raw: string): SupplierBatchDecision {
  const text = raw.trim().toLowerCase();
  if (!text) return { availability: "AMBIGUOUS", reason: "No availability wording was captured." };
  if (/out of stock|sold out|unavailable|not available|schema\.org\/outofstock/.test(text)) {
    return { availability: "UNAVAILABLE", reason: "Supplier wording explicitly indicates unavailable." };
  }
  if (/available to order|back.?order|pre.?order/.test(text)) {
    return { availability: "AVAILABLE_TO_ORDER", reason: "Supplier wording indicates available to order or pre-order." };
  }
  if (/in stock|instock|only\s+\d+\s+left|\b\d+\s+available\b/.test(text)) {
    return { availability: "AVAILABLE", reason: "Supplier wording explicitly indicates stock is available." };
  }
  return { availability: "AMBIGUOUS", reason: "Supplier wording does not match a recognised availability state." };
}

/** A product is safe to accept into the verified batch only after exact page-code verification. */
export function evaluateSupplierBatchInspection(inspection: SupplierBatchInspection): SupplierBatchDecision {
  if (!inspection.exactCodeVerified) {
    return { availability: "AMBIGUOUS", reason: "Exact supplier product code was not verified; manual review required." };
  }
  return classifySupplierAvailability(inspection.availabilityText);
}
