import { useEffect, useRef, useState } from "react";
import {
  Activity, ArrowRight, Boxes, CheckCircle2, CircleHelp, Clock3,
  FileSpreadsheet, Moon, PackageSearch, Play, Sun, Workflow, Upload,
  AlertTriangle, XCircle
} from "lucide-react";

type Theme = "dark" | "light";
type ImportSummary = {
  filename: string;
  total: number;
  continueSelling: number;
  eligible: number;
  bargain: number;
  preOwned: number;
  stocked: number;
  manualReview: number;
  invalidPolicy: number;
  manufacturers: Array<{ vendor: string; count: number }>;
};

const navigation = [
  { label: "Overview", icon: Activity, active: true },
  { label: "Jobs", icon: Workflow, active: false },
  { label: "Products", icon: Boxes, active: false }
];

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(value); value = "";
    } else value += char;
  }
  cells.push(value);
  return cells;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(v => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some(v => v.trim() !== "")) rows.push(row);
  return rows;
}

async function inspectExport(file: File): Promise<ImportSummary> {
  const rows = parseCsv(await file.text());
  if (rows.length < 2) throw new Error("The file does not contain any product rows.");
  const headers = rows[0].map(v => v.trim().replace(/^\uFEFF/, ""));
  const required = ["Vendor", "Tags", "Variant SKU", "Variant Inventory Policy", "Inventory Available: Shop", "Inventory Available: Station", "Inventory Available: Warehouse"];
  const missing = required.filter(h => !headers.includes(h));
  if (missing.length) throw new Error("Missing required columns: " + missing.join(", "));
  const index = (name: string) => headers.indexOf(name);
  const vendorCounts = new Map<string, number>();
  const seenSkus = new Set<string>();
  let continueSelling = 0, eligible = 0, bargain = 0, preOwned = 0, stocked = 0, manualReview = 0, invalidPolicy = 0;
  for (const cells of rows.slice(1)) {
    const get = (name: string) => (cells[index(name)] ?? "").trim();
    const sku = get("Variant SKU");
    const policy = get("Variant Inventory Policy").toLowerCase();
    const vendor = get("Vendor") || "Unspecified manufacturer";
    const tags = get("Tags").split(",").map(t => t.trim().toLowerCase());
    const warehouseText = get("Inventory Available: Warehouse");
    const warehouse = warehouseText === "" ? null : Number(warehouseText);
    if (!sku || seenSkus.has(sku)) { manualReview++; continue; }
    seenSkus.add(sku);
    if (sku.toUpperCase().endsWith("-PO")) { preOwned++; continue; }
    if (tags.includes("bargain")) { bargain++; continue; }
    if (policy === "continue") { continueSelling++; continue; }
    if (policy !== "deny") { invalidPolicy++; manualReview++; continue; }
    if (warehouse === null || !Number.isFinite(warehouse) || warehouse < 0) { manualReview++; continue; }
    if (warehouse > 0) { stocked++; continue; }
    eligible++;
    vendorCounts.set(vendor, (vendorCounts.get(vendor) ?? 0) + 1);
  }
  return {
    filename: file.name, total: rows.length - 1, continueSelling, eligible, bargain, preOwned,
    stocked, manualReview, invalidPolicy,
    manufacturers: [...vendorCounts].map(([vendor, count]) => ({ vendor, count })).sort((a, b) => b.count - a.count)
  };
}

