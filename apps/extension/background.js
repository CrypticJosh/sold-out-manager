const APP_ORIGINS = new Set(["http://localhost:5173", "http://127.0.0.1:5173"]);

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (!sender.url) {
    sendResponse({ ok: false, error: "Untrusted sender" });
    return false;
  }

  const senderOrigin = new URL(sender.url).origin;
  if (!APP_ORIGINS.has(senderOrigin)) {
    sendResponse({ ok: false, error: "Origin is not authorised" });
    return false;
  }

  if (message?.type === "SOM_CONNECTOR_PING") {
    sendResponse({ ok: true, connector: "sold-out-manager", version: "0.1.0" });
    return false;
  }

  sendResponse({ ok: false, error: "Unsupported message" });
  return false;
});
