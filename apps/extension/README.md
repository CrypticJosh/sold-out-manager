# Sold Out Manager Connector

Manifest V3 extension for Chrome and Opera-compatible Chromium browsers.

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
- Operator-triggered, read-only inspection of a managed Gaugemaster Trade page for structured product details, possible product codes and visible stock wording. This is diagnostic assistance only; it does not decide availability or submit evidence.
- Supplier evidence must be explicitly confirmed against the exact Shopify SKU before it can advance the ordered supplier workflow. New evidence starts as ambiguous until the operator classifies the observed result.

Supplier URLs must be complete HTTPS URLs. The extension does not guess supplier URLs, store credentials, or bypass supplier access controls. Gaugemaster inspection reads the visible page only when the operator requests it; detected codes and stock wording must be verified manually.
