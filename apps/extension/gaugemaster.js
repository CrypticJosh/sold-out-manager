// Read-only, operator-initiated inspection of the currently visible Gaugemaster Trade page.
function collectGaugemasterPage() {
  const text = (document.body?.innerText ?? "").replace(/\\s+/g, " ").trim();
  const structured = [];
  for (const node of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(node.textContent ?? "null");
      const visit = value => {
        if (!value || typeof value !== "object") return;
        if (Array.isArray(value)) return value.forEach(visit);
        if (String(value["@type"] ?? "").toLowerCase().includes("product")) structured.push(value);
        Object.values(value).forEach(visit);
      };
      visit(parsed);
    } catch { /* Ignore invalid or unrelated structured data. */ }
  }
  const product = structured[0] ?? {};
  const meta = selector => document.querySelector(selector)?.getAttribute("content")?.trim() ?? "";
  const codeCandidates = [
    product.sku, product.mpn, product.productID,
    meta('meta[itemprop="sku"]'), meta('meta[property="product:retailer_item_id"]'),
    meta('meta[name="sku"]')
  ].filter(value => typeof value === "string" || typeof value === "number").map(String).filter(Boolean);
  const codeLabel = text.match(/(?:product\\s*(?:code|ref(?:erence)?|number)|item\\s*code|sku)\\s*[:#-]?\\s*([A-Z0-9][A-Z0-9._/-]{1,})/i);
  if (codeLabel?.[1]) codeCandidates.push(codeLabel[1]);
  const availability = product.offers?.availability ?? product.offers?.[0]?.availability ?? meta('meta[property="product:availability"]') ?? "";
  const availabilityText = [String(availability), ...Array.from(document.querySelectorAll('[class*="stock"],[id*="stock"],[class*="avail"],[id*="avail"]')).slice(0,8).map(el => el.textContent ?? "")].join(" ").replace(/\\s+/g," ").trim().slice(0,500);
  return {
    pageTitle: document.title,
    url: location.href,
    productName: String(product.name ?? meta('meta[property="og:title"]') ?? "").slice(0,240),
    codeCandidates: [...new Set(codeCandidates)].slice(0,8),
    availabilityText,
    structuredProductFound: structured.length > 0,
    note: "Read-only page inspection. Product code and stock wording must be checked by the operator; no availability decision is made automatically."
  };
}
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SOM_GAUGEMASTER_READ_PAGE") return false;
  sendResponse(collectGaugemasterPage());
  return false;
});
