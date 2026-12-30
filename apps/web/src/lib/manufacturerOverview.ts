import type { JobProductSnapshot } from "@sold-out-manager/shared";
import type { ImportDisposition, ImportedProduct } from "./productImport";
import { INITIAL_MANUFACTURER_RULES } from "./manufacturers";
import { buildSupplierRunPlan, type SupplierRunAction } from "./supplierRunPlan";

export interface ManufacturerOverviewRow {
  manufacturerId: string;
  manufacturer: string;
  pilotOrder: number;
  vendor: string | null;
  total: number;
  eligible: number;
  manualReview: number;
  excluded: number;
  dispositions: Record<ImportDisposition, number>;
  nextActions: Record<SupplierRunAction, number>;
}

const emptyActions = (): Record<SupplierRunAction, number> => ({
  LIVE_SITE: 0, STOCK_LIST: 0, WHEN_ITS_GONE: 0, AVAILABLE: 0, UNAVAILABLE: 0, MANUAL_REVIEW: 0
});

const normalise = (value: string) => value.trim().toLocaleLowerCase().replace(/\\s+/g, " ");

export function buildManufacturerOverview(products: ImportedProduct[]): {
  manufacturers: ManufacturerOverviewRow[];
  unmappedVendors: Array<{ vendor: string; total: number; eligible: number }>;
} {
  const mappedVendors = new Set<string>();
  const manufacturers = INITIAL_MANUFACTURER_RULES.map(rule => {
    const vendorProducts = products.filter(product => normalise(product.vendor) === normalise(rule.name));
    const vendor = vendorProducts[0]?.vendor ?? null;
    if (vendor) mappedVendors.add(normalise(vendor));
    const dispositions = Object.fromEntries(
      (["ELIGIBLE", "CONTINUE_SELLING", "BARGAIN", "PRE_OWNED", "STOCKED", "MANUAL_REVIEW"] as ImportDisposition[])
        .map(disposition => [disposition, vendorProducts.filter(product => product.disposition === disposition).length])
    ) as Record<ImportDisposition, number>;
    const eligible = vendorProducts.filter(product => product.disposition === "ELIGIBLE");
    const rows: JobProductSnapshot[] = eligible.map(({ rowNumber, sku, vendor: rowVendor, tags, warehouse, shop, station }) => ({
      rowNumber, sku, vendor: rowVendor, tags, warehouse, shop, station
    }));
    const plan = buildSupplierRunPlan(rows, rule, []);
    return {
      manufacturerId: rule.id,
      manufacturer: rule.name,
      pilotOrder: rule.pilotOrder,
      vendor,
      total: vendorProducts.length,
      eligible: eligible.length,
      manualReview: dispositions.MANUAL_REVIEW,
      excluded: dispositions.CONTINUE_SELLING + dispositions.BARGAIN + dispositions.PRE_OWNED + dispositions.STOCKED,
      dispositions,
      nextActions: plan.counts
    };
  });

  const vendorGroups = new Map<string, ImportedProduct[]>();
  for (const product of products) {
    const key = product.vendor.trim();
    if (!key || mappedVendors.has(normalise(key))) continue;
    vendorGroups.set(key, [...(vendorGroups.get(key) ?? []), product]);
  }
  const unmappedVendors = [...vendorGroups].map(([vendor, rows]) => ({
    vendor,
    total: rows.length,
    eligible: rows.filter(row => row.disposition === "ELIGIBLE").length
  })).sort((a, b) => b.eligible - a.eligible || a.vendor.localeCompare(b.vendor));

  return { manufacturers, unmappedVendors };
}
