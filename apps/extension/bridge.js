const APP_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://crypticjosh.github.io"
]);

if (APP_ORIGINS.has(window.location.origin)) {
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data;
    if (message?.source !== "SOM_WEB_APP" || typeof message.requestId !== "string") return;
    if (!["SOM_CONNECTOR_PING", "SOM_LIST_SUPPLIER_TABS", "SOM_OPEN_SUPPLIER_TAB", "SOM_ACTIVATE_SUPPLIER_TAB", "SOM_CLOSE_SUPPLIER_TAB", "SOM_INSPECT_GAUGEMASTER_TAB", "SOM_SEARCH_GAUGEMASTER_SKU", "SOM_RUN_GAUGEMASTER_LOOKUP", "SOM_RUN_BACHMANN_LOOKUP"].includes(message.type)) return;

    const { source, requestId, ...command } = message;
    chrome.runtime.sendMessage(command, response => {
      const runtimeError = chrome.runtime.lastError?.message;
      window.postMessage({
        source: "SOM_EXTENSION",
        type: "SOM_CONNECTOR_RESPONSE",
        requestId,
        ok: !runtimeError && response?.ok === true,
        data: response ?? null,
        error: runtimeError ?? response?.error ?? null
      }, window.location.origin);
    });
  });
}
