import type { SupplierCheckResult } from "@sold-out-manager/shared";
import type { StockListMatch } from "./stockListMatch";
import { getSupplierProductCode, type ManufacturerRule } from "./manufacturers";
import type { StoredSupplierEvidence } from "./jobStore";

/**
 * Convert only stock-list outcomes with explicitly configured meaning into
 * evidence. A plain PRESENT/NOT_FOUND result is not a stock conclusion.
 */
export function createStockListEvidence(input: {
  jobId: string;
  requirementId: string;
  fileName: string;
  uploadedAt: string;
  rule: ManufacturerRule;
  matches: StockListMatch[];
  now?: string;
}): StoredSupplierEvidence[] {
  const step = input.rule.supplierSteps.find(item => item.id === input.requirementId && item.method === "STOCK_LIST");
  if (!step) return [];
  const now = input.now ?? new Date().toISOString();

  return input.matches.flatMap(match => {
    if (!match.sku.trim()) return [];
    let availability: SupplierCheckResult["availability"];
    let matchedCode: string | null;
    let matchType: SupplierCheckResult["matchType"];

    if (match.status === "AVAILABLE" || (match.status === "PRESENT" && step.presenceMeansAvailable)) {
      availability = "AVAILABLE";
      matchedCode = getSupplierProductCode(match.sku, input.rule, step.id);
      matchType = "EXACT_PRODUCT";
    } else if (match.status === "CHECK_FALLBACK") {
      availability = "UNAVAILABLE";
      matchedCode = getSupplierProductCode(match.sku, input.rule, step.id);
      matchType = "EXACT_PRODUCT";
    } else if (match.status === "NOT_FOUND" && step.missingCodeMeansFallback) {
      availability = "UNAVAILABLE";
      matchedCode = null;
      matchType = "NO_EXACT_RESULT";
    } else {
      return [];
    }

    const result: SupplierCheckResult = {
      sku: match.sku.trim(),
      supplierId: step.id,
      supplierName: step.name,
      matchedCode,
      matchType,
      availability,
      rawAvailability: match.status === "NOT_FOUND"
        ? "No exact product code was present in the configured stock list."
        : match.status === "CHECK_FALLBACK"
          ? `Exact product code present; quantity ${match.quantity ?? 0} requires the configured supplier fallback.`
          : step.presenceMeansAvailable
            ? "Exact product code is present in the configured stock list; this manufacturer treats list presence as available."
            : `Exact product code present; quantity ${match.quantity ?? "above zero"} confirms availability.`,
      productUrl: null,
      checkedAt: now,
      detail: `Derived from uploaded stock list "${input.fileName}" (uploaded ${input.uploadedAt}). Exact matching only; no fuzzy match was used.`
    };
    return [{
      id: `stocklist:${input.jobId}:${step.id}:${match.sku.trim()}`,
      jobId: input.jobId,
      recordedAt: now,
      recordedBy: "STOCK_LIST" as const,
      result
    }];
  });
}
