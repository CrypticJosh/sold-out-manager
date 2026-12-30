type ConnectorResponse = {
  ok: boolean;
  tabId?: number;
  url?: string;
  error?: string | null;
  tabs?: Array<{ tabId: number; url: string; title: string }>;
  inspection?: { pageTitle?: string; url: string; productName: string; codeCandidates: string[]; availabilityText?: string; stockAvailability?: string; eta?: string; structuredProductFound?: boolean; note: string; exactCodeVerified?: boolean; expectedCode?: string; status?: string };
  lookup?: { status: string; expectedCode: string; productUrl?: string; inspection?: ConnectorResponse["inspection"]; note: string; searchResult?: { status: string; matches?: Array<{ url: string; label: string }> } };
};

function sendConnectorCommand(type: string, payload: Record<string, unknown> = {}, timeoutMs = 10000): Promise<ConnectorResponse> {
  if (typeof window === "undefined") return Promise.resolve({ ok: false, error: "Browser connector is unavailable." });
  const requestId = `som-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return new Promise(resolve => {
    let settled = false;
    const finish = (response: ConnectorResponse) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      resolve(response);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.source !== "SOM_EXTENSION" || event.data?.type !== "SOM_CONNECTOR_RESPONSE") return;
      if (event.data.requestId !== requestId) return;
      finish(event.data.data ?? { ok: event.data.ok === true, error: event.data.error });
    };
    const timeout = window.setTimeout(() => finish({ ok: false, error: "The browser extension did not respond. Check that it is enabled and reloaded." }), timeoutMs);
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "SOM_WEB_APP", type, requestId, ...payload }, window.location.origin);
  });
}

export async function pingBrowserConnector(timeoutMs = 1200): Promise<boolean> {
  const response = await sendConnectorCommand("SOM_CONNECTOR_PING", {}, timeoutMs);
  return response.ok === true;
}

export function isValidSupplierUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function listSupplierTabs(): Promise<ConnectorResponse> {
  return sendConnectorCommand("SOM_LIST_SUPPLIER_TABS");
}

export function openSupplierTab(value: string): Promise<ConnectorResponse> {
  if (!isValidSupplierUrl(value)) {
    return Promise.resolve({ ok: false, error: "Supplier tabs must use a valid HTTPS URL." });
  }
  return sendConnectorCommand("SOM_OPEN_SUPPLIER_TAB", { url: new URL(value).href });
}

export function activateSupplierTab(tabId: number): Promise<ConnectorResponse> {
  return sendConnectorCommand("SOM_ACTIVATE_SUPPLIER_TAB", { tabId });
}

export function closeSupplierTab(tabId: number): Promise<ConnectorResponse> {
  return sendConnectorCommand("SOM_CLOSE_SUPPLIER_TAB", { tabId });
}

export function closeSupplierTabsForHost(host: string): Promise<ConnectorResponse> {
  const allowed = new Set(["www.gaugemastertrade.com", "gaugemastertrade.com", "www.bachmann.co.uk", "bachmann.co.uk"]);
  if (!allowed.has(host.toLowerCase())) {
    return Promise.resolve({ ok: false, error: "Supplier host is not approved for managed-tab cleanup." });
  }
  return sendConnectorCommand("SOM_CLOSE_SUPPLIER_TABS_FOR_HOST", { host: host.toLowerCase() });
}

export async function searchGaugemasterBySku(supplierCode: string, reuseTabId?: number, manufacturerId?: string): Promise<ConnectorResponse> {
  const context = manufacturerId ? { manufacturerId } : {};
  const opened = await sendConnectorCommand("SOM_SEARCH_GAUGEMASTER_SKU", { sku: supplierCode, ...context, ...(reuseTabId === undefined ? {} : { reuseTabId }) });
  if (!opened.ok || !Number.isInteger(opened.tabId)) return opened;

  // The extension background owns readiness polling and exact-match retries.
  // Keep one lookup request here: repeating the same retry loop in both layers
  // multiplied worst-case waits and made a missing product unnecessarily slow.
  const lookup = await sendConnectorCommand(
    "SOM_RUN_GAUGEMASTER_LOOKUP",
    { tabId: opened.tabId, expectedCode: supplierCode.trim(), ...context },
    40000
  );
  return { ...lookup, tabId: opened.tabId, url: opened.url };
}
export function inspectGaugemasterTab(tabId?: number): Promise<ConnectorResponse> {
  return sendConnectorCommand("SOM_INSPECT_GAUGEMASTER_TAB", tabId === undefined ? {} : { tabId });
}

export function runGaugemasterLookup(tabId: number, expectedCode: string, manufacturerId?: string): Promise<ConnectorResponse> {
  if (!Number.isInteger(tabId) || !expectedCode.trim()) {
    return Promise.resolve({ ok: false, error: "A managed Gaugemaster tab and supplier product code are required." });
  }
  return sendConnectorCommand("SOM_RUN_GAUGEMASTER_LOOKUP", { tabId, expectedCode: expectedCode.trim(), ...(manufacturerId ? { manufacturerId } : {}) }, 40000);
}

export async function runBachmannLookup(sku: string, reuseTabId?: number): Promise<ConnectorResponse> {
  if (!sku.trim()) return { ok:false,error:"A Bachmann product SKU is required." };
  return sendConnectorCommand("SOM_RUN_BACHMANN_LOOKUP",{sku:sku.trim(),...(reuseTabId===undefined?{}:{reuseTabId})},60000);
}
