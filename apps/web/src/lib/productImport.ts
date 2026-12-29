export type ImportDisposition =
  | "ELIGIBLE"
  | "CONTINUE_SELLING"
  | "BARGAIN"
  | "PRE_OWNED"
  | "STOCKED"
  | "MANUAL_REVIEW";

export interface ImportedProduct {
  rowNumber: number;
  sku: string;
  vendor: string;
  tags: string[];
  inventoryPolicy: string;
  warehouse: number | null;
  shop: number | null;
  station: number | null;
  disposition: ImportDisposition;
  reason: string;
  raw: Record<string, string>;
}

export interface ImportResult {
  filename: string;
  importedAt: string;
  totalRows: number;
  products: ImportedProduct[];
  counts: Record<ImportDisposition, number>;
  manufacturers: Array<{ vendor: string; count: number }>;
  warnings: string[];
}

const REQUIRED_COLUMNS = [
  "Vendor", "Tags", "Variant SKU", "Variant Inventory Policy",
  "Inventory Available: Shop", "Inventory Available: Station",
  "Inventory Available: Warehouse"
] as const;

export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(value => value.trim() !== "")) rows.push(row);
  if (quoted) throw new Error("The CSV contains an opening quote without a matching closing quote.");
  return rows;
}

function readQuantity(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function parseShopifyExport(source: string, filename: string): ImportResult {
  const rows = parseCsv(source);
  if (rows.length < 2) throw new Error("The file does not contain any product rows.");
  const headers = rows[0].map((value, i) => (i === 0 ? value.replace(/^\uFEFF/, "") : value).trim());
  const duplicates = headers.filter((header, index) => headers.indexOf(header) !== index);
  if (duplicates.length) throw new Error("Duplicate column headings found: " + [...new Set(duplicates)].join(", "));
  const missing = REQUIRED_COLUMNS.filter(header => !headers.includes(header));
  if (missing.length) throw new Error("Missing required columns: " + missing.join(", "));
  const rawRows = rows.slice(1).map((cells, index) => {
    const raw: Record<string, string> = {};
    headers.forEach((header, i) => { raw[header] = (cells[i] ?? "").trim(); });
    return { rowNumber: index + 2, raw, malformed: cells.length !== headers.length };
  });

  const skuRows = new Map<string, number[]>();
  for (const item of rawRows) {
    const sku = item.raw["Variant SKU"].trim();
    if (sku) skuRows.set(sku, [...(skuRows.get(sku) ?? []), item.rowNumber]);
  }

  const products: ImportedProduct[] = rawRows.map(({ rowNumber, raw, malformed }) => {
    const sku = raw["Variant SKU"];
    const vendor = raw.Vendor || "Unspecified manufacturer";
    const tags = raw.Tags.split(",").map(tag => tag.trim()).filter(Boolean);
    const policy = raw["Variant Inventory Policy"].trim().toLowerCase();
    const warehouse = readQuantity(raw["Inventory Available: Warehouse"]);
    const shop = readQuantity(raw["Inventory Available: Shop"]);
    const station = readQuantity(raw["Inventory Available: Station"]);
    let disposition: ImportDisposition = "MANUAL_REVIEW";
    let reason = "The row needs manual validation.";

    if (malformed) reason = "The row has a different number of columns from the header.";
    else if (!sku) reason = "SKU is missing.";
    else if (!raw.Vendor) reason = "Manufacturer (Vendor) is missing.";
    else if ((skuRows.get(sku)?.length ?? 0) > 1) reason = "Duplicate SKU appears on multiple export rows.";
    else if (sku.toUpperCase().endsWith("-PO")) {
      disposition = "PRE_OWNED"; reason = "Pre-owned SKU ending in -PO is excluded from this job.";
    } else if (tags.some(tag => tag.toLowerCase() === "bargain")) {
      disposition = "BARGAIN"; reason = "Bargain-tagged product is left unchanged.";
    } else if (policy === "continue") {
      disposition = "CONTINUE_SELLING"; reason = "Continue selling is enabled, so this product is excluded.";
    } else if (policy !== "deny") reason = policy ? "Unrecognised inventory policy: " + policy : "Inventory policy is blank.";
    else if (warehouse === null) reason = "Warehouse inventory is blank.";
    else if (Number.isNaN(warehouse)) reason = "Warehouse inventory is not a valid number.";
    else if (warehouse < 0) reason = "Warehouse inventory is negative and requires investigation.";
    else if (shop !== null && (!Number.isFinite(shop) || shop < 0)) reason = "Shop inventory is negative or invalid and requires investigation.";
    else if (station !== null && (!Number.isFinite(station) || station < 0)) reason = "Station inventory is negative or invalid and requires investigation.";
    else if (warehouse > 0) {
      disposition = "STOCKED"; reason = "Warehouse has stock, so supplier checking is not required.";
    } else {
      disposition = "ELIGIBLE"; reason = "Inventory policy is deny and warehouse quantity is exactly zero.";
    }

    return { rowNumber, sku, vendor, tags, inventoryPolicy: policy, warehouse, shop, station, disposition, reason, raw };
  });

  const dispositions: ImportDisposition[] = ["ELIGIBLE", "CONTINUE_SELLING", "BARGAIN", "PRE_OWNED", "STOCKED", "MANUAL_REVIEW"];
  const counts = Object.fromEntries(dispositions.map(key => [key, products.filter(product => product.disposition === key).length])) as Record<ImportDisposition, number>;
  const vendorCounts = new Map<string, number>();
  for (const product of products) if (product.disposition === "ELIGIBLE") {
    vendorCounts.set(product.vendor, (vendorCounts.get(product.vendor) ?? 0) + 1);
  }
  const warnings: string[] = [];
  const blankShop = products.filter(product => product.shop === null).length;
  const blankStation = products.filter(product => product.station === null).length;
  if (blankShop) warnings.push(blankShop + " row(s) have blank Shop inventory; blank values are preserved, not treated as zero.");
  if (blankStation) warnings.push(blankStation + " row(s) have blank Station inventory; blank values are preserved, not treated as zero.");
  if (products.some(product => product.disposition === "MANUAL_REVIEW")) warnings.push("Manual-review rows are excluded from supplier checking.");
  return {
    filename, importedAt: new Date().toISOString(), totalRows: products.length, products, counts,
    manufacturers: [...vendorCounts].map(([vendor, count]) => ({ vendor, count })).sort((a, b) => b.count - a.count || a.vendor.localeCompare(b.vendor)),
    warnings
  };
}
