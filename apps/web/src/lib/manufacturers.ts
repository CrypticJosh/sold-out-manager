import type { RecommendationPolicy } from "./recommendations";

export type SupplierMethod = "LIVE_SITE" | "STOCK_LIST" | "WHEN_ITS_GONE";
export type StockListFormat = "CSV" | "XLS";

export interface StockListRequirement {
  id: string;
  label: string;
  format: StockListFormat;
  required: boolean;
  validationNote: string;
  requiresQuantityColumn?: boolean;
}

export interface SupplierStep {
  id: string;
  name: string;
  method: SupplierMethod;
  note?: string;
  /** A missing exact code in this list explicitly triggers the next supplier step. */
  presenceMeansAvailable?: boolean;
  missingCodeMeansFallback?: boolean;
}

export type SupplierQuantityRule =
  | { kind: "POSITIVE_OR_FALLBACK"; supplierId: string; fallbackSupplierId: string }
  | { kind: "UNAVAILABLE_AT_OR_BELOW"; supplierId: string; threshold: number };

export type QuantityEvaluation =
  | { status: "AVAILABLE"; explanation: string }
  | { status: "UNAVAILABLE"; explanation: string }
  | { status: "CHECK_FALLBACK"; fallbackSupplierId: string; explanation: string }
  | { status: "NOT_FOUND"; explanation: string }
  | { status: "MANUAL_REVIEW"; explanation: string };

export interface ManufacturerRule {
  id: string;
  name: string;
  /** Display order within the agreed initial pilot scope, not a claim about the full supplier-sheet priority. */
  pilotOrder: number;
  supplierSteps: SupplierStep[];
  stockLists: StockListRequirement[];
  recommendation: RecommendationPolicy;
  quantityRule?: SupplierQuantityRule;
  requireExactCode: boolean;
  /** Brand prefix normalisation applied before any supplier-specific prefix. */
  skuPrefix?: { prefix: string; mode: "REMOVE" | "COLLAPSE_DUPLICATE" };
  /** Supplier-specific prefix used only to derive the code shown on that supplier site. */
  supplierCodePrefixes?: Record<string, string>;
  specialHandling?: string[];
  notes: string[];
}

const archiveWhenUnavailable: RecommendationPolicy = {
  availableAction: "CONTINUE_SELLING",
  unavailableAction: "ARCHIVE"
};

const markUnavailableWhenGone: RecommendationPolicy = {
  availableAction: "CONTINUE_SELLING",
  unavailableAction: "MARK_UNAVAILABLE"
};

