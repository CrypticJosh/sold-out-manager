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
    sendResponse({ ok: true, connector: "sold-out-manager", version: "0.7.7" });
    return false;
  }


  if (message?.type === "SOM_SEARCH_GAUGEMASTER_SKU") {
    const sku = typeof message.sku === "string" ? message.sku.trim() : "";
    if (!sku || sku.length > 100 || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sku)) {
      sendResponse({ ok: false, error: "Enter a valid product SKU using letters, numbers, dots, underscores, slashes or hyphens." });
      return false;
    }
    const url = new URL("https://www.gaugemastertrade.com/catalogsearch/result/");
    // Gaugemaster indexes Kato spare parts by the label "SPARE <suffix>",
    // whereas Shopify carries them as 800-<suffix>. Search using the supplier's
    // actual catalogue wording but keep the original expected code for matching.
    const searchTerm = /^800-[A-Za-z0-9][A-Za-z0-9._/-]*$/i.test(sku)
      ? "SPARE " + sku.slice(4)
      : sku;
    url.searchParams.set("q", searchTerm);
    const requestedTabId = Number.isInteger(message.reuseTabId) ? message.reuseTabId : null;
    const waitForSearchTab = async tabId => new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        chrome.tabs.onUpdated.removeListener(listener);
        clearTimeout(timer);
        resolve(value);
      };
      const listener = (updatedId, changeInfo) => {
        if (updatedId !== tabId || changeInfo.status !== "complete") return;
        chrome.tabs.get(tabId).then(tab => finish(tab.url === url.href)).catch(() => finish(false));
      };
      chrome.tabs.onUpdated.addListener(listener);
      const timer = setTimeout(() => finish(false), 25000);
      chrome.tabs.get(tabId).then(tab => {
        if (tab.status === "complete" && tab.url === url.href) finish(true);
      }).catch(() => finish(false));
    });
    const openSearchTab = async tab => {
      if (chrome.runtime.lastError || !Number.isInteger(tab?.id)) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message ?? "Could not open Gaugemaster search." });
        return;
      }
      try {
        const ids = await getManagedTabs();
        await setManagedTabs([...ids, tab.id]);
        // Do not let the next SKU lookup inspect the previous search page while
        // this navigation is still in flight. Resolve the connector request
        // only after the exact requested search URL has fully loaded.
        const loaded = await waitForSearchTab(tab.id);
        if (!loaded) {
          sendResponse({ ok: false, tabId: tab.id, error: "Gaugemaster search page did not finish loading. No product lookup was attempted." });
          return;
        }
        sendResponse({ ok: true, tabId: tab.id, url: url.href });
      } catch {
        sendResponse({ ok: false, error: "Search opened, but its tab could not be tracked. Close it manually when finished." });
      }
    };
    (async () => {
      const ids = await getManagedTabs();
      // Only reuse tabs explicitly registered as managed by this extension.
      // Never scan all browser tabs: a user may have an independent supplier
      // tab open in another Opera workspace which must remain untouched.
      let reuseTabId = requestedTabId !== null && ids.includes(requestedTabId) ? requestedTabId : null;
      for (const id of [...ids]) {
        try {
          const tab = await chrome.tabs.get(id);
          const host = new URL(tab.url ?? "").hostname;
          if (host === "www.gaugemastertrade.com" || host === "gaugemastertrade.com") {
            if (reuseTabId === null || id === requestedTabId) reuseTabId = id;
          } else if (id === reuseTabId) {
            reuseTabId = null;
          }
        } catch {
          if (id === reuseTabId) reuseTabId = null;
        }
      }
      if (reuseTabId !== null) {
        try {
          const existing = await chrome.tabs.get(reuseTabId);
          const host = new URL(existing.url ?? "").hostname;
          if (host !== "www.gaugemastertrade.com" && host !== "gaugemastertrade.com") {
            sendResponse({ ok: false, error: "The selected reuse tab is not on Gaugemaster Trade." }); return;
          }
          await setManagedTabs([...ids, reuseTabId]);
          chrome.tabs.update(reuseTabId, { url: url.href, active: true }, async updated => {
            if (chrome.runtime.lastError) { sendResponse({ ok: false, error: chrome.runtime.lastError.message }); return; }
            await openSearchTab(updated);
          });
        } catch { sendResponse({ ok: false, error: "The Gaugemaster supplier tab is no longer available." }); }
      } else {
        chrome.tabs.create({ url: url.href, active: true }, openSearchTab);
      }
    })().catch(() => sendResponse({ ok: false, error: "Could not reuse the managed supplier tab." }));
    return true;
  }

  if (message?.type === "SOM_RUN_GAUGEMASTER_LOOKUP") {
    (async () => {
      const expectedCode = typeof message.expectedCode === "string" ? message.expectedCode.trim() : "";
      const tabId = Number.isInteger(message.tabId) ? message.tabId : null;
      if (!expectedCode || expectedCode.length > 100 || !Number.isInteger(tabId)) {
        sendResponse({ ok: false, error: "A supplier code and managed Gaugemaster search tab are required." });
        return;
      }
      const ids = await getManagedTabs();
      if (!ids.includes(tabId)) {
        sendResponse({ ok: false, error: "The selected tab is not managed by Sold Out Manager." });
        return;
      }
      const current = await chrome.tabs.get(tabId);
      const currentUrl = new URL(current.url ?? "");
      const host = currentUrl.hostname;
      if (host !== "www.gaugemastertrade.com" && host !== "gaugemastertrade.com") {
        sendResponse({ ok: false, error: "The managed tab is not on Gaugemaster Trade." });
        return;
      }
      if (!currentUrl.pathname.startsWith("/catalogsearch/result")) {
        sendResponse({ ok: true, lookup: {
          status: "NOT_SEARCH_RESULTS_PAGE", expectedCode,
          note: "Run a fresh Gaugemaster search for this code first. The current page was not treated as search results."
        }});
        return;
      }
      let searchResult = null;
      // Magento can finish its initial document load before its product cards
      // are rendered. Retry a clean NO_EXACT_MATCH briefly; never retry or
      // override an ambiguous result.
      for (let attempt = 0; attempt < 7; attempt += 1) {
        searchResult = await new Promise(resolve => chrome.tabs.sendMessage(tabId, {
          type: "SOM_GAUGEMASTER_RESOLVE_SEARCH", expectedCode, manufacturerId: message.manufacturerId
        }, response => resolve(chrome.runtime.lastError ? null : response)));
        // A missing response can mean the document_idle content script has
        // not been injected yet. Retry that transient state just like an empty
        // result, but stop immediately for any explicit non-empty outcome
        // (especially AMBIGUOUS_MATCH).
        if (searchResult && searchResult.status !== "NO_EXACT_MATCH") break;
        if (attempt === 6) break;
        await new Promise(resolve => setTimeout(resolve, 900));
      }
      if (!searchResult || searchResult.status !== "EXACT_MATCH" || searchResult.matches?.length !== 1) {
        sendResponse({ ok: true, lookup: {
          status: searchResult?.status ?? "PAGE_UNAVAILABLE",
          expectedCode, searchResult: searchResult ?? null,
          note: "No unique exact product result was opened. Check the supplier page manually; no stock conclusion has been made."
        }});
        return;
      }
      const productUrl = searchResult.matches[0].url;
      const target = new URL(productUrl);
      if (target.protocol !== "https:" || !["www.gaugemastertrade.com", "gaugemastertrade.com"].includes(target.hostname)) {
        sendResponse({ ok: false, error: "The exact-match result did not resolve to an approved Gaugemaster URL." });
        return;
      }
      const loaded = await new Promise(resolve => {
        let finished = false;
        const finish = value => {
          if (finished) return;
          finished = true;
          chrome.tabs.onUpdated.removeListener(complete);
          clearTimeout(timeout);
          resolve(value);
        };
        const complete = (_id, changeInfo) => {
          if (_id === tabId && changeInfo.status === "complete") finish(true);
        };
        chrome.tabs.onUpdated.addListener(complete);
        const timeout = setTimeout(() => finish(false), 25000);
        chrome.tabs.update(tabId, { url: target.href, active: true }, async () => {
          if (chrome.runtime.lastError) { finish(false); return; }
          try {
            const updated = await chrome.tabs.get(tabId);
            if (updated.status === "complete") finish(true);
          } catch { finish(false); }
        });
      });
      if (!loaded) {
        sendResponse({ ok: true, lookup: { status: "PAGE_LOAD_FAILED", expectedCode, productUrl: target.href, note: "The product page did not finish loading. This is a technical failure, not an out-of-stock result." }});
        return;
      }
      const inspection = await new Promise(resolve => chrome.tabs.sendMessage(tabId, {
        type: "SOM_GAUGEMASTER_READ_PAGE", expectedCode, manufacturerId: message.manufacturerId
      }, response => resolve(chrome.runtime.lastError ? null : response)));
      if (!inspection) {
        sendResponse({ ok: true, lookup: { status: "PAGE_INSPECTION_FAILED", expectedCode, productUrl: target.href, note: "The product page could not be inspected. This is a technical failure, not an out-of-stock result." }});
        return;
      }
      sendResponse({ ok: true, lookup: {
        status: inspection.status, expectedCode, searchResult,
        productUrl: target.href, inspection,
        note: inspection.status === "EXACT_PRODUCT_INSPECTED"
          ? "Exact product code verified. Stock wording has been captured but not classified or saved; operator review is required."
          : "The product code or stock wording could not be verified safely. Manual review is required."
      }});
    })().catch(() => sendResponse({ ok: false, error: "Gaugemaster lookup failed unexpectedly. Treat this as a technical failure, not as out of stock." }));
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

  if (message?.type === "SOM_RUN_BACHMANN_LOOKUP") {
    (async () => {
      const sku = typeof message.sku === "string" ? message.sku.trim() : "";
      if (!sku || sku.length > 100 || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sku)) {
        sendResponse({ ok:false,error:"Enter a valid Bachmann product SKU." }); return;
      }
      const searchUrl = new URL("https://www.bachmann.co.uk/site/search");
      searchUrl.searchParams.set("q", sku);
      const targetSearchUrl = searchUrl.href;
      let tabId = Number.isInteger(message.reuseTabId) ? message.reuseTabId : null;
      const ids = await getManagedTabs();
      if (tabId !== null && !ids.includes(tabId)) {
        sendResponse({ok:false,error:"The requested reuse tab is not managed by Sold Out Manager."}); return;
      }
      if (tabId === null) {
        const tab = await chrome.tabs.create({url:targetSearchUrl,active:true});
        if (!Number.isInteger(tab?.id)) { sendResponse({ok:false,error:"Could not open Bachmann search."}); return; }
        tabId = tab.id;
        await setManagedTabs([...ids,tabId]);
      } else {
        const tab = await chrome.tabs.get(tabId);
        if (!["www.bachmann.co.uk","bachmann.co.uk"].includes(new URL(tab.url ?? "https://www.bachmann.co.uk").hostname)) {
          sendResponse({ok:false,error:"The managed tab is not on Bachmann Europe."}); return;
        }
        await chrome.tabs.update(tabId,{url:targetSearchUrl,active:true});
      }
      const waitForTab = async (expectedUrl, timeoutMs=25000) => new Promise(resolve => {
        let settled=false;
        const finish=value=>{if(settled)return;settled=true;chrome.tabs.onUpdated.removeListener(listener);clearTimeout(timer);resolve(value);};
        const listener=(id,info)=> {
          if(id!==tabId || info.status!=="complete") return;
          chrome.tabs.get(tabId).then(tab=>finish(tab.url===expectedUrl)).catch(()=>finish(false));
        };
        chrome.tabs.onUpdated.addListener(listener);
        const timer=setTimeout(()=>finish(false),timeoutMs);
        chrome.tabs.get(tabId).then(tab=>{
          if(tab.status==="complete" && tab.url===expectedUrl) finish(true);
        }).catch(()=>finish(false));
      });
      if (!await waitForTab(targetSearchUrl)) {
        sendResponse({ok:true,tabId,lookup:{status:"PAGE_LOAD_FAILED",expectedCode:sku,searchUrl:targetSearchUrl,note:"Direct Bachmann search URL did not finish loading; no stock conclusion made."}}); return;
      }
      let search=null;
      for(let attempt=0;attempt<7;attempt+=1){
        search=await new Promise(resolve=>chrome.tabs.sendMessage(tabId,{type:"SOM_BACHMANN_RESOLVE_SEARCH",sku},response=>resolve(chrome.runtime.lastError?null:response)));
        if(search && search.status!=="NO_EXACT_MATCH") break;
        if(attempt<6) await new Promise(resolve=>setTimeout(resolve,900));
      }
      if (!search || search.status!=="EXACT_MATCH" || search.matches?.length!==1) {
        sendResponse({ok:true,tabId,lookup:{status:search?.status??"PAGE_UNAVAILABLE",expectedCode:sku,searchUrl:targetSearchUrl,searchResult:search,note:"No unique exact Bachmann product result was found on the direct search page. No stock conclusion has been made."}}); return;
      }
      const target=new URL(search.matches[0].url);
      if(target.protocol!=="https:"||!["www.bachmann.co.uk","bachmann.co.uk"].includes(target.hostname)||!target.pathname.startsWith("/product/")) {
        sendResponse({ok:false,error:"The exact result did not resolve to an approved Bachmann product URL."});return;
      }
      await chrome.tabs.update(tabId,{url:target.href,active:true});
      const productLoaded=await waitForTab(target.href);
      if(!productLoaded) {
        sendResponse({ok:true,tabId,lookup:{status:"PAGE_LOAD_FAILED",expectedCode:sku,productUrl:target.href,note:"Bachmann product page did not finish loading; no stock conclusion made."}});return;
      }
      const inspection=await new Promise(resolve=>chrome.tabs.sendMessage(tabId,{type:"SOM_BACHMANN_READ_PRODUCT",sku},response=>resolve(chrome.runtime.lastError?null:response)));
      sendResponse({ok:true,tabId,lookup:{status:inspection?.status??"PAGE_INSPECTION_FAILED",expectedCode:sku,searchUrl:targetSearchUrl,productUrl:target.href,searchResult:search,inspection,note:inspection?.note??"Bachmann product page could not be inspected; no stock conclusion made."}});
    })().catch(()=>sendResponse({ok:false,error:"Bachmann lookup failed unexpectedly. Treat this as a technical failure, not out of stock."}));
    return true;
  }

  if (message?.type === "SOM_CLOSE_SUPPLIER_TABS_FOR_HOST") {
    (async () => {
      const host = typeof message.host === "string" ? message.host.toLowerCase() : "";
      const allowed = new Set(["www.gaugemastertrade.com","gaugemastertrade.com","www.bachmann.co.uk","bachmann.co.uk"]);
      if (!allowed.has(host)) { sendResponse({ok:false,error:"Supplier host is not approved for managed-tab cleanup."}); return; }
      const ids = await getManagedTabs();
      const matches = [];
      for (const id of ids) {
        try {
          const tab = await chrome.tabs.get(id);
          if (new URL(tab.url ?? "").hostname === host) matches.push(id);
        } catch { /* stale managed tab */ }
      }
      const failed = [];
      for (const id of matches) {
        try { await chrome.tabs.remove(id); } catch { failed.push(id); }
      }
      await setManagedTabs(ids.filter(id => !matches.includes(id) || failed.includes(id)));
      sendResponse({ok:failed.length===0,closed:matches.length-failed.length,failed});
    })().catch(() => sendResponse({ok:false,error:"Could not close managed supplier tabs."}));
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
