import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownToLine, FileSpreadsheet, Trash2, Upload, CheckCircle2 } from "lucide-react";
import type { ReviewJob } from "@sold-out-manager/shared";
import { getManufacturerRule, getSupplierProductCode } from "../lib/manufacturers";
import { parseCsv } from "../lib/productImport";
import { readXls } from "xls-reader";
import { deleteJobFile, listJobFiles, saveJobFile, saveSupplierEvidence, type StoredJobFile } from "../lib/jobStore";
import { matchProductRowsToStockList, type StockListMatch } from "../lib/stockListMatch";
import { createStockListEvidence } from "../lib/stockListEvidence";

type SheetPreview = { sheetName: string; headers: string[]; sample: string[][]; rows: number };

async function readStockListRows(blob: Blob, format: "CSV" | "XLS", requirementId?: string): Promise<{ sheetName: string; rows: string[][] }> {
  if (format === "CSV") return { sheetName: "CSV", rows: parseCsv(await blob.text()) };
  const workbook = readXls(new Uint8Array(await blob.arrayBuffer()));
  const sheet = workbook.sheets[0];
  if (!sheet) throw new Error("The XLS workbook does not contain a readable worksheet.");
  let rows = sheet.rows.map(row => Array.from(row, value => value == null ? "" : String(value)));
  if (requirementId === "oxford-diecast-list") {
    const headerIndex = rows.findIndex(row => {
      const headers = row.map(value => value.trim().toLowerCase());
      return headers.includes("product") && headers.includes("description") && headers.includes("quantity");
    });
    if (headerIndex < 0) throw new Error("Oxford Diecast workbook header not found. Expected a table header containing Product, Description and Quantity.");
    rows = rows.slice(headerIndex);
  }
  return { sheetName: sheet.name, rows };
}

