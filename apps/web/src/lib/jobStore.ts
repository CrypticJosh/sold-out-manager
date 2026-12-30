import type { ImportResult } from "./productImport";
import type { ReviewJob, SupplierCheckResult } from "@sold-out-manager/shared";

const DATABASE = "sold-out-manager";
const STORE = "imports";
const JOB_STORE = "jobs";
const FILE_STORE = "job-files";
const EVIDENCE_STORE = "supplier-evidence";
const BATCH_STORE = "batch-checkpoints";
const VERSION = 5;

export interface BatchCheckpoint {
  jobId: string;
  status: "RUNNING" | "PAUSED" | "COMPLETED";
  nextIndex: number;
  total: number;
  tabId: number | null;
  lastSku: string | null;
  queueSkus?: string[];
  updatedAt: string;
}

export interface StoredSupplierEvidence {
  id: string;
  jobId: string;
  result: SupplierCheckResult;
  recordedAt: string;
  recordedBy: "MANUAL" | "BROWSER_EXTENSION" | "STOCK_LIST";
}

export interface StoredJobFile {
  id: string;
  jobId: string;
  requirementId: string;
  fileName: string;
  format: "CSV" | "XLS";
  size: number;
  uploadedAt: string;
  blob: Blob;
  validationStatus: "AWAITING_VALIDATION" | "MAPPED";
  headers?: string[];
  codeColumn?: string;
  quantityColumn?: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(JOB_STORE)) db.createObjectStore(JOB_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        const files = db.createObjectStore(FILE_STORE, { keyPath: "id" });
        files.createIndex("jobId", "jobId", { unique: false });
      }
      if (!db.objectStoreNames.contains(EVIDENCE_STORE)) {
        const evidence = db.createObjectStore(EVIDENCE_STORE, { keyPath: "id" });
        evidence.createIndex("jobId", "jobId", { unique: false });
      }
      if (!db.objectStoreNames.contains(BATCH_STORE)) db.createObjectStore(BATCH_STORE, { keyPath: "jobId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local job storage."));
  });
}

async function runTransaction<T>(storeName: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, message: string): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));
      let result: T | undefined;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error ?? new Error(message));
      transaction.oncomplete = () => resolve(result as T);
      transaction.onerror = () => reject(transaction.error ?? new Error(message));
      transaction.onabort = () => reject(transaction.error ?? new Error(message));
    });
  } finally { db.close(); }
}

export async function saveImport(result: ImportResult): Promise<void> {
  await runTransaction(STORE, "readwrite", store => store.put({ id: "latest", result }), "Could not save the import.");
}
export async function loadImport(): Promise<ImportResult | null> {
  const record = await runTransaction<{ result?: ImportResult } | undefined>(STORE, "readonly", store => store.get("latest"), "Could not restore the saved import.");
  return record?.result ?? null;
}
export async function clearImport(): Promise<void> {
  await runTransaction(STORE, "readwrite", store => store.delete("latest"), "Could not clear local job storage.");
}
export async function saveReviewJob(job: ReviewJob): Promise<void> {
  await runTransaction(JOB_STORE, "readwrite", store => store.put(job), "Could not save the job checkpoint.");
}
export async function loadReviewJob(id: string): Promise<ReviewJob | null> {
  return (await runTransaction<ReviewJob | undefined>(JOB_STORE, "readonly", store => store.get(id), "Could not restore the job checkpoint.")) ?? null;
}
export async function listReviewJobs(): Promise<ReviewJob[]> {
  return (await runTransaction<ReviewJob[]>(JOB_STORE, "readonly", store => store.getAll(), "Could not list saved jobs.")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function deleteReviewJob(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([JOB_STORE, FILE_STORE, EVIDENCE_STORE, BATCH_STORE], "readwrite");
      transaction.objectStore(JOB_STORE).delete(id);
      transaction.objectStore(BATCH_STORE).delete(id);
      const evidenceIndex = transaction.objectStore(EVIDENCE_STORE).index("jobId");
      const evidenceRequest = evidenceIndex.openKeyCursor(IDBKeyRange.only(id));
      evidenceRequest.onsuccess = () => {
        const cursor = evidenceRequest.result;
        if (cursor) { transaction.objectStore(EVIDENCE_STORE).delete(cursor.primaryKey); cursor.continue(); }
      };
      const index = transaction.objectStore(FILE_STORE).index("jobId");
      const request = index.openKeyCursor(IDBKeyRange.only(id));
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) { transaction.objectStore(FILE_STORE).delete(cursor.primaryKey); cursor.continue(); }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the saved job."));
    });
  } finally { db.close(); }
}
export async function saveJobFile(file: StoredJobFile): Promise<void> {
  await runTransaction(FILE_STORE, "readwrite", store => store.put(file), "Could not save the stock-list file.");
}
export async function listJobFiles(jobId: string): Promise<StoredJobFile[]> {
  return runTransaction<StoredJobFile[]>(FILE_STORE, "readonly", store => store.index("jobId").getAll(IDBKeyRange.only(jobId)), "Could not load the job's stock-list files.");
}
export async function deleteJobFile(id: string): Promise<void> {
  await runTransaction(FILE_STORE, "readwrite", store => store.delete(id), "Could not remove the stock-list file.");
}

/** Clears every object store before attempting database deletion, so an open second tab cannot leave saved jobs behind. */
export async function clearLocalWorkspace(): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const names = Array.from(db.objectStoreNames);
      if (!names.length) { resolve(); return; }
      const transaction = db.transaction(names, "readwrite");
      for (const name of names) transaction.objectStore(name).clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear all local workspace data."));
      transaction.onabort = () => reject(transaction.error ?? new Error("The local workspace reset was cancelled."));
    });
  } finally {
    db.close();
  }

  // Deletion is a tidy-up step. All stores have already been cleared, so a
  // second open tab blocking database removal cannot preserve saved jobs.
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Local data was cleared, but the empty database could not be removed."));
    request.onblocked = () => resolve();
  });
}

export async function saveSupplierEvidence(evidence: StoredSupplierEvidence): Promise<void> {
  if (!evidence.id.trim() || !evidence.jobId.trim() || !evidence.result.sku.trim()) throw new Error("Supplier evidence requires an id, job and product SKU.");
  await runTransaction(EVIDENCE_STORE, "readwrite", store => store.put(evidence), "Could not save supplier evidence.");
}
export async function listSupplierEvidence(jobId: string): Promise<StoredSupplierEvidence[]> {
  return runTransaction<StoredSupplierEvidence[]>(EVIDENCE_STORE, "readonly", store => store.index("jobId").getAll(IDBKeyRange.only(jobId)), "Could not load supplier evidence.");
}
export async function deleteSupplierEvidence(id: string): Promise<void> {
  await runTransaction(EVIDENCE_STORE, "readwrite", store => store.delete(id), "Could not delete supplier evidence.");
}

export async function saveBatchCheckpoint(checkpoint: BatchCheckpoint): Promise<void> {
  await runTransaction(BATCH_STORE, "readwrite", store => store.put(checkpoint), "Could not save the batch progress checkpoint.");
}
export async function loadBatchCheckpoint(jobId: string): Promise<BatchCheckpoint | null> {
  return (await runTransaction<BatchCheckpoint | undefined>(BATCH_STORE, "readonly", store => store.get(jobId), "Could not restore the batch progress checkpoint.")) ?? null;
}
