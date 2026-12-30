import { useEffect, useMemo, useState } from "react";
import type { SupplierAvailability } from "@sold-out-manager/shared";
import type { ReviewJob } from "@sold-out-manager/shared";
import { getManufacturerRule, getSupplierProductCode, isSupplierProductCodeMatch } from "../lib/manufacturers";
import { resolveSupplierSequence } from "../lib/supplierSequence";
import { buildSupplierRunPlan } from "../lib/supplierRunPlan";
import { deleteSupplierEvidence, listSupplierEvidence, saveSupplierEvidence, type StoredSupplierEvidence } from "../lib/jobStore";
import { activateSupplierTab, closeSupplierTab, inspectGaugemasterTab, listSupplierTabs, runGaugemasterLookup, searchGaugemasterBySku } from "../lib/connectorClient";
import { GaugemasterBulkChecker } from "./GaugemasterBulkChecker";
import { BachmannBulkChecker } from "./BachmannBulkChecker";

const AVAILABILITY: SupplierAvailability[] = ["AVAILABLE", "UNAVAILABLE", "AVAILABLE_TO_ORDER", "NOT_FOUND", "AMBIGUOUS", "CHECK_FAILED"];

export function SupplierEvidencePanel({ job }: { job: ReviewJob }) {
  const rule = job.manufacturerId ? getManufacturerRule(job.manufacturerId) : undefined;
  const products = job.productRows ?? [];
  const [evidence, setEvidence] = useState<StoredSupplierEvidence[]>([]);
  const [sku, setSku] = useState(products[0]?.sku ?? "");
  const [supplierId, setSupplierId] = useState(rule?.supplierSteps[0]?.id ?? "");
  const [matchedCode, setMatchedCode] = useState(getSupplierProductCode(products[0]?.sku ?? "", rule, rule?.supplierSteps[0]?.id ?? ""));
  const [codeVerified, setCodeVerified] = useState(false);
  const [availability, setAvailability] = useState<SupplierAvailability>("AMBIGUOUS");
  const [rawAvailability, setRawAvailability] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [managedTabId, setManagedTabId] = useState<number | null>(null);
  const [tabBusy, setTabBusy] = useState(false);
  const [tabMessage, setTabMessage] = useState("");
  const [pageInspection, setPageInspection] = useState<Awaited<ReturnType<typeof inspectGaugemasterTab>>["inspection"]>(undefined);
  const [lookupResult, setLookupResult] = useState<Awaited<ReturnType<typeof runGaugemasterLookup>>["lookup"]>(undefined);

  useEffect(() => {
    let active = true;
    listSupplierTabs().then(response => {
      if (active && response.ok && response.tabs?.length) setManagedTabId(response.tabs[response.tabs.length - 1].tabId);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = () => listSupplierEvidence(job.id).then(items => { if (active) setEvidence(items.sort((a,b) => b.recordedAt.localeCompare(a.recordedAt))); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not refresh supplier evidence."); });
    refresh();
    const handleEvidenceUpdated = () => { void refresh(); };
    window.addEventListener("som-supplier-evidence-updated", handleEvidenceUpdated);
    return () => { active = false; window.removeEventListener("som-supplier-evidence-updated", handleEvidenceUpdated); };
  }, [job.id]);



  useEffect(() => { setMatchedCode(getSupplierProductCode(sku, rule, supplierId)); setCodeVerified(false); }, [sku, supplierId, rule]);
  useEffect(() => {
    setSku(products[0]?.sku ?? "");
    setSupplierId(rule?.supplierSteps[0]?.id ?? "");
  }, [job.id]);

  const productEvidence = useMemo(() => evidence.filter(item => item.result.sku === sku), [evidence, sku]);
  const sequenceDecision = useMemo(() => resolveSupplierSequence(sku, rule?.supplierSteps ?? [], productEvidence.map(item => item.result), id => getSupplierProductCode(sku, rule, id), (displayed, expected, id) => isSupplierProductCodeMatch(displayed, expected, rule, id)), [sku, rule, productEvidence]);
  const selectedSupplier = rule?.supplierSteps.find(step => step.id === supplierId);
  const runPlan = useMemo(() => rule ? buildSupplierRunPlan(products, rule, evidence.map(item => item.result)) : { items: [], counts: { LIVE_SITE: 0, STOCK_LIST: 0, WHEN_ITS_GONE: 0, AVAILABLE: 0, UNAVAILABLE: 0, MANUAL_REVIEW: 0 }, total: 0, actionable: 0 }, [products, rule, evidence]);

  async function handleActivateSupplierTab() {
    if (managedTabId === null) return;
    setTabBusy(true); setTabMessage("");
    const response = await activateSupplierTab(managedTabId);
    setTabMessage(response.ok ? "Supplier tab brought to the front." : response.error || "Could not activate supplier tab.");
    setTabBusy(false);
  }

  async function handleSearchGaugemaster() {
    if (!sku.trim()) return;
    setTabBusy(true); setTabMessage(""); setPageInspection(undefined);
    const supplierCode = getSupplierProductCode(sku, rule, "gaugemaster");
    const response = await searchGaugemasterBySku(supplierCode);
    if (response.ok && typeof response.tabId === "number") {
      setManagedTabId(response.tabId);
      if (response.lookup) {
        setLookupResult(response.lookup);
        if (response.lookup.inspection) setPageInspection(response.lookup.inspection);
        setTabMessage(response.lookup.note);
      } else {
        setTabMessage(`Gaugemaster search opened for supplier code ${supplierCode}, but the automatic exact-match check did not return a result. Use “Run exact-match lookup” or inspect the page manually.`);
      }
    } else setTabMessage(response.error || "Could not start Gaugemaster search.");
    setTabBusy(false);
  }

  async function handleRunGaugemasterLookup() {
    if (managedTabId === null || supplierId !== "gaugemaster") return;
    setTabBusy(true); setTabMessage(""); setPageInspection(undefined); setLookupResult(undefined);
    const expectedCode = getSupplierProductCode(sku, rule, "gaugemaster");
    const response = await runGaugemasterLookup(managedTabId, expectedCode);
    if (response.ok && response.lookup) {
      setLookupResult(response.lookup);
      if (response.lookup.inspection) setPageInspection(response.lookup.inspection);
      setTabMessage(response.lookup.note);
    } else setTabMessage(response.error || "Gaugemaster lookup could not be completed.");
    setTabBusy(false);
  }

  async function handleInspectGaugemaster() {
    setTabBusy(true); setTabMessage(""); setPageInspection(undefined);
    const response = await inspectGaugemasterTab(managedTabId ?? undefined);
    if (response.ok && response.inspection) { setPageInspection(response.inspection); setTabMessage("Page inspected. Check the detected details before recording any evidence."); }
    else setTabMessage(response.error || "Could not inspect the Gaugemaster page.");
    setTabBusy(false);
  }

  async function handleCloseSupplierTab() {
    if (managedTabId === null) return;
    setTabBusy(true); setTabMessage("");
    const response = await closeSupplierTab(managedTabId);
    if (response.ok) setManagedTabId(null);
    setTabMessage(response.ok ? "Supplier tab closed." : response.error || "Could not close supplier tab.");
    setTabBusy(false);
  }

  async function recordEvidence(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSupplier || !sku.trim() || !rawAvailability.trim()) return;
    const expectedSupplierCode = getSupplierProductCode(sku, rule, supplierId);
    if (!isSupplierProductCodeMatch(matchedCode, expectedSupplierCode, rule, supplierId)) { setError(`The supplier product code must match ${expectedSupplierCode} (or a configured supplier-specific equivalent) for Shopify SKU ${sku}.`); return; }
    if (!codeVerified) { setError("Confirm that you have visually checked the exact product code on the supplier page."); return; }
    setSaving(true); setError("");
    const item: StoredSupplierEvidence = {
      id: crypto.randomUUID(), jobId: job.id, recordedAt: new Date().toISOString(), recordedBy: "MANUAL",
      result: {
        sku: sku.trim(), supplierId: selectedSupplier.id, supplierName: selectedSupplier.name,
        matchedCode: matchedCode.trim() || null, availability, rawAvailability: rawAvailability.trim(),
        productUrl: productUrl.trim() || null, checkedAt: new Date().toISOString(),
        detail: "Manually recorded by the operator. This is not an automated browser-extension result."
      }
    };
    try {
      await saveSupplierEvidence(item);
      setEvidence(current => [item, ...current]);
      setRawAvailability(""); setProductUrl("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save supplier evidence.");
    } finally { setSaving(false); }
  }

  async function removeEvidence(item: StoredSupplierEvidence) {
    if (!window.confirm("Delete this supplier evidence record?")) return;
    try {
      await deleteSupplierEvidence(item.id);
      setEvidence(current => current.filter(entry => entry.id !== item.id));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete supplier evidence."); }
  }

  if (!rule || !products.length) return <section className="supplier-evidence-panel">
    <div className="eyebrow">SUPPLIER EVIDENCE</div><h4>Evidence ledger unavailable</h4>
    <p className="import-hint">This job has no manufacturer rule or product snapshot to attach supplier evidence to.</p>
  </section>;

  return <section className="supplier-evidence-panel">
    <div className="supplier-evidence-heading"><div><div className="eyebrow">SUPPLIER EVIDENCE</div><h4>Evidence ledger</h4></div><span className="step-label">{evidence.length} RECORDS</span></div>
    <p className="import-hint">Record a result observed during a supplier check. Manual records are clearly labelled and are not represented as automated checks. Evidence is stored locally with this job.</p>
    <GaugemasterBulkChecker job={job} onEvidenceSaved={items => setEvidence([...items].sort((a,b) => b.recordedAt.localeCompare(a.recordedAt)))}/>
    <BachmannBulkChecker job={job} onEvidenceSaved={items => setEvidence([...items].sort((a,b) => b.recordedAt.localeCompare(a.recordedAt)))}/>
    <div className="supplier-run-plan">
      <div className="eyebrow">MANUFACTURER RUN PLAN</div>
      <strong>{runPlan.actionable.toLocaleString()} products have a next supplier task</strong>
      <p className="import-hint">The next step is calculated independently for each SKU using this manufacturer's configured supplier order and verified evidence. This planner does not contact suppliers or infer stock-list meaning.</p>
      <div className="supplier-batch-progress">
        <div className="supplier-batch-progress-track"><span style={{ width: `${runPlan.total ? Math.round(((runPlan.total - runPlan.counts.MANUAL_REVIEW) / runPlan.total) * 100) : 0}%` }} /></div>
        <small>{runPlan.counts.LIVE_SITE.toLocaleString()} live-site · {runPlan.counts.STOCK_LIST.toLocaleString()} stock-list · {runPlan.counts.WHEN_ITS_GONE.toLocaleString()} no-restock confirmation · {runPlan.counts.AVAILABLE.toLocaleString()} available · {runPlan.counts.UNAVAILABLE.toLocaleString()} unavailable · {runPlan.counts.MANUAL_REVIEW.toLocaleString()} review</small>
      </div>
      {runPlan.actionable > 0 && <div className="supplier-run-plan-preview">
        {runPlan.items.filter(item => ["LIVE_SITE", "STOCK_LIST", "WHEN_ITS_GONE"].includes(item.action)).slice(0, 12).map(item => <div key={item.rowNumber + ":" + item.sku}>
          <span><strong>{item.sku}</strong><small>{item.step?.name ?? "Supplier step"} · {item.action.replaceAll("_", " ")}</small></span>
          <small>{item.explanation}</small>
        </div>)}
        {runPlan.actionable > 12 && <small>Showing 12 of {runPlan.actionable.toLocaleString()} queued tasks.</small>}
      </div>}
    </div>
    {rule.supplierSteps.some(step => step.id === "gaugemaster") && <>
    <div className="supplier-tab-controls">
      <div className="eyebrow">BROWSER TAB CONTROL</div>
      <div className="supplier-search-row">
        <div><strong>Search Gaugemaster Trade</strong><p className="import-hint">Searches using Gaugemaster’s product code, with our internal manufacturer prefix removed where configured. The Shopify SKU remains unchanged.</p></div>
        <button className="primary-button" type="button" disabled={tabBusy || !sku.trim() || supplierId !== "gaugemaster"} onClick={handleSearchGaugemaster}>{tabBusy ? "Opening…" : `Search & open ${getSupplierProductCode(sku, rule, "gaugemaster") || "product code"}`}</button>
      </div>
      <p className="import-hint">Supplier search and product-page checks are launched from the selected manufacturer workflow. Generic URL entry has been removed so the workflow can direct each product to the correct supplier.</p>
      {managedTabId !== null && <div className="supplier-tab-actions"><span>Managed supplier tab · #{managedTabId}</span><button className="quiet-button" type="button" disabled={tabBusy} onClick={handleActivateSupplierTab}>Switch to tab</button><button className="quiet-button" type="button" disabled={tabBusy} onClick={handleCloseSupplierTab}>Close tab</button><button className="quiet-button" type="button" disabled={tabBusy} onClick={handleInspectGaugemaster}>Inspect Gaugemaster page</button><button className="primary-button" type="button" disabled={tabBusy || supplierId !== "gaugemaster"} onClick={handleRunGaugemasterLookup}>Run exact-match lookup</button></div>}
      {lookupResult && <div className="supplier-page-inspection" aria-live="polite">
        <strong>Lookup result: {lookupResult.status.replaceAll("_", " ")}</strong>
        <small>Expected supplier code: {lookupResult.expectedCode}</small>
        {lookupResult.productUrl && <a href={lookupResult.productUrl} target="_blank" rel="noreferrer">Open verified product page</a>}
        {lookupResult.searchResult?.matches?.map(match => <small key={match.url}>Exact search result: {match.label || match.url}</small>)}
        <small>{lookupResult.note}</small>
      </div>}
      {pageInspection && <div className="supplier-page-inspection" aria-live="polite"><strong>{pageInspection.productName || pageInspection.pageTitle || "Gaugemaster page"}</strong><small>Detected codes: {pageInspection.codeCandidates.length ? pageInspection.codeCandidates.join(", ") : "None detected"}</small><small>Availability wording: {pageInspection.availabilityText || "No stock wording detected"}</small><small>{pageInspection.structuredProductFound ? "Structured product data found" : "No structured product data found"}</small><small>{pageInspection.note}</small><div className="supplier-inspection-actions"><button className="quiet-button" type="button" onClick={() => { if (pageInspection.codeCandidates[0]) { setMatchedCode(pageInspection.codeCandidates[0]); setCodeVerified(false); } if (pageInspection.availabilityText) setRawAvailability(pageInspection.availabilityText); setProductUrl(pageInspection.url); }}>Copy findings into evidence form</button><a href={pageInspection.url} target="_blank" rel="noreferrer">Open inspected page</a></div></div>}
      {tabMessage && <p className="import-hint" role="status">{tabMessage}</p>}
    </div>
    </>}
    <form className="evidence-entry-form" onSubmit={recordEvidence}>
      <label>Product SKU<select value={sku} onChange={event => setSku(event.target.value)} required>{products.map((product,index) => <option key={product.rowNumber + ":" + index} value={product.sku}>{product.sku || "(blank SKU)"}</option>)}</select></label>
      <label>Supplier step<select value={supplierId} onChange={event => setSupplierId(event.target.value)} required>{rule.supplierSteps.map(step => <option key={step.id} value={step.id}>{step.name}</option>)}</select></label>
      <label>Code shown by supplier<input value={matchedCode} onChange={event => { setMatchedCode(event.target.value); setCodeVerified(false); }} placeholder={`Expected supplier code: ${getSupplierProductCode(sku, rule, supplierId)}`}/></label>
      <label className="evidence-code-confirmation"><input type="checkbox" checked={codeVerified} onChange={event => setCodeVerified(event.target.checked)} /> I have visually verified that the supplier code matches the expected supplier code for this Shopify SKU.</label>
      <label>Observed availability<select value={availability} onChange={event => setAvailability(event.target.value as SupplierAvailability)}>{AVAILABILITY.map(value => <option key={value} value={value}>{value.replaceAll("_"," ")}</option>)}</select></label>
      <label className="evidence-wide">Raw supplier wording<input value={rawAvailability} onChange={event => setRawAvailability(event.target.value)} placeholder="e.g. In stock, Out of stock, Available to order" required/></label>
      <label className="evidence-wide">Product URL (optional)<input type="url" value={productUrl} onChange={event => setProductUrl(event.target.value)} placeholder="https://…"/></label>
      <div className="evidence-form-actions"><span>Recorded as manual evidence</span><button className="primary-button" type="submit" disabled={saving || !rawAvailability.trim() || !codeVerified || !isSupplierProductCodeMatch(matchedCode, getSupplierProductCode(sku, rule, supplierId), rule, supplierId)}>{saving ? "Saving…" : "Save evidence"}</button></div>
    </form>
    <div className={"supplier-sequence-status sequence-" + sequenceDecision.status.toLowerCase()}>
      <div className="eyebrow">ORDERED SUPPLIER WORKFLOW</div>
      <strong>{sequenceDecision.status === "CHECK_SUPPLIER" ? `Next supplier: ${sequenceDecision.nextStep.name}` : sequenceDecision.status === "AVAILABLE" ? `Available at ${sequenceDecision.winningResult.supplierName}` : sequenceDecision.status === "UNAVAILABLE" ? "Unavailable at all configured suppliers" : "Manual review required"}</strong>
      <p>{sequenceDecision.explanation}</p>
      <small>Decision based on the evidence recorded above. No supplier website is contacted automatically.</small>
    </div>
    <div className="evidence-ledger-list">
      <div className="evidence-ledger-subheading"><strong>Records for {sku}</strong><span>{productEvidence.length} found</span></div>
      {productEvidence.length ? productEvidence.map(item => <article className="evidence-ledger-row" key={item.id}>
        <div className="evidence-ledger-main"><strong>{item.result.supplierName}</strong><span className={"evidence-status evidence-" + item.result.availability.toLowerCase()}>{item.result.availability.replaceAll("_"," ")}</span><small>{item.result.rawAvailability} · Code: {item.result.matchedCode || "Not confirmed"}</small><small>{new Date(item.recordedAt).toLocaleString()} · {item.recordedBy === "BROWSER_EXTENSION" ? "Browser extension" : item.recordedBy === "STOCK_LIST" ? "Stock list" : "Manual record"}</small>
          {item.result.productUrl && <a href={item.result.productUrl} target="_blank" rel="noreferrer">Open supplier product</a>}
        </div>
        <button className="job-delete-button" type="button" onClick={() => removeEvidence(item)} aria-label="Delete evidence record" title="Delete evidence"><span aria-hidden="true">×</span></button>
      </article>) : <p className="empty-state">No supplier evidence has been recorded for this SKU yet.</p>}
    </div>
    {error && <div className="import-error" role="alert">{error}</div>}
  </section>;
}