function createPreview(sheetName: string, rows: string[][]): SheetPreview {
  if (rows.length < 2) throw new Error("The stock list must contain a header row and at least one data row.");
  const headers = rows[0].map((value, i) => (i === 0 ? value.replace(/^\uFEFF/, "") : value).trim());
  if (headers.some(value => !value) || new Set(headers).size !== headers.length) throw new Error("The stock list contains blank or duplicate column headings.");
  return { sheetName, headers, sample: rows.slice(1, 4), rows: rows.length - 1 };
}
function exportMatchEvidence(file: StoredJobFile, matches: StockListMatch[], manufacturer: string) {
  const headers = ["Manufacturer", "Supplier stock list", "Source file", "Uploaded at", "SKU", "Result", "Quantity", "Explanation"];
  const quote = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const rows = matches.map(match => [
    manufacturer, file.requirementId, file.fileName, file.uploadedAt,
    match.sku, match.status, match.quantity ?? "", match.explanation
  ]);
  const csv = [headers, ...rows].map(row => row.map(quote).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${manufacturer.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-stock-list-match-evidence.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
export function StockListUploads({ jobs }: { jobs: ReviewJob[] }) {
  const [jobId, setJobId] = useState("");
  const [files, setFiles] = useState<StoredJobFile[]>([]);
  const [previews, setPreviews] = useState<Record<string, SheetPreview>>({});
  const [matchResults, setMatchResults] = useState<Record<string, StockListMatch[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savingEvidenceId, setSavingEvidenceId] = useState<string | null>(null);
  const [evidenceMessages, setEvidenceMessages] = useState<Record<string, string>>({});
  const [jobFileSummaries, setJobFileSummaries] = useState<Record<string, StoredJobFile[]>>({});
  const job = jobs.find(item => item.id === jobId) ?? jobs[0];
  const rule = job?.manufacturerId ? getManufacturerRule(job.manufacturerId) : undefined;
  const requirements = rule?.stockLists ?? [];
  const currentFiles = files.filter(file => file.jobId === job?.id);

  useEffect(() => { if (job && !jobId) setJobId(job.id); }, [job, jobId]);

  useEffect(() => {
    let active = true;
    Promise.all(jobs.map(async item => [item.id, await listJobFiles(item.id)] as const))
      .then(entries => { if (active) setJobFileSummaries(Object.fromEntries(entries)); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not load job intake summaries."); });
    return () => { active = false; };
  }, [jobs]);

  useEffect(() => {
    if (!job) { setFiles([]); setMatchResults({}); return; }
    let active = true;
    listJobFiles(job.id).then(async loaded => {
      if (!active) return;
      setFiles(loaded);
      setJobFileSummaries(current => ({ ...current, [job.id]: loaded }));
      const entries = await Promise.all(loaded.map(async file => {
        try {
          const parsed = await readStockListRows(file.blob, file.format, file.requirementId);
          return [file.id, createPreview(parsed.sheetName, parsed.rows)] as const;
        } catch { return [file.id, { sheetName: file.format, headers: [], sample: [], rows: 0 }] as const; }
      }));
      if (active) setPreviews(Object.fromEntries(entries));
    }).catch(reason => setError(reason instanceof Error ? reason.message : "Could not load uploaded files."));
    return () => { active = false; };
  }, [job?.id]);

  useEffect(() => {
    let active = true;
    async function calculateMatches() {
      if (!job?.productRows?.length) { setMatchResults({}); return; }
      const mapped = currentFiles.filter(file => file.validationStatus === "MAPPED" && !!file.codeColumn);
      const results = await Promise.all(mapped.map(async file => {
        try {
          const parsed = await readStockListRows(file.blob, file.format, file.requirementId);
          const matches = matchProductRowsToStockList(parsed.rows, job.productRows ?? [], {
            codeColumn: file.codeColumn!,
            quantityColumn: file.quantityColumn,
            positiveQuantityUsesFallback: job.manufacturerId === "scalextric" && file.requirementId === "hornby-stock-list",
            presenceMeansAvailable: rule?.supplierSteps.find(step => step.id === file.requirementId)?.presenceMeansAvailable === true,
            getProductCode: sku => getSupplierProductCode(sku, rule, file.requirementId)
          });
          return [file.id, matches] as const;
        } catch (reason) {
          return [file.id, [{ sku: "—", status: "MANUAL_REVIEW" as const, explanation: reason instanceof Error ? reason.message : "Could not match this stock list." }]] as const;
        }
      }));
      if (active) setMatchResults(Object.fromEntries(results));
    }
    void calculateMatches();
    return () => { active = false; };
  }, [job?.id, job?.manufacturerId, job?.productRows, files]);

  async function handleUpload(requirementId: string, format: "CSV" | "XLS", file?: File) {
    if (!file || !job) return;
    setError("");
    if (file.name.split(".").pop()?.toLowerCase() !== format.toLowerCase()) { setError(`This upload requires a ${format} file.`); return; }
    if (!file.size) { setError("The selected file is empty."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("Stock-list files must be 25 MB or smaller."); return; }
    let preview: SheetPreview;
    try {
      const parsed = await readStockListRows(file, format, requirementId);
      preview = createPreview(parsed.sheetName, parsed.rows);
    } catch (reason) { setError(reason instanceof Error ? reason.message : `Could not read this ${format} workbook.`); return; }
    setBusy(true);
    try {
      const stored: StoredJobFile = {
        id: `${job.id}:${requirementId}`, jobId: job.id, requirementId, fileName: file.name,
        format, size: file.size, uploadedAt: new Date().toISOString(), blob: file,
        validationStatus: requirementId === "oxford-diecast-list" && preview.headers.includes("Product") ? "MAPPED" : "AWAITING_VALIDATION",
        headers: preview.headers,
        codeColumn: requirementId === "oxford-diecast-list" && preview.headers.includes("Product") ? "Product" : undefined
      };
      await saveJobFile(stored);
      setFiles(current => [...current.filter(item => item.id !== stored.id), stored]);
      setJobFileSummaries(current => ({ ...current, [job.id]: [...(current[job.id] ?? []).filter(item => item.id !== stored.id), stored] }));
      setPreviews(current => ({ ...current, [stored.id]: preview }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the file."); }
    finally { setBusy(false); }
  }

  async function updateMapping(file: StoredJobFile, field: "codeColumn" | "quantityColumn", value: string) {
    const updated = { ...file, [field]: value || undefined };
    const requirement = requirements.find(item => item.id === file.requirementId);
    updated.validationStatus = updated.codeColumn && (!requirement?.requiresQuantityColumn || updated.quantityColumn) ? "MAPPED" : "AWAITING_VALIDATION";
    try { await saveJobFile(updated); setFiles(current => current.map(item => item.id === file.id ? updated : item)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the column mapping."); }
  }

  async function saveMatchEvidence(file: StoredJobFile, matches: StockListMatch[]) {
    if (!job || !rule) return;
    setSavingEvidenceId(file.id); setError("");
    try {
      const items = createStockListEvidence({
        jobId: job.id, requirementId: file.requirementId, fileName: file.fileName,
        uploadedAt: file.uploadedAt, rule, matches
      });
      if (!items.length) {
        setEvidenceMessages(current => ({ ...current, [file.id]: "No outcomes have configured stock meaning to save. Review the comparison; no evidence was created." }));
        return;
      }
      for (const item of items) await saveSupplierEvidence(item);
      setEvidenceMessages(current => ({ ...current, [file.id]: `Saved or refreshed ${items.length.toLocaleString()} stock-list evidence records.` }));
      window.dispatchEvent(new Event("som-supplier-evidence-updated"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save stock-list evidence.");
    } finally { setSavingEvidenceId(null); }
  }

  async function removeFile(file: StoredJobFile) {
    try { await deleteJobFile(file.id); setFiles(current => current.filter(item => item.id !== file.id)); setJobFileSummaries(current => ({ ...current, [file.jobId]: (current[file.jobId] ?? []).filter(item => item.id !== file.id) })); setPreviews(current => { const next = { ...current }; delete next[file.id]; return next; }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not remove the file."); }
  }

  if (!jobs.length) return null;
  return <section className="panel stock-upload-panel">
    <div className="panel-title-row"><div><div className="eyebrow">MILESTONE 3 · STOCK-LIST INTAKE</div><h2>Supplier stock-list uploads</h2></div><span className="step-label">LOCAL FILES</span></div>
    <p className="panel-copy">Attach the stock lists needed for a saved manufacturer job. Originals are kept in this browser profile. Uploading does not start supplier checks or change Shopify.</p>
    <div className="job-intake-overview" aria-label="Stock-list intake progress by job">
      {jobs.map(item => {
        const itemRule = item.manufacturerId ? getManufacturerRule(item.manufacturerId) : undefined;
        const required = itemRule?.stockLists.filter(entry => entry.required) ?? [];
        const itemFiles = jobFileSummaries[item.id] ?? [];
        const complete = required.filter(entry => {
          const uploadedFile = itemFiles.find(file => file.requirementId === entry.id);
          return uploadedFile?.validationStatus === "MAPPED";
        }).length;
        const outstanding = required.length - complete;
        const noPrerequisite = required.length === 0;
        return <button type="button" className={"job-intake-card" + (job?.id === item.id ? " selected" : "")} key={item.id} onClick={() => setJobId(item.id)} aria-pressed={job?.id === item.id}>
          <span className="job-intake-card-heading"><strong>{item.manufacturer}</strong><span>{noPrerequisite ? "No required list" : outstanding === 0 ? "Intake complete" : "Action needed"}</span></span>
          <span className="job-intake-progress"><span style={{ width: `${noPrerequisite ? 100 : (complete / required.length) * 100}%` }} /></span>
          <small>{noPrerequisite ? "No required stock-list upload" : `${complete} of ${required.length} required stock lists mapped`}</small>
        </button>;
      })}
    </div>
    <label className="stock-job-select">Review job<select value={job?.id ?? ""} onChange={event => setJobId(event.target.value)}>{jobs.map(item => <option key={item.id} value={item.id}>{item.manufacturer} · {item.totalProducts} products · {item.status}</option>)}</select></label>
    {!requirements.length ? <p className="empty-state">This manufacturer has no stock-list upload requirement in the current pilot rules.</p> : <div className="stock-requirements">
      {requirements.map(requirement => {
        const uploaded = currentFiles.find(file => file.requirementId === requirement.id);
        const preview = uploaded ? previews[uploaded.id] : undefined;
        return <div className="stock-requirement" key={requirement.id}>
          <div className="stock-requirement-info"><strong>{requirement.label}</strong><span>{requirement.format} · {requirement.required ? "Required" : "Optional"}</span><small>{requirement.validationNote}</small></div>
          {uploaded ? <div className="stock-upload-detail">
            <div className="stock-file"><FileSpreadsheet size={17}/><div><strong>{uploaded.fileName}</strong><small>{(uploaded.size / 1024).toFixed(1)} KB · {uploaded.validationStatus === "MAPPED" ? "Columns mapped" : "Mapping required"}</small></div><button className="quiet-button" onClick={() => removeFile(uploaded)} aria-label={`Remove ${uploaded.fileName}`}><Trash2 size={14}/></button></div>
            {preview && <div className="stock-mapping">
              <div className="stock-preview-summary">{preview.sheetName} · {preview.rows.toLocaleString()} data rows · {preview.headers.length} columns detected</div>
              <label>Product code / SKU column<select value={uploaded.codeColumn ?? ""} onChange={event => void updateMapping(uploaded, "codeColumn", event.target.value)}><option value="">Select column…</option>{preview.headers.map(header => <option key={header} value={header}>{header}</option>)}</select></label>
              {requirement.requiresQuantityColumn && <label>Quantity column<select value={uploaded.quantityColumn ?? ""} onChange={event => void updateMapping(uploaded, "quantityColumn", event.target.value)}><option value="">Select column…</option>{preview.headers.map(header => <option key={header} value={header}>{header}</option>)}</select></label>}
              {preview.sample.length > 0 && <div className="stock-sample"><strong>Sample rows</strong>{preview.sample.map((row, index) => <div key={index}>{row.map((value, i) => <span key={i}><b>{preview.headers[i] || `Column ${i+1}`}:</b> {value || "—"}</span>)}</div>)}</div>}
              {uploaded.validationStatus === "MAPPED" && <div className="stock-mapped"><CheckCircle2 size={14}/> Required columns mapped. Exact matching runs against this job's saved product snapshot.</div>}
              {job.manufacturerId === "oxford-diecast" && uploaded.requirementId === "oxford-diecast-list" && <div className="status-note">Oxford rule: an exact Product code match anywhere in this list is AVAILABLE. The Quantity column is ignored. Codes not found proceed to the configured live supplier checks.</div>}
              {matchResults[uploaded.id] && <div className="stock-match-results">
                <div className="stock-match-summary">{(["AVAILABLE", "PRESENT", "CHECK_FALLBACK", "NOT_FOUND", "MANUAL_REVIEW"] as const).map(status => {
                  const count = matchResults[uploaded.id].filter(item => item.status === status).length;
                  return count ? <span key={status}><strong>{count}</strong> {status.replaceAll("_", " ").toLowerCase()}</span> : null;
                })}</div>
                <div className="stock-match-actions"><span>{matchResults[uploaded.id].length.toLocaleString()} product results</span><div><button className="quiet-button" onClick={() => exportMatchEvidence(uploaded, matchResults[uploaded.id], job.manufacturer)}><ArrowDownToLine size={14}/>Export match evidence</button><button className="primary-button" disabled={savingEvidenceId === uploaded.id} onClick={() => void saveMatchEvidence(uploaded, matchResults[uploaded.id])}>{savingEvidenceId === uploaded.id ? "Saving…" : "Save configured evidence"}</button></div></div>{evidenceMessages[uploaded.id] && <p className="import-hint" role="status">{evidenceMessages[uploaded.id]}</p>}
                <div className="stock-match-table-wrap"><table className="stock-match-table"><thead><tr><th>SKU</th><th>Result</th><th>Quantity</th><th>Explanation</th></tr></thead><tbody>
                  {matchResults[uploaded.id].map((item, index) => <tr key={item.sku + ":" + index}><td>{item.sku}</td><td><span className={"match-status match-" + item.status.toLowerCase()}>{item.status.replaceAll("_", " ")}</span></td><td>{item.quantity ?? "—"}</td><td>{item.explanation}</td></tr>)}
                </tbody></table></div>
                <p className="stock-match-note">NOT FOUND is only treated as a fallback when the manufacturer has explicitly configured that rule. CHECK FALLBACK means continue to the configured supplier website. No supplier checks or Shopify changes are triggered.</p>
              </div>}
            </div>}
          </div> : <label className="upload-button stock-file-picker"><Upload size={15}/>{busy ? "Saving…" : `Choose ${requirement.format} file`}<input type="file" accept={requirement.format === "CSV" ? ".csv,text/csv" : ".xls,application/vnd.ms-excel"} disabled={busy} onChange={event => { void handleUpload(requirement.id, requirement.format, event.target.files?.[0]); event.target.value = ""; }}/></label>}
        </div>;
      })}
    </div>}
    {error && <div className="import-error"><AlertTriangle size={15}/>{error}</div>}
    <div className="import-hint">Column mapping is saved with the job. Mapping alone does not confirm product matches or supplier availability.</div>
  </section>;
}
