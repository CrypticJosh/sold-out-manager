import type { ImportResult } from "./productImport";

const DATABASE = "sold-out-manager";
const STORE = "imports";
const VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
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
