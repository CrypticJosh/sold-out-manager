import type { JobProductSnapshot, SupplierCheckResult } from "@sold-out-manager/shared";
import {
  isSupplierProductCodeMatch,
  getSupplierProductCode,
  type ManufacturerRule,
  type SupplierStep
} from "./manufacturers";
import { resolveSupplierSequence } from "./supplierSequence";

export type SupplierRunAction =
  | "LIVE_SITE"
  | "STOCK_LIST"
  | "WHEN_ITS_GONE"
  | "AVAILABLE"
  | "UNAVAILABLE"
  | "MANUAL_REVIEW";

export interface SupplierRunPlanItem {
  rowNumber: number;
  sku: string;
  action: SupplierRunAction;
  step?: SupplierStep;
  explanation: string;
}

export interface SupplierRunPlan {
  items: SupplierRunPlanItem[];
  counts: Record<SupplierRunAction, number>;
  total: number;
  actionable: number;
}

/**
 * Build a deterministic, manufacturer-ordered work plan for every product.
 * This is a planner only: it never contacts suppliers or interprets an
 * uploaded stock-list row as evidence. A stock-list step remains queued
 * until its configured comparison has been completed and reviewed.
 */
export function buildSupplierRunPlan(
  rows: JobProductSnapshot[],
  rule: ManufacturerRule,
  evidence: SupplierCheckResult[]
): SupplierRunPlan {
  const skuCounts = new Map<string, number>();
  for (const row of rows) {
    const sku = row.sku.trim();
    if (sku) skuCounts.set(sku, (skuCounts.get(sku) ?? 0) + 1);
  }

  const evidenceBySku = new Map<string, SupplierCheckResult[]>();
  for (const item of evidence) {
    const key = item.sku.trim();
    evidenceBySku.set(key, [...(evidenceBySku.get(key) ?? []), item]);
  }

  const items = rows.map(row => {
    const sku = row.sku.trim();
    if (!sku) {
      return { rowNumber: row.rowNumber, sku, action: "MANUAL_REVIEW" as const, explanation: "Shopify SKU is blank." };
    }
    if ((skuCounts.get(sku) ?? 0) > 1) {
      return { rowNumber: row.rowNumber, sku, action: "MANUAL_REVIEW" as const, explanation: "Duplicate Shopify SKU in this manufacturer job; all duplicate rows require review." };
    }

    const productEvidence = evidenceBySku.get(sku) ?? [];
    const decision = resolveSupplierSequence(
      sku,
      rule.supplierSteps,
      productEvidence,
      supplierId => getSupplierProductCode(sku, rule, supplierId),
      (displayed, expected, supplierId) => isSupplierProductCodeMatch(displayed, expected, rule, supplierId)
    );

    if (decision.status === "AVAILABLE") {
      return { rowNumber: row.rowNumber, sku, action: "AVAILABLE" as const, explanation: decision.explanation };
    }
    if (decision.status === "UNAVAILABLE") {
      return { rowNumber: row.rowNumber, sku, action: "UNAVAILABLE" as const, explanation: decision.explanation };
    }
    if (decision.status === "MANUAL_REVIEW") {
      return { rowNumber: row.rowNumber, sku, action: "MANUAL_REVIEW" as const, explanation: decision.explanation };
    }

    const step = decision.nextStep;
    if (step.method === "STOCK_LIST") {
      return { rowNumber: row.rowNumber, sku, action: "STOCK_LIST" as const, step, explanation: decision.explanation };
    }
    if (step.method === "WHEN_ITS_GONE") {
      return {
        rowNumber: row.rowNumber, sku, action: "WHEN_ITS_GONE" as const, step,
        explanation: "This supplier uses a no-restock policy. Confirm the manufacturer's current status before recording an outcome."
      };
    }
    return { rowNumber: row.rowNumber, sku, action: "LIVE_SITE" as const, step, explanation: decision.explanation };
  });

  const actions: SupplierRunAction[] = ["LIVE_SITE", "STOCK_LIST", "WHEN_ITS_GONE", "AVAILABLE", "UNAVAILABLE", "MANUAL_REVIEW"];
  const counts = Object.fromEntries(actions.map(action => [action, items.filter(item => item.action === action).length])) as Record<SupplierRunAction, number>;
  return {
    items,
    counts,
    total: items.length,
    actionable: counts.LIVE_SITE + counts.STOCK_LIST + counts.WHEN_ITS_GONE
  };
}
