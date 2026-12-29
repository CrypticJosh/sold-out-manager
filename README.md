# Sold Out Manager

An internal, review-first workspace for checking sold-out product availability against supplier information and preparing controlled recommendations.

## Project structure

- `apps/web` — React + TypeScript web application.
- `apps/extension` — Chromium Manifest V3 connector for visible supplier browser sessions.
- `packages/shared` — shared product, job and supplier result types.
- `packages/product-engine` — product eligibility and recommendation logic (next milestones).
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

## Build and type-check

```bash
npm run typecheck
npm run build
```

## Browser connector

Load the unpacked `apps/extension` directory from the extensions page in Chrome or Opera GX while the web app is running locally. The initial extension only exposes a restricted connection handshake; it does not automate supplier sites yet.

## Data and safety principles

- Product recommendations are separate from supplier observations.
- Supplier check failures are never treated as confirmed unavailability.
- Exact supplier code matching is required for automatic confirmation.
- The application prepares recommendations and exports; it does not make Shopify changes.
- Supplier credentials are not stored by the application or extension.

## Deployment

The included GitHub Actions workflow builds the web app and deploys it to GitHub Pages on pushes to `main`. Enable GitHub Pages with **GitHub Actions** as the build and deployment source in repository settings.

GitHub Pages is a static host. It does not provide a server or shared job database; the initial app is a local browser workspace. Confirm that your organisation is happy to host this internal tool on GitHub Pages before using it operationally.
