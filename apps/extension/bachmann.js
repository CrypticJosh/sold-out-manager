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
  const button = form?.querySelector('button[type="submit"],input[type="submit"],button:not([type])') ??
    document.querySelector('button[aria-label*="search" i],button[class*="search" i]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;
  if (setter) setter.call(input, sku); else input.value = sku;
  input.dispatchEvent(new Event("input",{bubbles:true}));
  input.dispatchEvent(new Event("change",{bubbles:true}));
  // Bachmann's visible search control owns the site's JavaScript submit handler.
  // Prefer its real click over requestSubmit(), which can bypass that handler on
  // some themes and leave the typed value sitting on the homepage.
  if (button) {
    button.click();
  } else if (form?.requestSubmit) {
    form.requestSubmit();
  } else {
    input.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",code:"Enter",keyCode:13,which:13,bubbles:true}));
    input.dispatchEvent(new KeyboardEvent("keyup",{key:"Enter",code:"Enter",keyCode:13,which:13,bubbles:true}));
    return { status:"SEARCH_SUBMIT_TRIGGERED", note:"Triggered Enter on the visible Bachmann search field; waiting for the results page." };
  }
  return { status:"SEARCH_SUBMITTED", note:"Activated the Bachmann search control for the exact supplier code." };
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
  const body = (document.body?.innerText ?? "").replace(/\r/g,"");
  const skuMatch = body.match(/(?:^|\n)\s*SKU\s*:\s*([A-Z0-9][A-Z0-9._/-]*)/im);
  const code = skuMatch?.[1]?.trim() ?? "";
  const stockMatch = body.match(/Stock\s*Availability\s*:\s*([^\n]+)/i) ?? body.match(/(?:^|\n)\s*Stock\s*:\s*([^\n]+)/i);
  const etaMatch = body.match(/(?:^|\n)\s*ETA\s*:\s*([^\n]+)/i);
  const stock = stockMatch?.[1]?.trim() ?? "";
  const eta = etaMatch?.[1]?.trim() ?? "";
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
