# Profit dashboard
Objective: `/dashboard` for administrators to analyse sales, costs and profit margins. Branch: `feat/profit-dashboard` (from `main`). Delivery: ask-on-risk, one commit per task.
Tests: `pnpm test:db` (pgTAP), `pnpm test`, `pnpm test:e2e`, `pnpm lint`, `pnpm typecheck`, `pnpm build`. Never reset the local database: it holds the user's data.

## Specs
User wording is quoted; "Decision" = answered by the user.

- **S1 Goal.** "vamos a mostrar reportes de ventas con graficas y un top 5 de ultimas ventas" and "tiene que estar enfocado en analizar costos y margenes de ganancia".
- **S2 Cost of a sale.** Every confirmed sale keeps the cost its products had at that moment; editing a cost later does not change it. Only administrators can read it. Earlier sales (Decision): "Estimar con el costo actual", marked as estimated.
- **S3 VAT.** Decisions: "Sí, el costo incluye IVA" and "con IVA 15% para todo". Prices and costs both include it; reported sales, cost and profit leave it out.
- **S4 Access.** Decision: "Solo admins".
- **S5 Period.** Today, 7 days, 30 days, this month or custom, in the store time zone, compared with the same number of days just before. Returns and voids subtract on the day they were made.
- **S6 Indicators.** Net sales, cost of goods sold, gross profit, margin % and average ticket.
- **S7 Trend.** Chart of sales, cost and profit by day or month, with the margin %.
- **S8 Latest 5 sales.** Number, date, customer, total, profit and margin.
- **S9 Profit by product.** Most profitable and lowest margin, with detail by variant.
- **S10 Margin leaks.** Discounts, returns and lines sold below cost.
- **S11 Inventory capital.** Stock at cost, potential profit and products without sales in X days.
- **Out of scope:** net profit (no expenses are recorded), margin by category, brand or supplier (no such data), shrinkage (adjustment reasons are free text).

## Tasks
- [x] **T1** Cost snapshot per sale line, with backfill (S2, S3, S4). Inline. RED (table missing) then pgTAP 405/405; 419 of 419 earlier local lines filled in.
- [x] **T2** Report functions in the database (S3-S11). Inline. RED (functions missing) then pgTAP 36/36 in `07_reports`, against hand-computed values.
- [x] **T3** Dashboard page: period, indicators, trend, latest sales (S1, S4-S8). Inline. One delegated writer. Vitest RED then 190/190.
- [x] **T4** Products, leaks and inventory modules (S9-S11). Inline. Same writer. e2e 69/69 (3.3 min).

## Log
- **L1 (user request, verbatim):** "Vamos a trabajar en el dashboard, donde vamos a mostrar reportes de ventas con graficas y un top 5 de ultimas ventas. Revisa que modulos y metricas no mas podemos agregar, tiene que estar enfocado en analizar costos y margenes de ganancia."
- **L2 (user decisions):** costs include VAT; earlier sales estimated with the current cost; the three optional modules (products, leaks, inventory) included; administrators only; plan approved with "Sí, con IVA 15% para todo".
- Design: the snapshot is a separate table because sellers can read `sale_items`. A trigger on the confirmation writes it, so `checkout_sale` stays untouched. Each line also keeps its VAT rate, so a future change of rate does not rewrite history.
- A cost of 0 means "not entered". Reports then use the current cost, marked as estimated, so entering the missing cost repairs past sales.
- Forecast: about 1,500 authored lines; the slice boundary is one task per slice.
- T1 (179 lines) native review `review-84f68823b1ab77a2` (risk, reliability): approved, 2 advisory. R3-001 (sale without an earlier draft) covered in T2. R3-002: the backfill has no automated test, only the local check.
- Report rules: average ticket and sale count ignore voided sales and returns; rankings leave out products without a cost; idle means in stock for X days and no confirmed sale in that time.
- T2 assessed medium, review not due (under_budget).
- T3/T4 went to one writer because of the context backstop; the parent checked the screens at 1440 and 390 px. `@reduxjs/toolkit` (a dependency of Recharts) is pinned to 2.16.0 in `pnpm-workspace.yaml`: 2.17.0 needs a `reselect` release pnpm still refuses as too recent. Remove the pin later.
- Final checks: pgTAP 433/433, unit 190/190, e2e 69/69, lint, typecheck and build clean. Not seen on screen: idle products with rows (no such local data; covered in pgTAP) and dark mode.
- Slices: T1, T2, T3 and T4, one commit each. The cloud database has not been touched: the two migrations must be pushed before deploying.
- Slices T2-T4 native review `review-62defa6093193e0c` (risk, reliability) and an independent verifier found the same three defects: returned variants missing from the product ranking, restocked goods counted as idle, and rejected ranges not announced. RED seen for each, corrected in 82032fa, validated and approved.
- Minor points of the verifier fixed afterwards: "Sin costo" on lines already returned (RED seen), "Cobrado con IVA", the comparison and estimate texts, and the ranking e2e (R3-004), which now compares the page with the database instead of assuming positions. Final: pgTAP 437/437, unit 191/191, dashboard e2e 6/6 twice in a row, lint, typecheck and build clean.
