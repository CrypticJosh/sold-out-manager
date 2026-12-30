const APP_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://crypticjosh.github.io"
]);
const SESSION_KEY = "somManagedSupplierTabs";

async function getManagedTabs() {
  const stored = await chrome.storage.session.get(SESSION_KEY);
  return Array.isArray(stored[SESSION_KEY]) ? stored[SESSION_KEY].filter(Number.isInteger) : [];
}

async function setManagedTabs(ids) {
  await chrome.storage.session.set({ [SESSION_KEY]: [...new Set(ids)] });
}

function validateSupplierUrl(value) {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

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
    sendResponse({ ok: true, connector: "sold-out-manager", version: "0.5.0" });
    return false;
  }


  if (message?.type === "SOM_SEARCH_GAUGEMASTER_SKU") {
    const sku = typeof message.sku === "string" ? message.sku.trim() : "";
    if (!sku || sku.length > 100 || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sku)) {
      sendResponse({ ok: false, error: "Enter a valid product SKU using letters, numbers, dots, underscores, slashes or hyphens." });
      return false;
    }
    const url = new URL("https://www.gaugemastertrade.com/catalogsearch/result/");
    url.searchParams.set("q", sku);
    chrome.tabs.create({ url: url.href, active: true }, async tab => {
      if (chrome.runtime.lastError || !Number.isInteger(tab?.id)) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message ?? "Could not open Gaugemaster search." });
        return;
      }
      try {
        const ids = await getManagedTabs();
        await setManagedTabs([...ids, tab.id]);
        sendResponse({ ok: true, tabId: tab.id, url: url.href });
      } catch {
        sendResponse({ ok: false, error: "Search opened, but its tab could not be tracked. Close it manually when finished." });
      }
    });
    return true;
  }

  if (message?.type === "SOM_INSPECT_GAUGEMASTER_TAB") {
    (async () => {
      const ids = await getManagedTabs();
      const tabId = Number.isInteger(message.tabId) ? message.tabId : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
      if (!Number.isInteger(tabId) || !ids.includes(tabId)) {
        sendResponse({ ok: false, error: "Open Gaugemaster using the Sold Out Manager tab control before inspecting it." });
        return;
      }
      const tab = await chrome.tabs.get(tabId);
      const hostname = new URL(tab.url ?? "").hostname;
      if (hostname !== "www.gaugemastertrade.com" && hostname !== "gaugemastertrade.com") {
        sendResponse({ ok: false, error: "The selected managed tab is not a Gaugemaster Trade page." });
        return;
      }
      chrome.tabs.sendMessage(tabId, { type: "SOM_GAUGEMASTER_READ_PAGE" }, response => {
        const runtimeError = chrome.runtime.lastError?.message;
        sendResponse(runtimeError
          ? { ok: false, error: "Could not inspect this page. Refresh the Gaugemaster tab and try again." }
          : { ok: true, inspection: response ?? null });
      });
    })().catch(() => sendResponse({ ok: false, error: "Gaugemaster page inspection failed." }));
    return true;
  }

  if (message?.type === "SOM_LIST_SUPPLIER_TABS") {
    (async () => {
      const ids = await getManagedTabs();
      const tabs = (await Promise.all(ids.map(async id => {
        try {
          const tab = await chrome.tabs.get(id);
          return { tabId: id, url: tab.url ?? "", title: tab.title ?? "" };
        } catch {
          return null;
        }
      }))).filter(Boolean);
      await setManagedTabs(tabs.map(tab => tab.tabId));
      sendResponse({ ok: true, tabs });
    })().catch(() => sendResponse({ ok: false, error: "Could not read managed supplier tabs." }));
    return true;
  }

  if (message?.type === "SOM_OPEN_SUPPLIER_TAB") {
    const url = validateSupplierUrl(message.url);
    if (!url) {
      sendResponse({ ok: false, error: "Enter a valid HTTPS supplier product URL." });
      return false;
    }
    chrome.tabs.create({ url, active: true }, async tab => {
      if (chrome.runtime.lastError || !Number.isInteger(tab?.id)) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message ?? "Could not open supplier tab." });
        return;
      }
      try {
        const ids = await getManagedTabs();
        await setManagedTabs([...ids, tab.id]);
        sendResponse({ ok: true, tabId: tab.id, url: tab.url ?? url });
      } catch {
        sendResponse({ ok: false, error: "Tab opened, but its session could not be recorded. Close it manually when finished." });
      }
    });
    return true;
  }

  if (message?.type === "SOM_ACTIVATE_SUPPLIER_TAB" || message?.type === "SOM_CLOSE_SUPPLIER_TAB") {
    (async () => {
      const tabId = message.tabId;
      const ids = await getManagedTabs();
      if (!Number.isInteger(tabId) || !ids.includes(tabId)) {
        sendResponse({ ok: false, error: "That tab is not managed by Sold Out Manager." });
        return;
      }
      try {
        if (message.type === "SOM_ACTIVATE_SUPPLIER_TAB") {
          await chrome.tabs.update(tabId, { active: true });
          const tab = await chrome.tabs.get(tabId);
          if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
          sendResponse({ ok: true, tabId });
        } else {
          await chrome.tabs.remove(tabId);
          await setManagedTabs(ids.filter(id => id !== tabId));
          sendResponse({ ok: true, tabId });
        }
      } catch {
        await setManagedTabs(ids.filter(id => id !== tabId));
        sendResponse({ ok: false, error: "The supplier tab is no longer available." });
      }
    })();
    return true;
  }

  sendResponse({ ok: false, error: "Unsupported message" });
  return false;
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const ids = await getManagedTabs();
  if (ids.includes(tabId)) await setManagedTabs(ids.filter(id => id !== tabId));
});
