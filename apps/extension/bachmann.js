// Conservative Bachmann Europe page adapter. Reads visible product data only.
function normaliseCode(value) { return String(value ?? "").trim().toUpperCase(); }
function exactToken(text, code) {
  const source = String(text ?? "").toUpperCase();
  const target = normaliseCode(code);
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^A-Z0-9])" + escaped + "([^A-Z0-9]|$)").test(source);
}
function visible(el) { return Boolean(el && el.getClientRects().length); }
function findSearchInput() {
  const candidates = [...document.querySelectorAll('input:not([type="hidden"])')].filter(visible);
  return candidates.find(el => /search/i.test([el.type,el.name,el.id,el.placeholder,el.getAttribute("aria-label")].join(" "))) ??
    candidates.find(el => el.type === "text" || el.type === "search") ?? null;
}
function submitSearch(sku) {
  const input = findSearchInput();
  if (!input) return { status:"SEARCH_INPUT_NOT_FOUND", note:"Could not identify a visible Bachmann site search field." };
  const form = input.closest("form");
  // Bachmann's search icon is rendered beside the field and may sit outside
  // the form element. Walk only the field's nearby containers so autocomplete
  // product links can never be mistaken for the submit control.
  const nearby = [];
  let parent = input.parentElement;
  for (let depth = 0; parent && depth < 6; depth += 1, parent = parent.parentElement) {
    nearby.push(...parent.querySelectorAll('button,input[type="submit"],[role="button"]'));
    if (form && parent === form) break;
  }
  const button = form?.querySelector('button[type="submit"],input[type="submit"]') ??
    nearby.find(el => visible(el) && (
      /search|submit/i.test([el.getAttribute("aria-label"),el.getAttribute("title"),el.className].join(" ")) ||
      Boolean(el.querySelector("svg")) || el.tagName === "BUTTON"
    )) ??
    document.querySelector('button[aria-label*="search" i],button[title*="search" i],button[class*="search" i]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;
  if (setter) setter.call(input, sku); else input.value = sku;
  input.dispatchEvent(new Event("input",{bubbles:true}));
  input.dispatchEvent(new Event("change",{bubbles:true}));
  // Bachmann's visible search control owns the site's JavaScript submit handler.
  // Prefer its real click over requestSubmit(), which can bypass that handler on
  // some themes and leave the typed value sitting on the homepage.
  if (button) {
    button.click();
    return { status:"SEARCH_SUBMITTED", note:"Clicked the visible Bachmann magnifying-glass/search control; the background must verify navigation before inspecting results." };
  }
  if (form?.requestSubmit) {
    form.requestSubmit();
    return { status:"SEARCH_SUBMIT_TRIGGERED", note:"Submitted the Bachmann search form; the background must verify navigation before inspecting results." };
  }
  return { status:"SEARCH_SUBMIT_NOT_FOUND", note:"The SKU was entered, but no nearby Bachmann search button or form submit control could be identified. No search was claimed." };
}
function resolveSearch(sku) {
  const links = [...document.querySelectorAll("a[href]")].filter(visible);
  const matches = [];
  for (const link of links) {
    const text = [link.innerText,link.getAttribute("title"),link.href].join(" ");
    if (!exactToken(text,sku)) continue;
    let url;
    try { url = new URL(link.href,location.href); } catch { continue; }
    if (url.protocol !== "https:" || !["www.bachmann.co.uk","bachmann.co.uk"].includes(url.hostname)) continue;
    if (!url.pathname.startsWith("/product/")) continue;
    if (!matches.some(item=>item.url===url.href)) matches.push({url:url.href,label:(link.innerText||link.title||url.href).trim().slice(0,220)});
  }
  return { status:matches.length===1?"EXACT_MATCH":matches.length>1?"AMBIGUOUS_MATCH":"NO_EXACT_MATCH",matches };
}
function readProduct(sku) {
  const body = (document.body?.innerText ?? "").replace(/\\r/g,"");
  const lines = body.split(/\\n/).map(line => line.trim()).filter(Boolean);
  const readLabel = label => {
    const escaped = label.replace(/[.*+?^${}()|[\\]\\\\]/g,"\\\\$&");
    const pattern = new RegExp("^" + escaped + "\\s*:?\\s*", "i");
    const index = lines.findIndex(line => pattern.test(line));
    if (index < 0) return "";
    const sameLine = lines[index].replace(pattern, "").trim();
    return sameLine || lines[index + 1] || "";
  };
  const code = readLabel("SKU");
  const stock = readLabel("Stock Availability") || readLabel("Stock");
  const eta = readLabel("ETA");
  const exactCodeVerified = Boolean(code) && normaliseCode(code)===normaliseCode(sku);
  const status = exactCodeVerified && stock && eta ? "EXACT_PRODUCT_INSPECTED" : "PRODUCT_INSPECTION_AMBIGUOUS";
  return { status,expectedCode:sku,codeCandidates:code?[code]:[],exactCodeVerified,stockAvailability:stock,eta,productName:document.querySelector("h1")?.innerText?.trim() ?? document.title,url:location.href,note:status==="EXACT_PRODUCT_INSPECTED"?"Exact SKU, stock availability and ETA captured.":"Could not verify the exact SKU and both stock fields; manual review required." };
}
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  if(message?.type==="SOM_BACHMANN_SUBMIT_SEARCH"){sendResponse(submitSearch(message.sku));return false;}
  if(message?.type==="SOM_BACHMANN_RESOLVE_SEARCH"){sendResponse(resolveSearch(message.sku));return false;}
  if(message?.type==="SOM_BACHMANN_READ_PRODUCT"){sendResponse(readProduct(message.sku));return false;}
  return false;
});
