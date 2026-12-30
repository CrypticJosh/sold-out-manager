import { useEffect, useState } from "react";
import { AlertTriangle, FileSpreadsheet, Trash2, Upload } from "lucide-react";
import type { ReviewJob } from "@sold-out-manager/shared";
import { getManufacturerRule } from "../lib/manufacturers";
import { deleteJobFile, listJobFiles, saveJobFile, type StoredJobFile } from "../lib/jobStore";

export function StockListUploads({ jobs }: { jobs: ReviewJob[] }) {
  const [jobId, setJobId] = useState("");
  const [files, setFiles] = useState<StoredJobFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const job = jobs.find(item => item.id === jobId) ?? jobs[0];
  const rule = job?.manufacturerId ? getManufacturerRule(job.manufacturerId) : undefined;
  const requirements = rule?.stockLists ?? [];
  const currentFiles = files.filter(file => file.jobId === job?.id);

  useEffect(() => { if (job && !jobId) setJobId(job.id); }, [job, jobId]);
  useEffect(() => {
    if (!job) { setFiles([]); return; }
    listJobFiles(job.id).then(setFiles).catch(reason => setError(reason instanceof Error ? reason.message : "Could not load uploaded files."));
  }, [job?.id]);

  async function handleUpload(requirementId: string, format: "CSV" | "XLSX", file?: File) {
    if (!file || !job) return;
    setError("");
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (extension !== format.toLowerCase()) { setError(`This upload requires a ${format} file.`); return; }
    if (file.size === 0) { setError("The selected file is empty."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("Stock-list files must be 25 MB or smaller."); return; }
    setBusy(true);
    try {
      const existing = currentFiles.find(item => item.requirementId === requirementId);
      if (existing) await deleteJobFile(existing.id);
      const stored: StoredJobFile = {
        id: crypto.randomUUID(), jobId: job.id, requirementId, fileName: file.name,
        format, size: file.size, uploadedAt: new Date().toISOString(), blob: file,
        validationStatus: "AWAITING_VALIDATION"
      };
      await saveJobFile(stored);
      setFiles(current => [...current.filter(item => !(item.jobId === job.id && item.requirementId === requirementId)), stored]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the file."); }
    finally { setBusy(false); }
  }

  async function removeFile(file: StoredJobFile) {
    try { await deleteJobFile(file.id); setFiles(current => current.filter(item => item.id !== file.id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not remove the file."); }
  }

  if (!jobs.length) return null;
  return <section className="panel stock-upload-panel">
    <div className="panel-title-row"><div><div className="eyebrow">MILESTONE 3 · STOCK-LIST INTAKE</div><h2>Supplier stock-list uploads</h2></div><span className="step-label">LOCAL FILES</span></div>
    <p className="panel-copy">Attach the stock lists needed for a saved manufacturer job. Originals are kept in this browser profile. Uploading does not start supplier checks or change Shopify.</p>
    <label className="stock-job-select">Review job
      <select value={job?.id ?? ""} onChange={event => setJobId(event.target.value)}>
        {jobs.map(item => <option key={item.id} value={item.id}>{item.manufacturer} · {item.totalProducts} products · {item.status}</option>)}
      </select>
    </label>
    {!requirements.length ? <p className="empty-state">This manufacturer has no stock-list upload requirement in the current pilot rules.</p> : <div className="stock-requirements">
      {requirements.map(requirement => {
        const uploaded = currentFiles.find(file => file.requirementId === requirement.id);
        return <div className="stock-requirement" key={requirement.id}>
          <div className="stock-requirement-info"><strong>{requirement.label}</strong><span>{requirement.format} · {requirement.required ? "Required" : "Optional"}</span><small>{requirement.validationNote}</small></div>
          {uploaded ? <div className="stock-file"><FileSpreadsheet size={17}/><div><strong>{uploaded.fileName}</strong><small>{(uploaded.size / 1024).toFixed(1)} KB · Saved locally · Validation pending</small></div><button className="quiet-button" onClick={() => removeFile(uploaded)} aria-label={`Remove ${uploaded.fileName}`}><Trash2 size={14}/></button></div> : <label className="upload-button stock-file-picker"><Upload size={15}/>{busy ? "Saving…" : `Choose ${requirement.format} file`}<input type="file" accept={requirement.format === "CSV" ? ".csv,text/csv" : ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"} disabled={busy} onChange={event => { void handleUpload(requirement.id, requirement.format, event.target.files?.[0]); event.target.value = ""; }}/></label>}
        </div>;
      })}
    </div>}
    {error && <div className="import-error"><AlertTriangle size={15}/>{error}</div>}
    <div className="import-hint">Files are stored locally with the job. Header/column validation and XLSX parsing are deliberately not marked complete until the supplier formats are confirmed.</div>
  </section>;
}
