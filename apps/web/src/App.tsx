import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowRight, Boxes, CheckCircle2,
  CircleHelp, Moon, PackageSearch, Search, Sun, Upload, Workflow, X
} from "lucide-react";
import { parseShopifyExport, type ImportDisposition, type ImportResult } from "./lib/productImport";
import { clearImport, loadImport, saveImport } from "./lib/jobStore";
import { pingBrowserConnector } from "./lib/connectorClient";

type Theme = "dark" | "light";
type Filter = "ALL" | ImportDisposition;
const filters: Array<{ value: Filter; label: string }> = [
  { value: "ALL", label: "All rows" },
  { value: "ELIGIBLE", label: "Eligible" },
  { value: "MANUAL_REVIEW", label: "Manual review" },
  { value: "CONTINUE_SELLING", label: "Continue selling" },
  { value: "BARGAIN", label: "Bargain" },
  { value: "PRE_OWNED", label: "Pre-owned" },
  { value: "STOCKED", label: "Warehouse stocked" }
];

function formatQuantity(value: number | null): string {
  return value === null ? "Blank" : Number.isNaN(value) ? "Invalid" : value.toLocaleString();
}
function exportRows(rows: ImportResult["products"], filename: string) {
  const headers = ["Source Row", "SKU", "Vendor", "Disposition", "Reason", "Warehouse", "Shop", "Station", "Inventory Policy", "Tags"];
  const escape = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const lines = [headers.map(escape).join(","), ...rows.map(row => [
    row.rowNumber, row.sku, row.vendor, row.disposition, row.reason,
    formatQuantity(row.warehouse), formatQuantity(row.shop), formatQuantity(row.station),
    row.inventoryPolicy, row.tags.join("; ")
  ].map(escape).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  URL.revokeObjectURL(url);
}
function dispositionLabel(value: ImportDisposition): string {
  return ({
    ELIGIBLE: "Eligible", CONTINUE_SELLING: "Continue selling", BARGAIN: "Bargain",
    PRE_OWNED: "Pre-owned", STOCKED: "Warehouse stocked", MANUAL_REVIEW: "Manual review"
  })[value];
}

function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("som-theme");
    return saved === "light" ? "light" : "dark";
  });
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [connectorConnected, setConnectorConnected] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [filter, setFilter] = useState<Filter>("ELIGIBLE");
  const [query, setQuery] = useState("");
  const [vendor, setVendor] = useState("ALL");
  const [page, setPage] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const pageSize = 25;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("som-theme", theme);
  }, [theme]);

  useEffect(() => {
    loadImport().then(saved => { if (saved) setResult(saved); })
      .catch(error => setStorageError(error instanceof Error ? error.message : "Could not restore local data."));
    let active = true;
    pingBrowserConnector().then(connected => { if (active) setConnectorConnected(connected); });
    return () => { active = false; };
  }, []);

  async function handleFile(file?: File) {
    if (!file) return;
    setImporting(true); setImportError(""); setStorageError("");
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Please select a CSV export.");
      const parsed = parseShopifyExport(await file.text(), file.name);
      await saveImport(parsed);
      setResult(parsed); setFilter("ELIGIBLE"); setVendor("ALL"); setQuery(""); setPage(0);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "The file could not be read.");
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function handleClear() {
    if (!window.confirm("Clear the saved import and its product data from this browser?")) return;
    try {
      await clearImport(); setResult(null); setQuery(""); setVendor("ALL"); setPage(0); setStorageError("");
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "Could not clear saved data.");
    }
  }

  const filteredRows = useMemo(() => {
    if (!result) return [];
    const needle = query.trim().toLowerCase();
    return result.products.filter(product =>
      (filter === "ALL" || product.disposition === filter) &&
      (vendor === "ALL" || product.vendor === vendor) &&
      (!needle || product.sku.toLowerCase().includes(needle) || product.vendor.toLowerCase().includes(needle) || product.reason.toLowerCase().includes(needle))
    );
  }, [result, filter, vendor, query]);
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const visibleRows = filteredRows.slice(page * pageSize, (page + 1) * pageSize);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><PackageSearch size={21} /></div><div><strong>Sold Out Manager</strong><span>PRODUCT OPERATIONS</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <a className="nav-item active" href="#overview"><Activity size={17} />Overview</a>
        <a className="nav-item" href="#products"><Boxes size={17} />Products{result && <span className="nav-count">{result.counts.ELIGIBLE}</span>}</a>
        <a className="nav-item" href="#workflow"><Workflow size={17} />Workflow</a>
      </nav>
      <div className="sidebar-bottom">
        <div className="connection" title={connectorConnected ? "The browser extension handshake succeeded." : "Install or enable the Sold Out Manager Connector extension to enable browser integration."}><span className="status-dot" />{connectorConnected ? "Browser connector connected" : "Browser connector not detected"}</div>
        <a className="nav-item help-link" href="https://github.com/CrypticJosh/sold-out-manager#readme" target="_blank" rel="noreferrer"><CircleHelp size={17} />Help & guidance</a>
        <div className="version">VERSION 0.3.0 · PRODUCT IMPORT</div>
      </div>
    </aside>

    <main className="main-content" id="overview">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> Overview</div><div className="top-actions"><span className="environment">LOCAL WORKSPACE</span><button className="theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle colour theme">{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button></div></header>
      <div className="page-content">
        <section className="welcome-row">
          <div><div className="eyebrow">PRODUCT OPERATIONS</div><h1>Overview</h1><p className="subtitle">Import, validate and organise sold-out products before supplier checks begin.</p></div>
          <button className="primary-button" disabled title="Supplier checking will be enabled after the import and review workflow is complete"><Workflow size={16} /> Supplier checks · Next milestone</button>
        </section>

        <section className="panel import-panel">
          <div className="panel-title-row"><div><div className="eyebrow">MILESTONE 2 · PRODUCT IMPORT</div><h2>Shopify product export</h2></div><span className="step-label">CSV</span></div>
          <p className="panel-copy">Choose the agreed Shopify export. The file is processed locally and saved in this browser so a refresh does not lose the current import.</p>
          <input ref={fileInput} className="file-input" type="file" accept=".csv,text/csv" onChange={event => handleFile(event.target.files?.[0])} />
          <div
            className={"drop-zone" + (dragActive ? " drag-active" : "") + (importing ? " drop-disabled" : "")}
            onDragEnter={event => { event.preventDefault(); if (!importing) setDragActive(true); }}
            onDragOver={event => { event.preventDefault(); if (!importing) setDragActive(true); }}
            onDragLeave={event => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }}
            onDrop={event => { event.preventDefault(); setDragActive(false); if (!importing) handleFile(event.dataTransfer.files?.[0]); }}
            role="button"
            tabIndex={0}
            aria-label="Drop a Shopify CSV export here or choose a file"
            onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.current?.click(); } }}
            onClick={() => { if (!importing) fileInput.current?.click(); }}
          >
            <div className="drop-icon"><Upload size={20} /></div>
            <strong>{importing ? "Reading Shopify export…" : "Drag and drop your Shopify export here"}</strong>
            <span>CSV file · or <span className="inline-file-link">browse files</span></span>
          </div>
          <div className="import-actions">{result && <button className="quiet-button" onClick={handleClear}><X size={14} />Clear saved import</button>}</div>
          <div className="import-hint">Required fields: Vendor, Tags, Variant SKU, Variant Inventory Policy and the Shop, Station and Warehouse inventory columns. The export is treated as SOLD OUT as agreed.</div>
          {importError && <div className="import-error"><AlertTriangle size={16} />{importError}</div>}
          {storageError && <div className="import-error"><AlertTriangle size={16} />{storageError}</div>}
        </section>

        {result ? <>
          <section className="import-result-heading"><div><div className="eyebrow">CURRENT IMPORT</div><h2>{result.filename}</h2><p>{result.totalRows.toLocaleString()} rows · Imported {new Date(result.importedAt).toLocaleString()}</p></div><span className="validated"><CheckCircle2 size={15} /> SAVED LOCALLY</span></section>
          <section className="stat-grid import-stats">
            <article className="stat-card"><div className="stat-heading">Eligible for supplier checks</div><div className="stat-value">{result.counts.ELIGIBLE.toLocaleString()}</div><div className="stat-foot">Deny policy and warehouse quantity at or below zero</div></article>
            <article className="stat-card"><div className="stat-heading">Excluded from checking</div><div className="stat-value">{(result.counts.CONTINUE_SELLING + result.counts.BARGAIN + result.counts.PRE_OWNED + result.counts.STOCKED).toLocaleString()}</div><div className="stat-foot">Continue, bargain, pre-owned or warehouse stocked</div></article>
            <article className="stat-card"><div className="stat-heading">Manual review</div><div className="stat-value">{result.counts.MANUAL_REVIEW.toLocaleString()}</div><div className="stat-foot">Unclear or conflicting product data</div></article>
          </section>
          <section className="content-grid">
            <article className="panel"><div className="eyebrow">IMPORT BREAKDOWN</div><h2>Product classification</h2><div className="breakdown-list">
              {filters.filter(item => item.value !== "ALL").map(item => <div key={item.value}><span>{item.label}</span><strong>{result.counts[item.value as ImportDisposition]}</strong></div>)}
            </div>{result.warnings.map(warning => <div className="status-note" key={warning}><AlertTriangle size={14} /> {warning}</div>)}</article>
            <article className="panel"><div className="eyebrow">MANUFACTURER GROUPING</div><h2>Eligible products by vendor</h2><div className="vendor-list">
              {result.manufacturers.slice(0, 12).map(item => <button className="vendor-row" key={item.vendor} onClick={() => { setVendor(item.vendor); setFilter("ELIGIBLE"); setPage(0); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}><span>{item.vendor}</span><strong>{item.count}</strong></button>)}
              {!result.manufacturers.length && <p className="empty-state">No products currently qualify for supplier checking.</p>}
            </div></article>
          </section>
          <section className="panel product-panel" id="products">
            <div className="product-panel-heading"><div><div className="eyebrow">PRODUCT REGISTER</div><h2>Imported products</h2><p className="panel-copy">{filteredRows.length.toLocaleString()} matching rows. Supplier checks are not started from this screen.</p></div><button className="quiet-button" onClick={() => exportRows(filteredRows, "sold-out-manager-filtered-products.csv")}><ArrowDownToLine size={15} />Export view</button></div>
            <div className="product-controls"><div className="search-box"><Search size={15}/><input aria-label="Search SKU or vendor" placeholder="Search SKU, vendor or reason" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}/></div><select aria-label="Filter by manufacturer" value={vendor} onChange={event => { setVendor(event.target.value); setPage(0); }}><option value="ALL">All manufacturers</option>{result.manufacturers.map(item => <option key={item.vendor} value={item.vendor}>{item.vendor}</option>)}</select></div>
            <div className="filter-tabs">{filters.map(item => <button key={item.value} className={filter === item.value ? "filter-tab active" : "filter-tab"} onClick={() => { setFilter(item.value); setPage(0); }}>{item.label}{item.value !== "ALL" && <span>{result.counts[item.value as ImportDisposition]}</span>}</button>)}</div>
            <div className="table-wrap"><table className="product-table"><thead><tr><th>SKU</th><th>Manufacturer</th><th>Warehouse</th><th>Shop</th><th>Station</th><th>Classification</th></tr></thead><tbody>
              {visibleRows.map(product => <tr key={product.rowNumber}><td className="sku-cell">{product.sku || "—"}<small>CSV row {product.rowNumber}</small></td><td>{product.vendor}</td><td>{formatQuantity(product.warehouse)}</td><td>{formatQuantity(product.shop)}</td><td>{formatQuantity(product.station)}</td><td><span className={"disposition disposition-" + product.disposition.toLowerCase()} title={product.reason}>{dispositionLabel(product.disposition)}</span><small className="reason-cell">{product.reason}</small></td></tr>)}
              {!visibleRows.length && <tr><td colSpan={6} className="empty-table">No products match these filters.</td></tr>}
            </tbody></table></div>
            <div className="table-footer"><span>Showing {filteredRows.length ? page * pageSize + 1 : 0}–{Math.min((page + 1) * pageSize, filteredRows.length)} of {filteredRows.length}</span><div><button className="page-button" disabled={page === 0} onClick={() => setPage(value => Math.max(0, value - 1))}>Previous</button><span>Page {page + 1} of {pageCount}</span><button className="page-button" disabled={page + 1 >= pageCount} onClick={() => setPage(value => Math.min(pageCount - 1, value + 1))}>Next</button></div></div>
          </section>
        </> : <section className="content-grid" id="workflow">
          <article className="panel getting-started"><div className="panel-title-row"><div><div className="eyebrow">WORKFLOW</div><h2>Your availability review</h2></div><span className="step-label">SETUP</span></div><p className="panel-copy">The app validates your export, groups eligible products by manufacturer, checks supplier availability and prepares recommendations for review.</p><div className="steps">
            <div className="step"><span className="step-number">1</span><div><strong>Import product data</strong><small>Read and validate the Shopify CSV export.</small></div><span className="step-state">IN PROGRESS</span></div>
            <div className="step"><span className="step-number">2</span><div><strong>Check supplier availability</strong><small>Work through manufacturers in priority order.</small></div><span className="step-state muted">PLANNED</span></div>
            <div className="step"><span className="step-number">3</span><div><strong>Review and export</strong><small>Approve recommendations and create job files.</small></div><span className="step-state muted">PLANNED</span></div>
          </div></article>
          <article className="panel status-panel"><div className="eyebrow">IMPORT RULES</div><h2>Current eligibility checks</h2>
            <div className="status-line"><span className="status-icon"><CheckCircle2 size={17}/></span><div><strong>Continue selling</strong><small>Rows with policy "continue" are excluded.</small></div></div>
            <div className="status-line"><span className="status-icon"><CheckCircle2 size={17}/></span><div><strong>Warehouse quantity</strong><small>Zero or negative Warehouse stock proceeds to supplier checking.</small></div></div>
            <div className="status-line"><span className="status-icon"><AlertTriangle size={17}/></span><div><strong>Unclear quantities</strong><small>Blank or invalid Warehouse values, and negative or invalid Shop/Station values, need review.</small></div></div>
            <div className="status-note">Bargain-tagged and -PO pre-owned products are excluded. No Shopify changes are made.</div>
          </article>
        </section>}
        <footer className="footer"><span>Sold Out Manager</span><span>Review-first product operations · No Shopify changes are made</span><a href="https://github.com/CrypticJosh/sold-out-manager" target="_blank" rel="noreferrer">Repository <ArrowRight size={13}/></a></footer>
      </div>
    </main>
  </div>;
}
export default App;
