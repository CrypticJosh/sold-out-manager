import type { ProductRecommendation, SupplierAvailability, SupplierCheckResult } from "@sold-out-manager/shared";

export type UnavailableAction = "ARCHIVE" | "MARK_UNAVAILABLE" | "MANUAL_REVIEW";

export interface RecommendationPolicy {
  /** Supplier results that can be treated as an authoritative stock decision. */
  availableAction: "CONTINUE_SELLING" | "MANUAL_REVIEW";
  unavailableAction: UnavailableAction;
  /** Some suppliers require an additional human sign-off even when stock is confirmed. */
  requireApprovalForAvailable?: boolean;
}

export interface RecommendationDecision {
  recommendation: ProductRecommendation;
  explanation: string;
  requiresManualReview: boolean;
}

const NON_DECISIVE: SupplierAvailability[] = [
  "AVAILABLE_TO_ORDER", "NOT_FOUND", "AMBIGUOUS", "CHECK_FAILED", "NOT_CHECKED"
];

/**
 * Converts supplier evidence into a recommendation. It deliberately refuses to
 * infer an outcome from failed searches, ambiguous results, or mismatched codes.
 * This function never performs Shopify actions.
 */
export function recommendFromSupplierResult(
  result: SupplierCheckResult,
  policy: RecommendationPolicy
): RecommendationDecision {
  if (result.availability === "CHECK_FAILED") {
    return { recommendation: "MANUAL_REVIEW", explanation: "The supplier check failed. A technical failure is not evidence that the item is unavailable.", requiresManualReview: true };
  }
  if (result.availability === "NOT_CHECKED" || result.availability === "NOT_FOUND" || result.availability === "AMBIGUOUS" || result.availability === "AVAILABLE_TO_ORDER") {
    const detail = result.availability === "AVAILABLE_TO_ORDER"
      ? "The supplier lists the item as available to order; this is not treated as confirmed stock without a manufacturer-specific rule."
      : result.availability === "NOT_FOUND"
        ? "No exact supplier listing was found."
        : result.availability === "AMBIGUOUS"
          ? "More than one possible supplier listing needs checking."
          : "No supplier check has been completed.";
    return { recommendation: "MANUAL_REVIEW", explanation: detail, requiresManualReview: true };
  }

  if (!result.matchedCode || result.matchedCode.trim() !== result.sku.trim()) {
    return { recommendation: "MANUAL_REVIEW", explanation: "The supplier product code has not been confirmed as an exact match to the Shopify SKU.", requiresManualReview: true };
  }

  if (result.availability === "AVAILABLE") {
    if (policy.availableAction !== "CONTINUE_SELLING") {
      return { recommendation: "MANUAL_REVIEW", explanation: "Availability is confirmed, but this supplier policy does not define an automatic recommendation.", requiresManualReview: true };
    }
    return {
      recommendation: "CONTINUE_SELLING",
      explanation: policy.requireApprovalForAvailable
        ? "Exact product code confirmed in stock. Send this item for the required additional approval before continuing."
        : "Exact product code confirmed in stock at the supplier.",
      requiresManualReview: Boolean(policy.requireApprovalForAvailable)
    };
  }

  if (result.availability === "UNAVAILABLE") {
    if (policy.unavailableAction === "MANUAL_REVIEW") {
      return { recommendation: "MANUAL_REVIEW", explanation: "The supplier reports unavailable, but the manufacturer policy requires a manual decision.", requiresManualReview: true };
    }
    if (policy.unavailableAction === "MARK_UNAVAILABLE") {
      return { recommendation: "DISABLE_ONLINE_STORE", explanation: "The exact product code is confirmed unavailable. Recommend marking it unavailable; do not archive it automatically.", requiresManualReview: false };
    }
    return { recommendation: "ARCHIVE", explanation: "The exact product code is confirmed unavailable under a policy that recommends archiving. Approval is still required.", requiresManualReview: false };
  }

  return { recommendation: "MANUAL_REVIEW", explanation: "The supplier result could not be interpreted safely.", requiresManualReview: true };
}
