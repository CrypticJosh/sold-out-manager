import type { SupplierCheckResult } from "@sold-out-manager/shared";
import type { SupplierStep } from "./manufacturers";

export type SupplierSequenceDecision =
  | { status: "CHECK_SUPPLIER"; nextStep: SupplierStep; explanation: string }
  | { status: "AVAILABLE"; winningResult: SupplierCheckResult; explanation: string }
  | { status: "UNAVAILABLE"; lastResult: SupplierCheckResult; explanation: string }
  | { status: "MANUAL_REVIEW"; result?: SupplierCheckResult; explanation: string };

/**
 * Resolves the next action in a manufacturer's ordered supplier chain.
 * Exact-code results can advance the sequence. Explicit no-match fallbacks
 * are accepted only where the manufacturer step configures that behaviour.
 * Technical failures and inconclusive outcomes always stop it.
 * This function plans the next action; it does not browse or contact suppliers.
 */
export function resolveSupplierSequence(
  sku: string,
  steps: SupplierStep[],
  results: SupplierCheckResult[],
  expectedCodeForSupplier: (supplierId: string) => string = () => sku.trim(),
  isSupplierCodeMatch: (displayedCode: string, expectedCode: string, supplierId: string) => boolean = (displayedCode, expectedCode) => displayedCode.trim() === expectedCode.trim()
): SupplierSequenceDecision {
  const code = sku.trim();
  if (!code) return { status: "MANUAL_REVIEW", explanation: "The Shopify SKU is blank; supplier checks cannot be sequenced safely." };
  if (!steps.length) return { status: "MANUAL_REVIEW", explanation: "No supplier steps are configured for this manufacturer." };

  const bySupplier = new Map<string, SupplierCheckResult[]>();
  for (const result of results) {
    bySupplier.set(result.supplierId, [...(bySupplier.get(result.supplierId) ?? []), result]);
  }
  for (const [supplierId, supplierResults] of bySupplier) {
    if (supplierResults.length > 1) {
      return { status: "MANUAL_REVIEW", result: supplierResults[0], explanation: `More than one result exists for supplier "${supplierId}". Reconcile the evidence before continuing.` };
    }
    if (!steps.some(step => step.id === supplierId)) {
      return { status: "MANUAL_REVIEW", result: supplierResults[0], explanation: `A result was recorded for unconfigured supplier "${supplierId}".` };
    }
  }

  let lastUnavailable: SupplierCheckResult | undefined;
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const result = bySupplier.get(step.id)?.[0];
    if (!result) {
      const laterResult = steps.slice(index + 1).some(later => bySupplier.has(later.id));
      if (laterResult) {
        return { status: "MANUAL_REVIEW", explanation: `A later supplier was checked before "${step.name}". Confirm the required supplier order.` };
      }
      return {
        status: "CHECK_SUPPLIER",
        nextStep: step,
        explanation: lastUnavailable
          ? `The previous supplier confirmed unavailable. Continue to ${step.name} in the configured order.`
          : `Start with the first configured supplier: ${step.name}.`
      };
    }

    const expectedSupplierCode = expectedCodeForSupplier(step.id).trim();
    const confirmedNoExactFallback = result.matchType === "NO_EXACT_RESULT" && result.availability === "UNAVAILABLE" && ((step.id === "gaugemaster" && step.method === "LIVE_SITE") || (step.method === "STOCK_LIST" && step.missingCodeMeansFallback === true));
    if (result.sku.trim() !== code || (!confirmedNoExactFallback && (!result.matchedCode || !isSupplierCodeMatch(result.matchedCode, expectedSupplierCode, step.id)))) {
      return { status: "MANUAL_REVIEW", result, explanation: `The product code returned by ${step.name} does not exactly match the expected supplier code ${expectedSupplierCode} for Shopify SKU ${code}.` };
    }
    if (result.supplierId !== step.id) {
      return { status: "MANUAL_REVIEW", result, explanation: "The supplier result does not match the configured step." };
    }
    if (result.availability === "AVAILABLE") {
      return { status: "AVAILABLE", winningResult: result, explanation: `Exact product code confirmed available at ${step.name}. Stop checking further suppliers.` };
    }
    if (result.availability === "UNAVAILABLE") {
      lastUnavailable = result;
      continue;
    }
    return {
      status: "MANUAL_REVIEW",
      result,
      explanation: result.availability === "CHECK_FAILED"
        ? `The check at ${step.name} failed. A technical failure is not evidence of unavailability.`
        : `The result from ${step.name} is inconclusive (${result.availability}). Manual review is required before continuing.`
    };
  }

  return {
    status: "UNAVAILABLE",
    lastResult: lastUnavailable!,
    explanation: `Every configured supplier confirmed the exact product code unavailable. No further supplier fallback remains.`
  };
}
