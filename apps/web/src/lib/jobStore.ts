import type { ImportResult } from "./productImport";
import type { ReviewJob } from "@sold-out-manager/shared";

const DATABASE = "sold-out-manager";
const STORE = "imports";
const JOB_STORE = "jobs";
const VERSION = 2;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(JOB_STORE)) db.createObjectStore(JOB_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local job storage."));
  });
}

export async function saveImport(result: ImportResult): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put({ id: "latest", result });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the import."));
    transaction.onabort = () => reject(transaction.error ?? new Error("The import save was cancelled."));
  });
  db.close();
}

export async function loadImport(): Promise<ImportResult | null> {
  const db = await openDatabase();
  const result = await new Promise<ImportResult | null>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get("latest");
    request.onsuccess = () => resolve((request.result?.result as ImportResult | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not restore the saved import."));
  });
  db.close();
  return result;
}

export async function clearImport(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).delete("latest");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear local job storage."));
  });
  db.close();
}

/** Persist a job checkpoint in this browser profile so refreshes do not lose progress. */
export async function saveReviewJob(job: ReviewJob): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(JOB_STORE, "readwrite");
    transaction.objectStore(JOB_STORE).put(job);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the job checkpoint."));
    transaction.onabort = () => reject(transaction.error ?? new Error("The job checkpoint save was cancelled."));
  });
  db.close();
}

export async function loadReviewJob(id: string): Promise<ReviewJob | null> {
  const db = await openDatabase();
  const job = await new Promise<ReviewJob | null>((resolve, reject) => {
    const request = db.transaction(JOB_STORE, "readonly").objectStore(JOB_STORE).get(id);
    request.onsuccess = () => resolve((request.result as ReviewJob | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not restore the job checkpoint."));
  });
  db.close();
  return job;
}

export async function listReviewJobs(): Promise<ReviewJob[]> {
  const db = await openDatabase();
  const jobs = await new Promise<ReviewJob[]>((resolve, reject) => {
    const request = db.transaction(JOB_STORE, "readonly").objectStore(JOB_STORE).getAll();
    request.onsuccess = () => resolve((request.result as ReviewJob[]).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    request.onerror = () => reject(request.error ?? new Error("Could not list saved jobs."));
  });
  db.close();
  return jobs;
}

export async function deleteReviewJob(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(JOB_STORE, "readwrite");
    transaction.objectStore(JOB_STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the saved job."));
  });
  db.close();
}
