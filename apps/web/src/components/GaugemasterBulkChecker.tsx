import { useEffect, useMemo, useRef, useState } from "react";
import type { ReviewJob, SupplierAvailability } from "@sold-out-manager/shared";
import { getManufacturerRule, getSupplierProductCode, isSupplierProductCodeMatch } from "../lib/manufacturers";
import { buildSupplierRunPlan } from "../lib/supplierRunPlan";
import { listSupplierEvidence, saveSupplierEvidence, loadBatchCheckpoint, saveBatchCheckpoint, type BatchCheckpoint, type StoredSupplierEvidence } from "../lib/jobStore";
import { closeSupplierTab, searchGaugemasterBySku } from "../lib/connectorClient";

function classifyWording(value: string): SupplierAvailability {
  const text = value.toLowerCase();
  if (/out of stock|sold out|currently unavailable|not in stock|temporarily unavailable/.test(text)) return "UNAVAILABLE";
  if (/available to order|back.?order|pre.?order/.test(text)) return "AVAILABLE_TO_ORDER";
  if (/in stock|only\s+\d+\s+left|\d+\s+in stock|available now/.test(text)) return "AVAILABLE";
  return "AMBIGUOUS";
}

const pause = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

export function GaugemasterBulkChecker({ job, onEvidenceSaved }: { job: ReviewJob; onEvidenceSaved: (items: StoredSupplierEvidence[]) => void }) {
  const products = job.productRows ?? [];
  const rule = getManufacturerRule(job.manufacturerId ?? "");
  const [checkpoint, setCheckpoint] = useState<BatchCheckpoint | null>(null);
  const [evidence, setEvidence] = useState<StoredSupplierEvidence[]>([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pauseRequested = useRef(false);
  const queue = useMemo(() => rule
    ? buildSupplierRunPlan(products, rule, evidence.map(item => item.result)).items.filter(item => item.action === "LIVE_SITE" && item.step?.id === "gaugemaster")
    : [], [products, rule, evidence]);
  const queueSkus = useMemo(() => queue.map(item => item.sku), [queue]);

  useEffect(() => {
    let active = true;
    const refreshEvidence = () => listSupplierEvidence(job.id).then(items => { if (active) setEvidence(items); }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load supplier evidence.");
    });
    void refreshEvidence();
    const handleEvidenceUpdated = () => { void refreshEvidence(); };
    window.addEventListener("som-supplier-evidence-updated", handleEvidenceUpdated);
    return () => { active = false; window.removeEventListener("som-supplier-evidence-updated", handleEvidenceUpdated); };
  }, [job.id]);

  useEffect(() => {
    let active = true;
    loadBatchCheckpoint(job.id).then(async saved => {
      if (!active) return;
      if (saved?.status === "RUNNING") {
        const recovered = { ...saved, status: "PAUSED" as const, updatedAt: new Date().toISOString() };
        await saveBatchCheckpoint(recovered);
        if (active) { setCheckpoint(recovered); setMessage("Previous run recovered. Resume from the last saved product."); }
      } else if (saved) setCheckpoint(saved);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not restore batch progress."); });
    return () => { active = false; };
  }, [job.id]);

  async function runFrom(start: BatchCheckpoint) {
    if (!rule || !rule.supplierSteps.some(step => step.id === "gaugemaster")) return;
    pauseRequested.current = false;
    setRunning(true); setError(""); setMessage("Batch running. Keep this workspace open; progress is saved after every product.");
    let current = start;
    try {
      const existing = await listSupplierEvidence(job.id);
      const currentQueue = buildSupplierRunPlan(products, rule, existing.map(item => item.result)).items.filter(item => item.action === "LIVE_SITE" && item.step?.id === "gaugemaster");
      const currentQueueSkus = currentQueue.map(item => item.sku);
      if (current.queueSkus?.join("\\n") !== currentQueueSkus.join("\\n")) current = { ...current, nextIndex: 0, total: currentQueue.length, queueSkus: currentQueueSkus };
      let tabId = current.tabId ?? undefined;
      for (let index = current.nextIndex; index < currentQueue.length; index += 1) {
        if (pauseRequested.current) break;
        const queued = currentQueue[index];
        const product = products.find(row => row.rowNumber === queued.rowNumber && row.sku.trim() === queued.sku);
        if (!product) {
          current = { ...current, nextIndex: index + 1, lastSku: queued.sku, total: currentQueue.length, queueSkus: currentQueueSkus, updatedAt: new Date().toISOString() };
          await saveBatchCheckpoint(current); setCheckpoint(current);
          continue;
        }
        const expectedCode = getSupplierProductCode(product.sku, rule, "gaugemaster");
        const alreadyChecked = existing.some(item => item.result.sku === product.sku && item.result.supplierId === "gaugemaster");
        if (alreadyChecked) {
          current = { ...current, nextIndex: index + 1, total: currentQueue.length, queueSkus: currentQueueSkus, lastSku: product.sku, tabId: tabId ?? null, updatedAt: new Date().toISOString() };
          await saveBatchCheckpoint(current); setCheckpoint(current);
          continue;
        }

        let item: StoredSupplierEvidence;
        try {
          const response = await searchGaugemasterBySku(expectedCode, tabId);
          if (response.ok && Number.isInteger(response.tabId)) tabId = response.tabId;
          const lookup = response.lookup;
          const inspection = lookup?.inspection;
          const raw = inspection?.availabilityText?.trim() ?? "";
          const exact = inspection?.status === "EXACT_PRODUCT_INSPECTED" &&
            inspection.exactCodeVerified === true &&
            inspection.codeCandidates.some(candidate => isSupplierProductCodeMatch(candidate, expectedCode, rule, "gaugemaster"));
          const availability = exact && raw
            ? classifyWording(raw)
            : lookup?.status === "NO_EXACT_MATCH"
              ? "UNAVAILABLE"
              : lookup?.status === "PAGE_LOAD_FAILED" || lookup?.status === "PAGE_INSPECTION_FAILED" || lookup?.status === "PAGE_UNAVAILABLE"
                ? "CHECK_FAILED"
                : "AMBIGUOUS";
          item = {
            id: `batch:${job.id}:${product.sku}`, jobId: job.id, recordedAt: new Date().toISOString(), recordedBy: "BROWSER_EXTENSION",
            result: {
              sku: product.sku, supplierId: "gaugemaster", supplierName: "Gaugemaster",
              matchedCode: exact ? inspection?.codeCandidates.find(candidate => isSupplierProductCodeMatch(candidate, expectedCode, rule, "gaugemaster")) ?? null : null,
              availability, rawAvailability: raw || lookup?.note || response.error || "No verified stock wording was returned.",
              productUrl: inspection?.url ?? lookup?.productUrl ?? null, checkedAt: new Date().toISOString(),
              matchType: exact ? "EXACT_PRODUCT" : lookup?.status === "NO_EXACT_MATCH" ? "NO_EXACT_RESULT" : undefined,
              detail: exact
                ? "Captured by the browser extension after exact product-code verification. Availability was classified from visible supplier wording; review ambiguous wording before acting."
                : lookup?.status === "NO_EXACT_MATCH"
                  ? "The exact supplier code was not present in the first 10 Gaugemaster search results. Per the agreed cutoff, this product is recorded as unavailable."
                  : "Automated check could not verify an exact product and stock result. No stock conclusion has been made."
            }
          };
        } catch (reason) {
          item = {
            id: `batch:${job.id}:${product.sku}`, jobId: job.id, recordedAt: new Date().toISOString(), recordedBy: "BROWSER_EXTENSION",
            result: { sku: product.sku, supplierId: "gaugemaster", supplierName: "Gaugemaster", matchedCode: null, availability: "CHECK_FAILED", rawAvailability: reason instanceof Error ? reason.message : "Unexpected browser check failure.", productUrl: null, checkedAt: new Date().toISOString(), detail: "Technical failure. This is not an out-of-stock result." }
          };
        }
        await saveSupplierEvidence(item);
        existing.push(item);
        const nextIndex = index + 1;
        current = { ...current, status: "RUNNING", nextIndex, total: currentQueue.length, queueSkus: currentQueueSkus, tabId: tabId ?? null, lastSku: product.sku, updatedAt: new Date().toISOString() };
        await saveBatchCheckpoint(current); setCheckpoint(current);
        onEvidenceSaved(existing);
        if (nextIndex < currentQueue.length && !pauseRequested.current) await pause(1800);
      }
      const status = current.nextIndex >= currentQueue.length ? "COMPLETED" : "PAUSED";
      let closeWarning = "";
      if (status === "COMPLETED" && tabId !== undefined && Number.isInteger(tabId)) {
        const closed = await closeSupplierTab(tabId);
        if (closed.ok) tabId = undefined;
        else closeWarning = " The Gaugemaster tab could not be closed automatically; please close it manually.";
      }
      current = { ...current, status, total: currentQueue.length, queueSkus: currentQueueSkus, tabId: tabId ?? null, updatedAt: new Date().toISOString() };
      await saveBatchCheckpoint(current); setCheckpoint(current);
      window.dispatchEvent(new Event("som-supplier-evidence-updated"));
      setMessage(status === "COMPLETED"
        ? `Gaugemaster stage completed for ${currentQueue.length.toLocaleString()} products whose next configured step was Gaugemaster. Other products may be waiting for a stock list, another supplier, or manual review. The Gaugemaster tab has ${tabId === undefined ? "been closed" : "not been closed"}.${closeWarning}`
        : "Batch paused. Resume will continue from the next unchecked product.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The batch stopped unexpectedly. Saved progress is available to resume.");
      current = { ...current, status: "PAUSED", updatedAt: new Date().toISOString() };
      await saveBatchCheckpoint(current); setCheckpoint(current);
    } finally { setRunning(false); }
  }

  async function startOrResume() {
    const next = checkpoint ?? {
      jobId: job.id, status: "PAUSED" as const, nextIndex: 0, total: queue.length,
      tabId: null, lastSku: null, queueSkus, updatedAt: new Date().toISOString()
    };
    const sameQueue = next.queueSkus?.join("\\n") === queueSkus.join("\\n");
    const prepared = sameQueue && next.status !== "COMPLETED"
      ? { ...next, total: queue.length }
      : { ...next, status: "PAUSED" as const, nextIndex: 0, total: queue.length, queueSkus, tabId: null };
    await saveBatchCheckpoint(prepared); setCheckpoint(prepared);
    if (!queue.length) { setMessage("No products currently have Gaugemaster as their next configured supplier step."); return; }
    void runFrom(prepared);
  }

  async function pauseBatch() {
    pauseRequested.current = true;
    setMessage("Pausing after the current product finishes…");
  }

  const sameQueue = checkpoint?.queueSkus?.join("\\n") === queueSkus.join("\\n");
  // Keep the completed run's original queue snapshot for reporting. Its
  // products leave the live queue as soon as their evidence is saved.
  const hasCompletedBatch = checkpoint?.status === "COMPLETED" && (checkpoint.total ?? 0) > 0;
  const displayedTotal = hasCompletedBatch ? checkpoint.total : queue.length;
  const done = hasCompletedBatch
    ? Math.min(checkpoint.nextIndex, displayedTotal)
    : sameQueue ? checkpoint?.nextIndex ?? 0 : 0;
  const percent = displayedTotal ? Math.round((done / displayedTotal) * 100) : 0;
  if (!rule || !rule.supplierSteps.some(step => step.id === "gaugemaster") || !products.length) return null;

  return <section className="supplier-tab-controls gaugemaster-bulk-checker">
    <div className="eyebrow">GAUGEMASTER · BULK SUPPLIER CHECK</div>
    <div className="supplier-search-row">
      <div><strong>Check products whose next supplier is Gaugemaster</strong><p className="import-hint">Only products whose configured sequence has reached Gaugemaster are queued. Products waiting for a required stock list, another supplier or manual review are left untouched. Exact product codes are verified before stock wording is saved.</p></div>
      <div className="supplier-batch-actions">
        {running
          ? <button className="quiet-button" type="button" onClick={pauseBatch}>Pause batch</button>
          : <button className="primary-button" type="button" disabled={!queue.length || (!hasCompletedBatch && done >= queue.length)} onClick={startOrResume}>{!queue.length ? "No tasks to check" : done ? "Resume batch" : "Start bulk check"}</button>}
      </div>
    </div>
    <div className="supplier-batch-progress" role="progressbar" aria-valuemin={0} aria-valuemax={products.length} aria-valuenow={done}>
      <div className="supplier-batch-progress-track"><span style={{ width: `${percent}%` }} /></div>
      <small>{hasCompletedBatch
        ? `Last batch: ${done.toLocaleString()} of ${displayedTotal.toLocaleString()} tasks processed · ${percent}% · COMPLETED`
        : `${done.toLocaleString()} of ${queue.length.toLocaleString()} queued Gaugemaster tasks processed · ${percent}% · ${checkpoint?.status ?? "NOT STARTED"}`}</small>
      {!queue.length && <small>No products currently need a Gaugemaster check. Existing verified results are retained and won't be checked again.</small>}
    </div>
    {checkpoint?.lastSku && <small>Last processed SKU: {checkpoint.lastSku}</small>}
    {message && <p className="import-hint" role="status">{message}</p>}
    {error && <div className="import-error" role="alert">{error}</div>}
    <small>Progress is saved after each product. Keep the browser and workspace open while running. Closing or refreshing the page pauses the batch safely; resume continues from the saved checkpoint.</small>
  </section>;
}
