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
function exactCodeInText(value, expected, options = {}) {
  const text = String(value ?? "").toUpperCase();
  const aliases = supplierCodeAliases(expected);
  // Kato search cards can show the Gaugemaster-internal SKU (K + maker code)
  // rather than the unprefixed maker code. Accept it only when the card itself
  // identifies Kato, matching the product-page verification rule.
  if (options.katoProduct === true) {
    const code = normaliseCode(expected);
    // Gaugemaster product pages expose Kato spare SKUs in the form
    // K800-<suffix>, while the same page may label the part number
    // SPARE <suffix>. Accept both exact, documented representations.
    aliases.push("K" + code);
    if (code.startsWith("800-")) aliases.push("KSPARE " + code.slice(4));
  }
  return [...new Set(aliases)].some(code => {
    const index = text.indexOf(code);
    if (index < 0) return false;
    const before = index === 0 ? "" : text[index - 1];
    const after = text[index + code.length] ?? "";
    return (!before || !/[A-Z0-9]/.test(before)) && (!after || !/[A-Z0-9]/.test(after));
  });
}
function exactCodeCandidateMatches(candidate, expected, options = {}) {
  const normalised = normaliseCode(candidate);
  if (supplierCodeAliases(expected).includes(normalised)) return true;
  // Gaugemaster's Kato product pages use an internal SKU with a leading "K"
  // (for example K10-008A), while the manufacturer-facing code is 10-008A.
  // Accept that one-character prefix only when the page itself identifies
  // the product as Kato; do not apply it as a general fuzzy SKU rule.
  if (options.katoProduct !== true) return false;
  const code = normaliseCode(expected);
  return normalised === "K" + code ||
    (code.startsWith("800-") && normalised === "KSPARE " + code.slice(4));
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
function inspectProductPage(expectedCode, manufacturerId) {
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
  const brandValues = [
    product.brand,
    product.manufacturer,
    product.brand?.name,
    product.manufacturer?.name
  ].filter(value => typeof value === "string").join(" ");
  const katoProduct = manufacturerId === "kato" || /\bkato\b/i.test([
    brandValues,
    location.pathname,
    document.querySelector('meta[property="og:brand"]')?.getAttribute("content") ?? ""
  ].join(" "));
  const exactCodeVerified = codeCandidates.some(value =>
    exactCodeCandidateMatches(value, expected, { katoProduct })
  );
  const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers;
  const structuredAvailability = offer?.availability ?? meta('meta[property="product:availability"]');
  const stockNodes = Array.from(document.querySelectorAll('[class*="stock" i],[id*="stock" i],[class*="avail" i],[id*="avail" i],[itemprop="availability"]'))
    .filter(el => el.getClientRects().length && (el.innerText ?? el.textContent ?? "").trim())
    .slice(0, 16).map(el => (el.innerText ?? el.textContent ?? "").replace(/\\s+/g, " ").trim()).filter(Boolean);
  // Some templates render the stock badge without a stock/availability class.
  // Capture a recognised visible status phrase only after SKU verification.
  const availabilityPhrase = bodyText.match(/\\b(?:in stock|out of stock|sold out|available to order|available now|pre[ -]?order|back[ -]?order|temporarily unavailable|currently unavailable|not in stock)\\b/i)?.[0] ?? "";
  const wording = [...new Set([String(structuredAvailability ?? ""), ...stockNodes, availabilityPhrase])].filter(Boolean).join(" | ").slice(0, 700);
  return {
    pageTitle: document.title, url: location.href,
    productName: String(product.name ?? meta('meta[property="og:title"]') ?? document.querySelector("h1")?.textContent ?? "").trim().slice(0, 240),
    expectedCode: String(expectedCode ?? ""), codeCandidates,
    exactCodeVerified, matchedByKatoSkuPrefix: katoProduct && codeCandidates.some(value =>
      exactCodeCandidateMatches(value, expected, { katoProduct }) && !supplierCodeAliases(expected).includes(normaliseCode(value))
    ), structuredProductFound: structured.length > 0,
    availabilityText: wording,
    status: !exactCodeVerified ? "CODE_MISMATCH" : !wording ? "STOCK_UNCLEAR" : "EXACT_PRODUCT_INSPECTED",
    note: "Supplier wording is captured verbatim. The operator must interpret availability and explicitly save evidence."
  };
}
function resolveExactSearchResult(expectedCode, manufacturerId) {
  const matches = new Map();
  const allowedHosts = new Set(["www.gaugemastertrade.com", "gaugemastertrade.com"]);
  const productLinkSelector = [
    "a.product-item-link",
    "a.product-item-photo",
    "a.product.photo",
    ".product-item-info > a[href]"
  ].join(",");
  const cardSelector = [
    ".product-item",
    ".product-item-info",
    ".products-grid li.item",
    ".products-list li.item",
    "li.item.product",
    "[data-product-sku]"
  ].join(",");
  const addProductLink = (anchor, cardText) => {
    if (!anchor?.href || anchor.getClientRects().length === 0) return;
    let url;
    try { url = new URL(anchor.href); } catch { return; }
    if (url.protocol !== "https:" || !allowedHosts.has(url.hostname)) return;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    // Never treat navigation, category, compare, account or search links as
    // products, even when a broad page container happens to contain the SKU.
    if (path === "/" || /\/(?:catalogsearch|catalog|compare|wishlist|customer|checkout|sales|contact|about)(?:\/|$)/i.test(path)) return;
    if (!/\.html$/i.test(path) && !/\/product\//i.test(path)) return;
    url.hash = "";
    matches.set(url.href, {
      url: url.href,
      label: String(anchor.innerText || anchor.getAttribute("title") || cardText || "")
        .replace(/\s+/g, " ").trim().slice(0, 220)
    });
  };

  // Only inspect Magento product-card elements. The previous ancestor walk
  // could climb into a page-wide wrapper containing the SKU and then collect
  // every visible navigation link (Home, Compare Products, category links).
  // That produced false AMBIGUOUS_MATCH outcomes unrelated to products.
  // Inspect every currently rendered, visible product card on the search
  // results page. Do not paginate or follow unrelated links. This avoids
  // missing an exact product merely because it appears below the first 10
  // cards, while retaining strict code verification and ambiguity handling.
  const cards = Array.from(new Set(document.querySelectorAll(cardSelector)))
    .filter(card => card.getClientRects().length > 0);
  for (const card of cards) {
    if (card.getClientRects().length === 0) continue;
    const cardText = [
      card.innerText,
      card.getAttribute("data-product-sku"),
      card.getAttribute("data-sku")
    ].join(" ");
    const explicitSku = normaliseCode(card.getAttribute("data-product-sku") || card.getAttribute("data-sku"));
    // The batch knows the manufacturer. Do not depend on Gaugemaster including
    // the brand name in a result card before accepting Kato's documented K SKU.
    const katoProduct = manufacturerId === "kato" || /\bkato\b/i.test(cardText);
    if (!exactCodeInText(cardText, expectedCode, { katoProduct }) &&
        !exactCodeCandidateMatches(explicitSku, expectedCode, { katoProduct })) continue;
    for (const link of card.querySelectorAll(productLinkSelector)) {
      addProductLink(link, cardText);
    }
  }

  const found = [...matches.values()];
  return {
    expectedCode: String(expectedCode ?? ""),
    status: found.length === 1 ? "EXACT_MATCH" : found.length === 0 ? "NO_EXACT_MATCH" : "AMBIGUOUS_MATCH",
    matches: found.slice(0, 8),
    scannedResults: cards.length,
    resultLimit: null,
    note: "All currently rendered visible Magento product cards are checked; pagination is not followed. Navigation, category, comparison and search links are excluded; the exact supplier code must appear in the matching product card or its explicit SKU attribute. No exact match in the rendered results is returned as NO_EXACT_MATCH."
  };
}
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SOM_GAUGEMASTER_READ_PAGE") {
    sendResponse(inspectProductPage(message.expectedCode, message.manufacturerId));
    return false;
  }
  if (message?.type === "SOM_GAUGEMASTER_RESOLVE_SEARCH") {
    sendResponse(resolveExactSearchResult(message.expectedCode, message.manufacturerId));
    return false;
  }
  return false;
});
