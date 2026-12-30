const APP_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://crypticjosh.github.io"
]);

if (APP_ORIGINS.has(window.location.origin)) {
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data;
    if (message?.source !== "SOM_WEB_APP" || message?.type !== "SOM_CONNECTOR_PING" || typeof message.requestId !== "string") return;

    chrome.runtime.sendMessage({ type: "SOM_CONNECTOR_PING" }, response => {
      const ok = !chrome.runtime.lastError && response?.ok === true;
      window.postMessage({
        source: "SOM_EXTENSION",
        type: "SOM_CONNECTOR_RESPONSE",
        requestId: message.requestId,
        ok
      }, window.location.origin);
    });
  });
}