export const INITIAL_MANUFACTURER_RULES: ManufacturerRule[] = ([
  {
    id: "kato", name: "Kato", pilotOrder: 1,
    supplierSteps: [{ id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" }],
    stockLists: [], recommendation: archiveWhenUnavailable, requireExactCode: true,
    supplierCodePrefixes: { gaugemaster: "KAT-" },
    notes: ["Check Gaugemaster first. Internal KAT- SKU prefix is not part of the Gaugemaster product code."]
  },
  {
    id: "lionheart", name: "Lionheart", pilotOrder: 2,
    supplierSteps: [
      { id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" },
      { id: "dapol-stock-list", name: "Dapol stock list", method: "STOCK_LIST", note: "Dapol list is published periodically; #D indicates discontinued." }
    ],
    stockLists: [{ id: "dapol-stock-list", label: "Dapol stock list", format: "CSV", required: false, validationNote: "Use the latest available Dapol list; #D means discontinued." }],
    recommendation: archiveWhenUnavailable, requireExactCode: true,
    skuPrefix: { prefix: "LHT-", mode: "COLLAPSE_DUPLICATE" },
    notes: ["Dapol stock list is normally updated monthly or every couple of months.", "Collapse a duplicated LHT- prefix to one; retain the single prefix in the supplier-facing code."]
  },
  {
    id: "dapol", name: "Dapol", pilotOrder: 12,
    supplierSteps: [
      { id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" },
      { id: "dapol-stock-list", name: "Dapol stock list", method: "STOCK_LIST", note: "Use the latest available list; #D indicates discontinued." }
    ],
    stockLists: [{ id: "dapol-stock-list", label: "Dapol stock list", format: "CSV", required: false, validationNote: "Use the latest available Dapol list; #D means discontinued." }],
    recommendation: archiveWhenUnavailable, requireExactCode: true,
    skuPrefix: { prefix: "DAP-", mode: "REMOVE" },
    notes: ["Check Gaugemaster, then the latest Dapol stock list. A #D code indicates discontinued.", "The DAP- internal Shopify prefix is removed from the supplier-facing product code."]
  },
  {
    id: "oxford-diecast", name: "Oxford Diecast", pilotOrder: 3,
    supplierSteps: [
      { id: "oxford-diecast-list", name: "Oxford Diecast stock list", method: "STOCK_LIST", presenceMeansAvailable: true, missingCodeMeansFallback: true },
      { id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" },
      { id: "john-ayrey", name: "John Ayrey", method: "LIVE_SITE" },
      { id: "cleveland-diecast", name: "Cleveland Diecast", method: "LIVE_SITE" }
    ],
    stockLists: [{ id: "oxford-diecast-list", label: "Oxford Diecast stock list", format: "XLS", required: true, validationNote: "An exact product-code match anywhere in this workbook confirms Oxford Diecast availability. Quantity is not used. A code absent from the list proceeds to the configured live supplier checks." }],
    recommendation: archiveWhenUnavailable, requireExactCode: true,
    notes: ["The stock list is manually downloaded from Dropbox for each job.", "An exact product-code match anywhere in the supplied workbook means AVAILABLE; the Quantity column is ignored. An absent code proceeds to Gaugemaster, then John Ayrey and Cleveland Diecast."]
  },
  {
    id: "oxford-rail", name: "Oxford Rail", pilotOrder: 4,
    supplierSteps: [
      { id: "gaugemaster", name: "Gaugemaster", method: "LIVE_SITE" },
      { id: "john-ayrey", name: "John Ayrey", method: "LIVE_SITE" }
    ],
    stockLists: [], recommendation: archiveWhenUnavailable, requireExactCode: true, notes: []
  },
  {
    id: "rapido-trains-uk", name: "Rapido Trains UK", pilotOrder: 5,
    supplierSteps: [{ id: "rapido-order-portal", name: "Rapido Order Portal", method: "LIVE_SITE", note: "Availability is read from the order portal, not its search bar." }],
    stockLists: [], recommendation: archiveWhenUnavailable, requireExactCode: true,
    skuPrefix: { prefix: "RAP-", mode: "REMOVE" },
    quantityRule: { kind: "UNAVAILABLE_AT_OR_BELOW", supplierId: "rapido-order-portal", threshold: 5 },
    specialHandling: ["Rapido portal quantity of 5 or fewer is treated as unavailable."],
    notes: ["Use Ctrl+F in the order portal to locate the exact code."]
  },
  {
    id: "scalextric", name: "Scalextric", pilotOrder: 6,
    supplierSteps: [
      { id: "hornby-stock-list", name: "Hornby stock list", method: "STOCK_LIST", note: "Quantity above zero confirms stock; zero or missing code triggers the Scalextric website check.", missingCodeMeansFallback: true },
      { id: "scalextric-site", name: "Scalextric", method: "LIVE_SITE", note: "Fallback when the code is absent from the Hornby list or its quantity is zero." }
    ],
    stockLists: [{ id: "hornby-stock-list", label: "Hornby stock list", format: "CSV", required: true, validationNote: "Map the exact product-code column and the quantity column. Positive quantity is in stock; zero or absent code triggers the Scalextric site check.", requiresQuantityColumn: true }],
    recommendation: { ...archiveWhenUnavailable, requireApprovalForAvailable: true }, requireExactCode: true,
    quantityRule: { kind: "POSITIVE_OR_FALLBACK", supplierId: "hornby-stock-list", fallbackSupplierId: "scalextric-site" },
    specialHandling: ["If the Scalextric website confirms availability, send the list to Warren before any archive decision."],
    notes: ["A product present on the Hornby stock list is normally treated as in stock for applicable brands; Scalextric uses its stated quantity rule."]
  },
  {
    id: "scenecraft", name: "Scenecraft", pilotOrder: 7,
    supplierSteps: [{ id: "bachmann", name: "Bachmann", method: "LIVE_SITE" }],
    stockLists: [], recommendation: markUnavailableWhenGone, requireExactCode: true,
    skuPrefix: { prefix: "SCE-", mode: "REMOVE" },
    specialHandling: ["Special code families SCE-42-, SCE-44- and SCE-47- need the previously discussed exception handling confirmed before automated decisions.", "Bachmann classification requires both Stock Availability and ETA: Out of stock + Arrived means discontinued; Out of stock + any other non-empty ETA means preorder."],
    notes: ["Read both Stock Availability and ETA from the exact product page. In stock means AVAILABLE. Out of stock + ETA Arrived means discontinued/UNAVAILABLE. Out of stock + any other non-empty ETA means preorder/AVAILABLE_TO_ORDER. Missing or unfamiliar wording requires manual review.", "When confirmed discontinued, recommend unavailable/NLA rather than automatically archiving."]
  },
  {
    id: "cavalex-models", name: "Cavalex Models", pilotOrder: 8,
    supplierSteps: [{ id: "when-its-gone", name: "When it's gone, it's gone", method: "WHEN_ITS_GONE" }],
    stockLists: [], recommendation: markUnavailableWhenGone, requireExactCode: true,
    notes: ["No alternative supplier checks. Confirmed unavailable means recommend unavailable/NLA; never auto-archive."]
  },
  {
    id: "accurascale", name: "Accurascale", pilotOrder: 11,
    supplierSteps: [{ id: "accurascale-trade", name: "Accurascale Trade", method: "LIVE_SITE" }],
    stockLists: [], recommendation: archiveWhenUnavailable, requireExactCode: true,
    skuPrefix: { prefix: "ACC-", mode: "REMOVE" },
    specialHandling: ["Accurascale product codes can differ from Shopify SKUs; title/running-number fallback is a manual review only until exact matching rules are confirmed."],
    notes: ["Remove the first ACC- from duplicated ACC-ACC… SKUs, leaving the ACC product-code prefix."]
  },
  {
    id: "revolution-trains", name: "Revolution Trains", pilotOrder: 9,
    supplierSteps: [{ id: "when-its-gone", name: "When it's gone, it's gone", method: "WHEN_ITS_GONE" }],
    stockLists: [], recommendation: markUnavailableWhenGone, requireExactCode: true,
    notes: ["No alternative supplier checks. Confirmed unavailable means recommend unavailable/NLA; never auto-archive."]
  },
  {
    id: "heljan", name: "Heljan", pilotOrder: 10,
    supplierSteps: [{ id: "when-its-gone", name: "When it's gone, it's gone", method: "WHEN_ITS_GONE" }],
    stockLists: [], recommendation: markUnavailableWhenGone, requireExactCode: true,
    notes: ["No alternative supplier checks. Confirmed unavailable means recommend unavailable/NLA; never auto-archive."]
  }
] satisfies ManufacturerRule[]).sort((a, b) => a.pilotOrder - b.pilotOrder);

export function getManufacturerRule(id: string): ManufacturerRule | undefined {
  return INITIAL_MANUFACTURER_RULES.find(rule => rule.id === id);
}

export function validateManufacturerRegistry(rules: ManufacturerRule[] = INITIAL_MANUFACTURER_RULES): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const rule of rules) {
    if (!rule.id.trim() || ids.has(rule.id)) errors.push(`Duplicate or blank manufacturer id: ${rule.id}`);
    ids.add(rule.id);
    if (orders.has(rule.pilotOrder)) errors.push(`Duplicate pilot order: ${rule.pilotOrder}`);
    orders.add(rule.pilotOrder);
    if (rule.supplierSteps.length === 0) errors.push(`${rule.name} has no supplier steps.`);
    if (rule.requireExactCode !== true) errors.push(`${rule.name} must require exact code matching.`);
    for (const stockList of rule.stockLists) {
      if (!rule.supplierSteps.some(step => step.id === stockList.id && step.method === "STOCK_LIST")) {
        errors.push(`${rule.name}: stock list ${stockList.id} has no matching supplier step.`);
      }
    }
    if (rule.supplierSteps.some(step => step.method === "WHEN_ITS_GONE") && rule.supplierSteps.length !== 1) {
      errors.push(`${rule.name}: When it's gone, it's gone must not have fallback suppliers.`);
    }
  }
  return errors;
}

/** Return the supplier-facing code without changing the canonical Shopify SKU. */
export function getSupplierProductCode(sku: string, rule: ManufacturerRule | undefined, supplierId: string): string {
  let code = sku.trim();
  const brandPrefix = rule?.skuPrefix;
  if (brandPrefix && code.toUpperCase().startsWith(brandPrefix.prefix.toUpperCase())) {
    if (brandPrefix.mode === "REMOVE") {
      code = code.slice(brandPrefix.prefix.length);
    } else {
      const remainder = code.slice(brandPrefix.prefix.length);
      if (remainder.toUpperCase().startsWith(brandPrefix.prefix.toUpperCase())) {
        code = remainder;
      }
    }
  }
  const supplierPrefix = rule?.supplierCodePrefixes?.[supplierId];
  return supplierPrefix && code.toUpperCase().startsWith(supplierPrefix.toUpperCase())
    ? code.slice(supplierPrefix.length)
    : code;
}


/**
 * Validate a supplier-displayed code against the canonical supplier-facing code.
 * Equivalences are explicit and manufacturer/supplier scoped; all other codes
 * must match exactly after trimming and case normalisation.
 */
export function isSupplierProductCodeMatch(
  displayedCode: string,
  expectedCode: string,
  rule: ManufacturerRule | undefined,
  supplierId: string
): boolean {
  const displayed = displayedCode.trim().toUpperCase();
  const expected = expectedCode.trim().toUpperCase();
  if (!displayed || !expected) return false;
  if (displayed === expected) return true;
  // Gaugemaster's Kato catalogue uses an internal K-prefixed SKU while
  // showing the unprefixed manufacturer code in search results.
  if (rule?.id !== "kato" || supplierId !== "gaugemaster") return false;
  return displayed === `K${expected}` ||
    (expected.startsWith("800-") && displayed === `KSPARE ${expected.slice(4)}`);
}
