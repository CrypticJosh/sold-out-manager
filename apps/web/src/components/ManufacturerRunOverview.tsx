import { buildManufacturerOverview } from "../lib/manufacturerOverview";
import type { ImportResult } from "../lib/productImport";

export function ManufacturerRunOverview({ result }: { result: ImportResult }) {
  const overview = buildManufacturerOverview(result.products);
  return <section className="panel manufacturer-run-overview">
    <div className="panel-title-row"><div><div className="eyebrow">P1 · GLOBAL RUN PLANNER</div><h2>Manufacturer priority overview</h2></div><span className="step-label">{overview.manufacturers.filter(item => item.total > 0).length} BRANDS PRESENT</span></div>
    <p className="panel-copy">All configured P1 manufacturers are shown in priority order. Counts come from this Shopify export; the next-step breakdown is a fresh plan based on each manufacturer's configured supplier sequence. Creating a job or checking a supplier is still a separate action.</p>
    <div className="manufacturer-plan-table-wrap">
      <table className="manufacturer-plan-table">
        <thead><tr><th>Priority / manufacturer</th><th>Export rows</th><th>Eligible</th><th>Excluded</th><th>Import review</th><th>Next supplier work for eligible products</th></tr></thead>
        <tbody>
          {overview.manufacturers.map(item => <tr key={item.manufacturerId} className={item.total ? "" : "manufacturer-absent"}>
            <td><strong>{item.pilotOrder}. {item.manufacturer}</strong>{item.vendor && item.vendor !== item.manufacturer && <small>Vendor: {item.vendor}</small>}</td>
            <td>{item.total.toLocaleString()}</td>
            <td>{item.eligible.toLocaleString()}</td>
            <td>{item.excluded.toLocaleString()}</td>
            <td>{item.manualReview.toLocaleString()}</td>
            <td>{item.total === 0 ? <span className="manufacturer-absent-label">No products in this export</span> : item.eligible === 0 ? <span className="manufacturer-absent-label">No eligible products</span> : <div className="manufacturer-action-counts">
              {item.nextActions.STOCK_LIST > 0 && <span>{item.nextActions.STOCK_LIST.toLocaleString()} stock list</span>}
              {item.nextActions.LIVE_SITE > 0 && <span>{item.nextActions.LIVE_SITE.toLocaleString()} live site</span>}
              {item.nextActions.WHEN_ITS_GONE > 0 && <span>{item.nextActions.WHEN_ITS_GONE.toLocaleString()} no-restock check</span>}
              {item.nextActions.MANUAL_REVIEW > 0 && <span>{item.nextActions.MANUAL_REVIEW.toLocaleString()} plan review</span>}
              {item.nextActions.AVAILABLE > 0 && <span>{item.nextActions.AVAILABLE.toLocaleString()} already available</span>}
              {item.nextActions.UNAVAILABLE > 0 && <span>{item.nextActions.UNAVAILABLE.toLocaleString()} fully unavailable</span>}
            </div>}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {overview.unmappedVendors.length > 0 && <div className="manufacturer-unmapped">
      <strong>Shopify vendors not automatically mapped to a P1 manufacturer</strong>
      <p className="import-hint">These are kept separate rather than guessed or assigned to the wrong supplier rule.</p>
      <div>{overview.unmappedVendors.map(item => <span key={item.vendor}>{item.vendor} · {item.total.toLocaleString()} rows ({item.eligible.toLocaleString()} eligible)</span>)}</div>
    </div>}
  </section>;
}