function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    (localStorage.getItem("som-theme") as Theme) || "dark"
  );
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("som-theme", theme);
  }, [theme]);

  async function handleFile(file?: File) {
    if (!file) return;
    setImporting(true); setImportError(""); setSummary(null);
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Please select a CSV export.");
      setSummary(await inspectExport(file));
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "The file could not be read.");
    } finally { setImporting(false); }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><PackageSearch size={21} /></div>
          <div><strong>Sold Out Manager</strong><span>PRODUCT OPERATIONS</span></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map(({ label, icon: Icon, active }) => (
            <a className={active ? "nav-item active" : "nav-item"} href={active ? "#overview" : "#"} key={label} onClick={e => { if (!active) e.preventDefault(); }}>
              <Icon size={17} strokeWidth={1.8} />{label}
              {label === "Jobs" && <span className="nav-count">0</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection"><span className="status-dot" />Local workspace ready</div>
          <a className="nav-item help-link" href="mailto:"><CircleHelp size={17} />Help & guidance</a>
          <div className="version">VERSION 0.2.0 · IMPORT</div>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> Overview</div>
          <div className="top-actions">
            <span className="environment">LOCAL WORKSPACE</span>
            <button className="theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow">PRODUCT OPERATIONS</div>
              <h1>Overview</h1>
              <p className="subtitle">Import and validate your Shopify export before supplier checks begin.</p>
            </div>
            <button className="primary-button" disabled title="Supplier checking will be enabled in a later milestone">
              <Play size={16} fill="currentColor" /> Start supplier checks
            </button>
          </section>

          <section className="panel import-panel">
            <div className="panel-title-row">
              <div><div className="eyebrow">MILESTONE 2 · PRODUCT IMPORT</div><h2>Import Shopify product export</h2></div>
              <span className="step-label">CSV</span>
            </div>
            <p className="panel-copy">Select the same 10-column export format used for this prototype. The file is processed locally in your browser; it is not uploaded to a server.</p>
            <input ref={fileInput} className="file-input" type="file" accept=".csv,text/csv" onChange={e => handleFile(e.target.files?.[0])} />
            <button className="upload-button" onClick={() => fileInput.current?.click()} disabled={importing}>
              <Upload size={16} /> {importing ? "Reading export…" : "Choose Shopify CSV"}
            </button>
            <div className="import-hint">Expected columns include Vendor, Tags, Variant SKU, Variant Inventory Policy and the Shop, Station and Warehouse inventory columns.</div>
            {importError && <div className="import-error"><AlertTriangle size={16} />{importError}</div>}
          </section>

          {summary && <>
            <section className="import-result-heading">
              <div><div className="eyebrow">IMPORT VALIDATION</div><h2>{summary.filename}</h2><p>{summary.total.toLocaleString()} product rows read successfully.</p></div>
              <span className="validated"><CheckCircle2 size={15} /> FILE READ</span>
            </section>
            <section className="stat-grid import-stats">
              <article className="stat-card"><div className="stat-heading">Eligible for supplier checks</div><div className="stat-value">{summary.eligible.toLocaleString()}</div><div className="stat-foot">Deny policy, warehouse quantity exactly zero</div></article>
              <article className="stat-card"><div className="stat-heading">Continue selling excluded</div><div className="stat-value">{summary.continueSelling.toLocaleString()}</div><div className="stat-foot">Inventory policy is continue</div></article>
              <article className="stat-card"><div className="stat-heading">Manual review</div><div className="stat-value">{summary.manualReview.toLocaleString()}</div><div className="stat-foot">Missing, invalid or negative warehouse data, or duplicate/missing SKU</div></article>
            </section>
            <section className="content-grid">
              <article className="panel">
                <div className="eyebrow">EXCLUSIONS & VALIDATION</div><h2>Import breakdown</h2>
                <div className="breakdown-list">
                  <div><span>Bargain-tagged products</span><strong>{summary.bargain}</strong></div>
                  <div><span>Pre-owned SKUs (-PO)</span><strong>{summary.preOwned}</strong></div>
                  <div><span>Warehouse stock above zero</span><strong>{summary.stocked}</strong></div>
                  <div><span>Invalid inventory policy</span><strong>{summary.invalidPolicy}</strong></div>
                </div>
                <div className="status-note">Blank Shop or Station quantities are preserved as blank; they are not silently converted to zero. Product data remains in this browser session only at this stage.</div>
              </article>
              <article className="panel">
                <div className="eyebrow">MANUFACTURER GROUPING</div><h2>Eligible products by vendor</h2>
                <div className="vendor-list">
                  {summary.manufacturers.slice(0, 10).map(item => <div key={item.vendor}><span>{item.vendor}</span><strong>{item.count}</strong></div>)}
                  {summary.manufacturers.length === 0 && <p className="empty-state">No products currently qualify for supplier checking.</p>}
                </div>
              </article>
            </section>
          </>}
          {!summary && <section className="content-grid">
            <article className="panel getting-started">
              <div className="panel-title-row">
                <div><div className="eyebrow">WORKFLOW</div><h2>Your availability review</h2></div>
                <span className="step-label">SETUP</span>
              </div>
              <p className="panel-copy">The app will validate your product export, group eligible products by manufacturer, check supplier availability and prepare recommendations for review.</p>
              <div className="steps">
                <div className="step"><span className="step-number">1</span><div><strong>Import product data</strong><small>Read and validate the Shopify CSV export.</small></div><span className="step-state">IN PROGRESS</span></div>
                <div className="step"><span className="step-number">2</span><div><strong>Check supplier availability</strong><small>Work through manufacturers in priority order.</small></div><span className="step-state muted">PLANNED</span></div>
                <div className="step"><span className="step-number">3</span><div><strong>Review and export</strong><small>Approve recommendations and create your job files.</small></div><span className="step-state muted">PLANNED</span></div>
              </div>
            </article>
            <article className="panel status-panel">
              <div className="eyebrow">IMPORT RULES</div><h2>Current eligibility checks</h2>
              <div className="status-line"><span className="status-icon"><CheckCircle2 size={17} /></span><div><strong>Continue selling</strong><small>Rows with policy "continue" are excluded.</small></div></div>
              <div className="status-line"><span className="status-icon"><CheckCircle2 size={17} /></span><div><strong>Warehouse quantity</strong><small>Only exactly zero proceeds to supplier checking.</small></div></div>
              <div className="status-line"><span className="status-icon"><AlertTriangle size={17} /></span><div><strong>Unclear quantities</strong><small>Negative, blank or invalid values need review.</small></div></div>
              <div className="status-note">The export is treated as containing SOLD OUT availability for this prototype, as agreed. No Shopify changes are made.</div>
            </article>
          </section>}
          <footer className="footer"><span>Sold Out Manager</span><span>Built for controlled, review-first product operations</span><a href="https://github.com/CrypticJosh/sold-out-manager" target="_blank" rel="noreferrer">Repository <ArrowRight size={13} /></a></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
