const APP_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://crypticjosh.github.io"
]);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender.url) {
    sendResponse({ ok: false, error: "Missing sender URL" });
    return false;
  }

  let senderOrigin;
  try {
    senderOrigin = new URL(sender.url).origin;
  } catch {
    sendResponse({ ok: false, error: "Invalid sender URL" });
    return false;
  }

  if (!APP_ORIGINS.has(senderOrigin)) {
    sendResponse({ ok: false, error: "Origin is not authorised" });
    return false;
  }

  if (message?.type === "SOM_CONNECTOR_PING") {
    sendResponse({ ok: true, connector: "sold-out-manager", version: "0.2.0" });
    return false;
  }

  sendResponse({ ok: false, error: "Unsupported message" });
  return false;
});
