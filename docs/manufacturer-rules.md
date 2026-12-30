# Initial manufacturer rules

This registry contains the ten manufacturers agreed for the initial pilot scope. Its pilot order reflects the sequence in the project scope notes; it is not a replacement for the complete supplier priority sheet.

## Safety and interpretation

- Exact product-code matching is mandatory.
- A failed, ambiguous or inconclusive supplier check is not evidence of unavailability.
- Supplier order is sequential; stop at the first confirmed available supplier.
- `When it's gone, it's gone` manufacturers have no fallback supplier and recommend unavailable/NLA rather than automatic archiving.
- Scalextric stock-list quantity above zero is in stock. Zero or an absent code triggers its website check; confirmed website availability requires Warren's additional review.
- Rapido portal quantity of five or fewer is treated as unavailable.
- Brand SKU prefixes are normalised only for supplier-facing codes: DAP- and RAP- are removed; a duplicated LHT- is collapsed to one retained LHT-; and the first ACC- is removed from ACC-ACC… codes, leaving the ACC product code. The canonical Shopify SKU is never changed.
- Dapol is included as a manufacturer rule: check Gaugemaster, then the latest optional Dapol CSV stock list; #D indicates discontinued.
- Scenecraft special code families SCE-42-, SCE-44- and SCE-47- are recorded for exception handling, but are held for manual confirmation rather than silently assigned an interpretation.
- Oxford Diecast workbook columns remain to be mapped against a real upload.

Supplier URLs and unconfirmed workbook mappings are intentionally not invented. No supplier credentials are stored by this configuration.
