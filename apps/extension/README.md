# Sold Out Manager Connector


## Version 0.7.0

- Adds a read-only Bachmann Europe adapter for Scenecraft and other configured Bachmann brands.
- Uses the signed-in browser session, submits the supplier SKU through the visible site search, opens only one exact product-code result, then verifies the SKU again on the product page.
- Captures both Stock Availability and ETA. The web app applies the agreed Scenecraft rule: In stock = available; Out of stock + ETA Arrived = discontinued; Out of stock + any other non-empty ETA = preorder.
- Missing fields, unrecognised wording, ambiguous results and technical failures remain manual review; the connector never guesses an unavailable result.
- Batch evidence is saved against the canonical Shopify SKU and progress is checkpointed after each product.


## Version 0.6.6

- Gaugemaster Kato product-page verification recognises the supplier's internal `K`-prefixed SKU (for example `K10-008A`) as the manufacturer-facing code (`10-008A`) only when the page identifies the product as Kato. The detected supplier SKU is still retained for evidence; unrelated products do not receive this equivalence.
- Stock wording remains captured verbatim and requires operator interpretation and explicit evidence saving.


Manifest V3 extension for Chrome and Opera-compatible Chromium browsers.


## Versioning policy

The extension uses semantic versioning in `manifest.json`:

- **Patch digit** (for example, `0.6.1` to `0.6.2`): every minor fix, bug fix, small improvement, or maintenance change that alters extension code or shipped behaviour.
- **Minor digit** (for example, `0.6.1` to `0.7.0`): a new backwards-compatible capability or meaningful feature.
- **Major digit** (for example, `0.6.1` to `1.0.0`): a breaking change or first stable release.

Every extension code change must bump the version before merge. Keep the version returned by the background connector handshake in sync with `manifest.json`. The web app has its own independent version and is not bumped for extension-only changes.

## Install / reload

1. Open the browser's extensions page.
2. Enable Developer mode.
3. Choose **Load unpacked** and select this directory.
4. Reload the extension after updating its files.
5. Open the Sold Out Manager web app.

## Current capabilities

- Restricted handshake with the Sold Out Manager web app.
- Open a supplier URL supplied by the operator in a new active browser tab.
- Search Gaugemaster Trade using the configured supplier-facing product code (for example, KAT-23-164 is searched as 23-164); the canonical Shopify SKU remains unchanged and the result tab is tracked under operator control.
- Activate or close only tabs opened and tracked by this extension during the current browser session.
- Managed tab IDs are held in `chrome.storage.session` and are cleared when the browser session ends.
- Exact-match Gaugemaster lookup: inspect visible search-result links for the complete supplier code, proceed only when exactly one result matches, open that product in the managed tab, then verify the product code on the product page and capture visible stock wording. No fuzzy/title-only result is followed.
- The lookup returns manual-review states for no match, multiple matches, code mismatch, unclear stock wording, page-load failure or inspection failure. Technical failures are never treated as out of stock.
- Stock wording is captured as evidence only; the extension does not classify availability or submit/save supplier evidence. The operator must review the product page and explicitly confirm the exact code and stock interpretation in the app.
- Supplier evidence must be explicitly confirmed against the exact Shopify SKU before it can advance the ordered supplier workflow. New evidence starts as ambiguous until the operator classifies the observed result.

Supplier URLs must be complete HTTPS URLs. The extension does not guess supplier URLs, store credentials, or bypass supplier access controls. Gaugemaster inspection reads the visible page only when the operator requests it; detected codes and stock wording must be verified manually.


## Version 0.6.5

- Fixes over-escaped URL-validation regular expressions in the Gaugemaster content script. The malformed literals prevented the script from parsing, so the extension could report PAGE_UNAVAILABLE even when the supplier page contained an exact product result.
- Supports the Magento/Hyvä product-card structure confirmed in the captured Gaugemaster Trade HTML: a `form.product-item` card with `a.product-item-photo` and `a.product-item-link` anchors, with the supplier code in the card's manufacturer text.
- Adds a JavaScript syntax check for extension scripts to CI.

## Version 0.6.4

- Gaugemaster result resolution is restricted to visible Magento product cards and recognised product links. Page-wide ancestors can no longer turn navigation links such as Home or Compare Products into false matches.
- Exact supplier-code token matching remains mandatory; non-product routes are excluded.

## Version 0.6.3

- Gaugemaster exact-match lookup now retries when the content script has not responded yet, as well as when Magento has not rendered product cards. This covers the race between page loading and `document_idle` content-script injection.
- Explicit outcomes such as ambiguous matches still stop retries immediately. Only one unambiguous exact match can be opened.
- Technical no-response outcomes remain manual-review states; no stock classification or evidence is saved automatically.

## Version 0.6.2

- Gaugemaster exact-match lookup retries transient empty results while Magento finishes rendering its product cards.
- The web app automatically runs exact-match resolution after opening a Gaugemaster search and opens only one unambiguous exact match.
- Ambiguous and missing matches remain manual-review outcomes; no stock classification or evidence is saved automatically.
