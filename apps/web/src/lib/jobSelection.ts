import type { ReviewJob } from "@sold-out-manager/shared";
import type { ManufacturerRule } from "./manufacturers";
import type { ImportResult } from "./productImport";
import { createReviewJob } from "./jobWorkflow";

export function buildManufacturerJobDraft(
  result: ImportResult,
  rule: ManufacturerRule,
  selectedVendor: string,
  id: string,
  now?: string
): ReviewJob {
  if (!selectedVendor.trim()) throw new Error("Choose the matching Vendor value from the Shopify export.");
  const products = result.products.filter(product =>
    product.disposition === "ELIGIBLE" && product.vendor === selectedVendor
  );
  if (products.length === 0) {
    throw new Error(`No eligible products were found for the selected Vendor value "${selectedVendor}". Check the manufacturer-to-vendor mapping.`);
  }
  const job = createReviewJob({
    id,
    manufacturer: rule.name,
    manufacturerId: rule.id,
    totalProducts: products.length,
    now
  });
  return {
    ...job,
    currentStep: "Stock-list uploads",
    productRows: products.map(product => ({
      rowNumber: product.rowNumber,
      sku: product.sku,
      vendor: product.vendor,
      tags: [...product.tags],
      warehouse: product.warehouse,
      shop: product.shop,
      station: product.station
    }))
  };
}
