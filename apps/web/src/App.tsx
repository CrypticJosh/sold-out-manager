import { useEffect, useState } from "react";
import {
  Activity, ArrowRight, Boxes, CheckCircle2, CircleHelp, Clock3,
  FileSpreadsheet, Moon, PackageSearch, Play, Sun, Workflow
} from "lucide-react";

type Theme = "dark" | "light";

const navigation = [
  { label: "Overview", icon: Activity, active: true },
  { label: "Jobs", icon: Workflow, active: false },
  { label: "Products", icon: Boxes, active: false }
];

function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    (localStorage.getItem("som-theme") as Theme) || "dark"
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("som-theme", theme);
  }, [theme]);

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
          <div className="version">VERSION 0.1.0 · FOUNDATION</div>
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
              <p className="subtitle">Review product availability and prepare your next stock-checking job.</p>
            </div>
            <button className="primary-button" disabled title="Job creation will be enabled in the next milestone">
              <Play size={16} fill="currentColor" /> Start new job <span className="soon">COMING NEXT</span>
            </button>
          </section>

          <section className="stat-grid" aria-label="Workspace summary">
            <article className="stat-card">
              <div className="stat-heading"><span>Active jobs</span><Workflow size={17} /></div>
              <div className="stat-value">0</div><div className="stat-foot">No jobs currently running</div>
            </article>
            <article className="stat-card">
              <div className="stat-heading"><span>Products reviewed</span><CheckCircle2 size={17} /></div>
              <div className="stat-value">—</div><div className="stat-foot">Available after your first job</div>
            </article>
            <article className="stat-card">
              <div className="stat-heading"><span>Last job</span><Clock3 size={17} /></div>
              <div className="stat-value stat-placeholder">Not yet started</div><div className="stat-foot">Your job history stays on this device</div>
            </article>
          </section>

          <section className="content-grid">
            <article className="panel getting-started">
              <div className="panel-title-row">
                <div><div className="eyebrow">GETTING STARTED</div><h2>Your first availability review</h2></div>
                <span className="step-label">SETUP</span>
              </div>
              <p className="panel-copy">Sold Out Manager will guide you through importing your product export, checking supplier availability and reviewing recommended actions.</p>
              <div className="steps">
                <div className="step"><span className="step-number">1</span><div><strong>Import product data</strong><small>Bring in your active Shopify product export.</small></div><span className="step-state">UP NEXT</span></div>
                <div className="step"><span className="step-number">2</span><div><strong>Check supplier availability</strong><small>Work through manufacturers in priority order.</small></div><span className="step-state muted">PLANNED</span></div>
                <div className="step"><span className="step-number">3</span><div><strong>Review and export</strong><small>Approve recommendations and create your job files.</small></div><span className="step-state muted">PLANNED</span></div>
              </div>
            </article>

            <article className="panel status-panel">
              <div className="eyebrow">SYSTEM STATUS</div><h2>Workspace status</h2>
              <div className="status-line"><span className="status-icon"><CheckCircle2 size={17} /></span><div><strong>Application shell</strong><small>Running</small></div><span className="status-good">READY</span></div>
              <div className="status-line"><span className="status-icon"><FileSpreadsheet size={17} /></span><div><strong>Product import</strong><small>Not configured yet</small></div><span className="status-pending">NEXT MILESTONE</span></div>
              <div className="status-line"><span className="status-icon"><Workflow size={17} /></span><div><strong>Browser connection</strong><small>Extension setup pending</small></div><span className="status-pending">PLANNED</span></div>
              <div className="status-note">No Shopify changes are made by this application. Recommendations will be reviewed before you apply anything manually.</div>
            </article>
          </section>

          <footer className="footer"><span>Sold Out Manager</span><span>Built for controlled, review-first product operations</span><a href="https://github.com/CrypticJosh/sold-out-manager" target="_blank" rel="noreferrer">Repository <ArrowRight size={13} /></a></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
