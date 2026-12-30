// Conservative, read-only Gaugemaster page adapter.
// It never classifies stock or submits evidence. Exact-match resolution only
// returns a product URL when one unambiguous result can be proven from visible DOM.
function normaliseCode(value) {
  return String(value ?? "").trim().toUpperCase();
}
// Gaugemaster labels Kato spare parts as "SPARE <code>", while Shopify
// commonly carries the equivalent "800-<code>" SKU. This is an explicit,
// manufacturer-specific equivalence, not fuzzy or title-based matching.
function supplierCodeAliases(expected) {
  const code = normaliseCode(expected);
  const aliases = [code];
  if (/^800-[A-Z0-9][A-Z0-9._/-]*$/.test(code)) {
    aliases.push("SPARE " + code.slice(4));
  }
  return [...new Set(aliases)];
}
function exactCodeInText(value, expected) {
  const text = String(value ?? "").toUpperCase();
  return supplierCodeAliases(expected).some(code => {
    const index = text.indexOf(code);
    if (index < 0) return false;
    const before = index === 0 ? "" : text[index - 1];
    const after = text[index + code.length] ?? "";
    return (!before || !/[A-Z0-9]/.test(before)) && (!after || !/[A-Z0-9]/.test(after));
  });
}
function exactCodeCandidateMatches(candidate, expected) {
  return supplierCodeAliases(expected).includes(normaliseCode(candidate));
}
function collectStructuredProducts() {
  const products = [];
  for (const node of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(node.textContent ?? "null");
      const visit = value => {
        if (!value || typeof value !== "object") return;
        if (Array.isArray(value)) return value.forEach(visit);
        const type = value["@type"];
        if ((Array.isArray(type) ? type : [type]).some(item => String(item ?? "").toLowerCase() === "product")) products.push(value);
        Object.values(value).forEach(visit);
      };
      visit(parsed);
    } catch { /* Ignore invalid or unrelated structured data. */ }
  }
  return products;
}
function inspectProductPage(expectedCode) {
  const structured = collectStructuredProducts();
  const product = structured[0] ?? {};
  const meta = selector => document.querySelector(selector)?.getAttribute("content")?.trim() ?? "";
  const candidates = [
    product.sku, product.mpn, product.productID,
    meta('meta[itemprop="sku"]'), meta('meta[property="product:retailer_item_id"]'), meta('meta[name="sku"]')
  ].filter(value => typeof value === "string" || typeof value === "number").map(String).filter(Boolean);
  const bodyText = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim();
  const labelled = bodyText.match(/(?:part\s*number|product\s*(?:code|ref(?:erence)?|number)|item\s*code|sku)\s*[:#-]?\s*([A-Z0-9][A-Z0-9._/-]{1,})/i);
  if (labelled?.[1]) candidates.push(labelled[1]);
  const codeCandidates = [...new Set(candidates.map(value => value.trim()).filter(Boolean))].slice(0, 12);
  const expected = normaliseCode(expectedCode);
  const exactCodeVerified = codeCandidates.some(value => exactCodeCandidateMatches(value, expected));
  const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers;
  const structuredAvailability = offer?.availability ?? meta('meta[property="product:availability"]');
  const stockNodes = Array.from(document.querySelectorAll('[class*="stock" i],[id*="stock" i],[class*="avail" i],[id*="avail" i]'))
    .filter(el => el.getClientRects().length && (el.innerText ?? el.textContent ?? "").trim())
    .slice(0, 12).map(el => (el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const wording = [...new Set([String(structuredAvailability ?? ""), ...stockNodes])].filter(Boolean).join(" | ").slice(0, 700);
  return {
    pageTitle: document.title, url: location.href,
    productName: String(product.name ?? meta('meta[property="og:title"]') ?? document.querySelector("h1")?.textContent ?? "").trim().slice(0, 240),
    expectedCode: String(expectedCode ?? ""), codeCandidates,
    exactCodeVerified, structuredProductFound: structured.length > 0,
    availabilityText: wording,
    status: !exactCodeVerified ? "CODE_MISMATCH" : !wording ? "STOCK_UNCLEAR" : "EXACT_PRODUCT_INSPECTED",
    note: "Supplier wording is captured verbatim. The operator must interpret availability and explicitly save evidence."
  };
}
function resolveExactSearchResult(expectedCode) {
  const matches = new Map();
  const allowedHosts = new Set(["www.gaugemastertrade.com", "gaugemastertrade.com"]);
  const addLink = (anchor, contextText) => {
    if (!anchor?.href) return;
    let url;
    try { url = new URL(anchor.href); } catch { return; }
    // Ignore Magento navigation, account, comparison and category links. Real
    // catalogue product detail URLs use a .html suffix or an explicit product
    // route; accepting arbitrary same-domain links caused header navigation
    // items to be collected when a broad ancestor contained the searched SKU.
    const productPath = /\.html$/i.test(url.pathname)
      || /\/(?:catalog\/product\/view|product)\//i.test(url.pathname);
    if (url.protocol !== "https:" || !allowedHosts.has(url.hostname)
      || /catalogsearch\/result/i.test(url.pathname) || !productPath) return;
    if (anchor.closest("header, nav, footer, [role='navigation']")) return;
    url.hash = "";
    const label = String(anchor.innerText || anchor.getAttribute("title") || contextText || "").replace(/\s+/g, " ").trim().slice(0, 220);
    matches.set(url.href, { url: url.href, label });
  };
  // Magento commonly renders image and title links as siblings. Search a
  // bounded ancestor chain for the exact code, then collect links in that card.
  for (const anchor of document.querySelectorAll("a[href]")) {
    if (anchor.getClientRects().length === 0) continue;
    const directText = [anchor.innerText, anchor.getAttribute("title"), anchor.getAttribute("aria-label"), anchor.getAttribute("data-product-sku")].join(" ");
    if (exactCodeInText(directText, expectedCode)) {
      addLink(anchor, directText);
      continue;
    }
    let ancestor = anchor.parentElement;
    for (let depth = 0; ancestor && depth < 6; depth += 1, ancestor = ancestor.parentElement) {
      const contextText = [ancestor.innerText, ancestor.getAttribute("data-product-sku"), ancestor.getAttribute("data-sku")].join(" ");
      if (!exactCodeInText(contextText, expectedCode)) continue;
      for (const link of ancestor.querySelectorAll("a[href]")) {
        if (link.getClientRects().length) addLink(link, contextText);
      }
      break;
    }
  }
  const found = [...matches.values()];
  return {
    expectedCode: String(expectedCode ?? ""),
    status: found.length === 1 ? "EXACT_MATCH" : found.length === 0 ? "NO_EXACT_MATCH" : "AMBIGUOUS_MATCH",
    matches: found.slice(0, 8),
    note: "Visible Magento product cards are checked across image/title sibling links. Only exact supplier-code tokens or documented Kato spare-code equivalents are followed; title-only or fuzzy matching is not used."
  };
}
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SOM_GAUGEMASTER_READ_PAGE") {
    sendResponse(inspectProductPage(message.expectedCode));
    return false;
  }
  if (message?.type === "SOM_GAUGEMASTER_RESOLVE_SEARCH") {
    sendResponse(resolveExactSearchResult(message.expectedCode));
    return false;
  }
  return false;
});
