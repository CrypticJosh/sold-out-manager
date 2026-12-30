import { parseCsv } from "./productImport";

export type StockListMatchStatus = "PRESENT" | "AVAILABLE" | "CHECK_FALLBACK" | "NOT_FOUND" | "MANUAL_REVIEW";
export interface StockListMatch {
  sku: string;
  status: StockListMatchStatus;
  quantity?: number;
  explanation: string;
}
export interface StockListMatchOptions {
  codeColumn: string;
  quantityColumn?: string;
  positiveQuantityUsesFallback?: boolean;
  /** Any exact code occurrence confirms presence; quantity, duplicate rows and row width are ignored. */
  presenceMeansAvailable?: boolean;
  getProductCode?: (sku: string) => string;
}

function parseQuantity(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number.NaN;
}

/** Match already-parsed spreadsheet rows. Exact, case-sensitive matching after trimming; never fuzzy-matches. */
export function matchProductRowsToStockList(
  rows: string[][],
  products: Array<{ sku: string }>,
  options: StockListMatchOptions
): StockListMatch[] {
  if (rows.length < 2) throw new Error("The stock list must contain a header and at least one data row.");
  const headers = rows[0].map((value, index) => (index === 0 ? value.replace(/^\uFEFF/, "") : value).trim());
  if (headers.some(header => !header) || new Set(headers).size !== headers.length) {
    throw new Error("The stock list contains blank or duplicate column headings.");
  }
  const codeIndex = headers.indexOf(options.codeColumn);
  if (codeIndex < 0) throw new Error("The mapped product-code column is not present in the stock list.");
  const quantityIndex = options.quantityColumn ? headers.indexOf(options.quantityColumn) : -1;
  if (options.quantityColumn && quantityIndex < 0) throw new Error("The mapped quantity column is not present in the stock list.");
  if (options.positiveQuantityUsesFallback && quantityIndex < 0) throw new Error("A quantity column is required for this stock-list rule.");

  const records = new Map<string, Array<{ quantity?: number | null; malformed: boolean }>>();
  for (const cells of rows.slice(1)) {
    const code = (cells[codeIndex] ?? "").trim();
    if (!code) continue;
    const malformed = cells.length !== headers.length;
    const quantity = quantityIndex >= 0 ? parseQuantity(cells[quantityIndex] ?? "") : undefined;
    records.set(code, [...(records.get(code) ?? []), { quantity, malformed }]);
  }

  return products.map(({ sku }) => {
    const code = (options.getProductCode?.(sku) ?? sku).trim();
    const matches = records.get(code) ?? [];
    if (!sku.trim()) return { sku, status: "MANUAL_REVIEW", explanation: "Shopify SKU is blank; exact matching cannot be performed." };
    if (!matches.length) return { sku, status: "NOT_FOUND", explanation: `No exact, case-sensitive product-code match was found for supplier code ${code} in the uploaded stock list.` };
    if (options.presenceMeansAvailable) {
      return { sku, status: "PRESENT", explanation: "The exact product code appears in the configured stock list; this manufacturer treats any occurrence as available." };
    }
    if (matches.length > 1) return { sku, status: "MANUAL_REVIEW", explanation: "The product code appears more than once in the stock list; duplicate rows need review." };
    const record = matches[0];
    if (record.malformed) return { sku, status: "MANUAL_REVIEW", explanation: "The matching stock-list row has a different number of columns from the header." };
    if (quantityIndex < 0) return { sku, status: "PRESENT", explanation: "An exact product-code match was found. This list has no mapped quantity rule." };
    if (record.quantity === null || record.quantity === undefined || Number.isNaN(record.quantity)) {
      return { sku, status: "MANUAL_REVIEW", explanation: "The matching row has a blank, negative or invalid quantity." };
    }
    if (options.positiveQuantityUsesFallback) {
      return record.quantity > 0
        ? { sku, status: "AVAILABLE", quantity: record.quantity, explanation: "Exact code matched and quantity is above zero." }
        : { sku, status: "CHECK_FALLBACK", quantity: record.quantity, explanation: "Exact code matched but quantity is zero; continue to the configured supplier fallback." };
    }
    return { sku, status: "PRESENT", quantity: record.quantity, explanation: "Exact product-code match found with a valid quantity." };
  });
}

/** CSV compatibility wrapper; XLS and CSV uploads share the same row matcher. */
export function matchProductsToStockList(
  source: string,
  products: Array<{ sku: string }>,
  options: StockListMatchOptions
): StockListMatch[] {
  return matchProductRowsToStockList(parseCsv(source), products, options);
}
