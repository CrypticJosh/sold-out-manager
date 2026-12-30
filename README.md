# Sold Out Manager

An internal, review-first workspace for checking sold-out product availability against supplier information and preparing controlled recommendations.

## Project structure

- `apps/web` — React + TypeScript web application.
- `apps/extension` — Chromium Manifest V3 connector for visible supplier browser sessions.
- `packages/shared` — shared product, job and supplier result types.
- `packages/product-engine` — reserved for expanded product rules and recommendations.
- `packages/supplier-engine` — supplier integrations and stock-list readers (later milestone).
- `packages/job-engine` — job processing and recovery (later milestone).
- `packages/export-engine` — CSV and ZIP output (later milestone).
- `config` — manufacturer and supplier rules.

## Requirements

- Node.js 20.19+ (Node 22 recommended)
- npm 10+

## Run locally

```bash
npm install
npm run dev
```

Open the local Vite URL printed in the terminal (normally `http://localhost:5173`).

## Build and type-check

```bash
npm run typecheck
npm run build
```

A GitHub Actions validation workflow runs the type-check and production build for pull requests and pushes to the feature branch.

## Current product import

The current importer accepts the agreed Shopify CSV export and requires these exact headings:

- `Vendor`
- `Tags`
- `Variant SKU`
- `Variant Inventory Policy`
- `Inventory Available: Shop`
- `Inventory Available: Station`
- `Inventory Available: Warehouse`

The export is treated as containing `custom.Availability = SOLD OUT` for this prototype, as agreed. That metafield is not re-checked or required in the file.

Eligibility and exclusions:

1. Rows with `Variant Inventory Policy = continue` are excluded.
2. SKUs ending `-PO` are excluded as pre-owned.
3. A product with the exact `bargain` tag is excluded (tag matching is case-insensitive to accommodate the export's capitalisation).
4. Remaining rows require `Variant Inventory Policy = deny`.
5. Warehouse inventory at or below zero is eligible for supplier checking when the other criteria are met. Negative Warehouse quantities are not flagged solely for being negative.
6. Blank or invalid Warehouse values, and negative or invalid Shop/Station values, go to manual review. Blank Shop/Station values are preserved and are not treated as zero.
7. Positive warehouse inventory is excluded from supplier checking.
8. Missing SKUs, duplicate SKUs, missing vendors and malformed rows go to manual review.
9. Shop and Station quantities are preserved independently. Blank values remain blank and are not treated as zero.

The product register supports filtering, searching and exporting the currently filtered rows. Imported data is saved in IndexedDB in the current browser profile, so it survives a refresh in that browser. It is not synchronised between browsers or computers. Clearing the saved import deletes the local copy.

Manufacturer-specific pilot rules are held in `apps/web/src/lib/manufacturers.ts`. The job lifecycle and checkpoints are stored locally in IndexedDB. Supplier quantity rules currently cover the Rapido five-or-fewer threshold and the Scalextric Hornby-list fallback to its website.

The app does not make Shopify changes. Live supplier checks are not yet connected.

## Browser connector

Load the unpacked `apps/extension` directory from the extensions page in Chrome or Opera GX. The extension supports the local Vite app and the GitHub Pages app, and the sidebar reports whether the handshake succeeded. The initial extension only exposes a restricted connection handshake; it does not automate supplier sites yet. The extension does not store supplier credentials.

## Data and safety principles

- Product recommendations are separate from supplier observations.
- Supplier check failures are never treated as confirmed unavailability.
- Exact supplier code matching is required for automatic confirmation.
- The application prepares recommendations and exports; it does not make Shopify changes.
- Supplier credentials are not stored by the application or extension.
- Cloudflare, CAPTCHA and other access controls will not be bypassed; blocked checks must be surfaced for manual review.

## Deployment

The included GitHub Actions workflow builds the web app and deploys it to GitHub Pages on pushes to `main`. Enable GitHub Pages with **GitHub Actions** as the build and deployment source in repository settings.

GitHub Pages is a static host. It does not provide a server or shared job database; the initial app is a local browser workspace. Confirm that your organisation is happy to host this internal tool on GitHub Pages before using it operationally.
