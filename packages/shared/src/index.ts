export type SupplierAvailability =
  | "AVAILABLE"
  | "UNAVAILABLE"
  | "AVAILABLE_TO_ORDER"
  | "NOT_FOUND"
  | "AMBIGUOUS"
  | "CHECK_FAILED"
  | "NOT_CHECKED";

export type ProductRecommendation =
  | "CONTINUE_SELLING"
  | "ARCHIVE"
  | "DISABLE_ONLINE_STORE"\n  | "MARK_UNAVAILABLE"
  | "MANUAL_REVIEW"
  | "EXCLUDED";

export interface ProductRecord {
  productId: string;
  handle: string;
  variantId: string;
  sku: string;
  title: string;
  vendor: string;
  tags: string[];
  status: "ACTIVE" | "ARCHIVED" | "DRAFT";
  inventory: {
    warehouse: number | null;
    shop: number | null;
    station: number | null;
  };
  continueSellingWhenOutOfStock: boolean | null;
  availability: string | null;
}

export interface SupplierCheckResult {
  sku: string;
  supplierId: string;
  supplierName: string;
  matchedCode: string | null;
  availability: SupplierAvailability;
  rawAvailability: string | null;
  productUrl: string | null;
  checkedAt: string;
  detail?: string;
}

export interface ProductReview {
  product: ProductRecord;
  recommendation: ProductRecommendation;
  explanation: string;
  supplierResult?: SupplierCheckResult;
  approved: boolean;
  excludedFromApproval: boolean;
}

export type JobStatus = "DRAFT" | "READY" | "RUNNING" | "PAUSED" | "REVIEW" | "COMPLETED" | "FAILED";

export interface ReviewJob {
  id: string;
  manufacturer: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  totalProducts: number;
  processedProducts: number;
}
