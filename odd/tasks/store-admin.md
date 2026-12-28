# Store admin (Medusa-like sales and inventory)
Objective: admin app for one store's sales and inventory. Branch: `feat/store-admin` (from `develop`). Delivery: ask-on-risk, one slice per task.
Stack: Next.js 16.5.3, Supabase (local Docker via CLI), shadcn/ui, Tailwind 4. Tests: `pnpm test` (Vitest unit), `pnpm test:db` (pgTAP), `pnpm lint`, `pnpm typecheck`, `pnpm build`.

## Specs
User wording is quoted; "Decision" = answered by the user; "Assumption" = proposed by the agent and confirmed by the user.

- **S1 Architecture.** "sigue arquitectura recomendada por nextjs con proyectos supabase usando la data api, cada modulo es independiente y escala por su cuenta, los componentes compartidos van en carpeta shared. usa las mejores practicas de seguridad." Modules in `src/modules/<name>`, shared code in `src/shared`; a module is imported only through its public entry points (ESLint enforced).
- **S2 Environments.** "iniciamos con un desarrollo local con docker que luego se va a desplegar en vercel y supabase. solo ambiente local y development." Decision: stay on Next.js 16.5.3.
- **S3 Design.** "el diseno es usando component shadcn y tailwind". UI in Spanish; code and database in English (Assumption).
- **S4 Auth.** "usuarios del sistema con auth de supabase, roles de administrador y vendedor. Pantalla de Login, sin registro, al hacer bootstrap de la app se crea un usuario administrador por defecto y este puede crear a los demas usuarios." Bootstrap is an idempotent command reading credentials from env; the default admin must change the password on first login. A deactivated user loses data access immediately.
- **S5 Customers.** "nombres, identificacion, direccion, telefono (opcional), correo (opcional)". Identification is unique, no country format (Assumption). Sellers can create and edit customers (Decision).
- **S6 Products.** "producto base con una variante por defecto. producto: nombre, sku, descripcion, imagen principal (hasta 2), status. variante: sku, nombre, precio en centavos, costo, status, imagenes (hasta 2). opciones de productos: nombre (talla por ejemplo), valores (talla 31, 32, 33, etc). Si el usuario incluye opciones, el sistema creara dinamicamente las variantes y le dejara escoger si editar, agregar mas o quitar variantes." Admin only (Assumption). Cost is visible only to admins, enforced by the database (Decision). Variants with history are archived, not deleted.
- **S7 Images.** "la carga de imagenes por producto es opcional, se asigna una imagen por defecto (creala con svg)". Up to 2 per product and per variant; public read, admin-only upload (Assumption).
- **S8 POS.** "pantalla donde el vendedor/administrador podra vender a un cliente final o seleccionado del sistema, los productos creados y la variante seleccionada. Los precios de productos incluyen iva por lo que no es necesario calcularlo en la venta, solo un descuento como opcional, se guarda un borrador donde se reservan los items y una vez confirmada, se reduce la existencia." Currency USD, integer cents. Discount per item and on the total, amount or percentage, no limit for sellers (Decisions). Drafts stay reserved until cancelled by hand (Decision). Sellers see only their own sales and drafts (Decision).
- **S9 Payment.** "metodos de pago efectivo o transferencia. Por efectivo se digita cuanto se recibe y se calcula el cambio a entregar, no hay creditos."
- **S10 Receipt.** Printable from the browser, 80 mm, with sale number, not a tax document (Decision).
- **S11 Voids and partial returns.** Decision: both. Admin only; refund is what was actually paid (order discount prorated); returned units always go back to stock; refund in cash or transfer regardless of the original method (Assumptions).
- **S12 Inventory and movements.** "se registra cada movimiento de venta o ajuste de stock de los productos para tener historial/trazabilidad." Immutable ledger; on-hand and reserved never oversell, including concurrent sales. Only admins adjust stock (Decision).
- **Out of scope:** electronic invoicing, credit, cash register opening/closing, multiple warehouses, supplier purchases.

## Design (agent decisions, binding for every task)
- **D1 Conventions.** Follow `src/modules/auth` as the reference module: `types.ts`, `schemas.ts` (Zod, Spanish messages), `queries.ts` (`server-only`, returns camelCase DTOs, calls `requireUser`/`requireAdmin`), `actions.ts` (`"use server"`, re-checks the role, validates, returns `ActionResult`, ends with `revalidatePath("/", "layout")`), `components/`, `index.ts` (client-safe) and `server.ts` (queries). Pages are thin: a sync page with `<Suspense fallback={<PageSkeleton />}>` around an async content component. Reuse `ActionForm`, `TextField`, `SelectField`, `SubmitButton`, `PageHeader`, `money.ts`, `dates.ts`.
- **D2 Database.** One migration per module. RLS on every table, policies with `(select private.is_admin())` / `(select private.is_active_user())`, explicit grants only. Multi-row writes are `security definer` functions with `set search_path = ''` that call `private.require_admin()` / `private.require_user()` first; executable only by `authenticated`. Business errors are `raise exception '<snake_case_code>' using detail = '<label for the user>'`; the app maps codes to Spanish.
- **D3 Search.** `private.normalize_text(text)` (immutable: lower + strip Spanish accents) feeds generated `search_text` columns, queried with `ilike`; `src/shared/lib/search.ts` normalizes and escapes the term the same way. Lists are paginated by 20 through `?q=` and `?page=`.
- **D4 Catalog.** `products`, `product_options`, `product_option_values`, `product_variants`, `variant_option_values`, `variant_costs` (admin-only table), `product_images` (position 1..2 per product and per variant). Status enum: `active`, `inactive`, `archived`. SKUs are unique ignoring case. `save_product(payload)` saves everything atomically: variants missing from the payload are deleted, or archived when they have history; removing one with stock or reservations fails; a new variant whose SKU matches an archived one of the same product restores it. Without options there is exactly one variant; with options every variant has one value per option and combinations are unique.
- **D5 Images.** Public bucket `product-images`, 5 MB, png/jpeg/webp. The browser uploads through signed upload URLs created by an admin-only action (session cookies are httpOnly, so the browser has no session). Replaced files are removed after saving.
- **D6 Inventory.** `inventory_levels(variant_id, on_hand, reserved)` with checks `0 <= reserved <= on_hand`, created by trigger; append-only `inventory_movements` (signed quantity, resulting on_hand, type `adjustment|sale|void|return`, reason, author, source). `adjust_stock(variant, mode increase|decrease|count, quantity, reason)`. View `variant_catalog` (`security_invoker`) joins product, variant, stock and image for POS and inventory. Movements are admin-only.
- **D7 Sales.** `sales`, `sale_items`; status `draft|confirmed|cancelled|voided`; number assigned at confirmation. The browser creates the sale id, so a retried checkout cannot sell twice. `save_sale_draft(payload)`, `checkout_sale(payload, payment, expected_total)` (save + confirm in one transaction), `cancel_sale_draft`, all locking the sale first and then inventory rows ordered by variant. Percent discounts are basis points. A saved draft keeps its prices. The order discount is allocated to lines by cumulative rounding so the parts always add up.
- **D8 Returns.** `void_sale` returns the remaining units and refunds the remainder; `return_sale_items` refunds `floor(net * returned / quantity)` cumulatively, so a full return refunds exactly what was paid. Both keep the sale and write movements.

## Tasks
- [x] T1 Foundation: Supabase local, shadcn, shared layer, test runners, module boundaries (S1-S3) — inline — c713788; unit 16/16, build ok; assessed medium, review not due (under_budget)
- [x] T2 Auth: schema, login, roles, bootstrap, user management (S4) — inline — RED: pgTAP without migration; GREEN: pgTAP 17/17, e2e 7/7 — 38f382e + hardening commit
- [x] T3 Customers (S5) — worker (context backstop) — 88ced90; pgTAP 46, unit 49, e2e 9
- [x] T4 Products: options, variants, images, default SVG (S6, S7) — worker — bf3447e; pgTAP 105, unit 72, e2e 17
- [x] T5 Inventory: stock, adjustments, movement history (S12) — worker — af610ce; pgTAP 173, unit 85, e2e 23
- [x] T6 POS: draft, reservation, discounts, payment, receipt (S8-S10) — worker — b5c2cc7 (schema), 2418545 (screens); pgTAP 275, unit 100, e2e 37 incl. concurrent checkouts
- [x] T7 Voids and partial returns (S11) — worker — 22d11df (schema), a946a12 (screens), 746150f + 259251d + 09a640e (review corrections); pgTAP 385, unit 119
- [x] T8 Development environment: config and guide for Vercel + Supabase (S2) — inline — 02c6069; `docs/development-environment.md`. Not deployed: needs the user's accounts and authorization

## Log
- **L1 (original request, verbatim):**
  > Vamos a crear un clone de medusajs para administrar las ventas e inventario de una tienda.
  > Stack: nextjs 15, supabase como base de datos, auth y storage.
  > Necesitamos modulos de auth, clientes, productos, pos, inventario y movimientos
  > detalle de cada modulo:
  > auth: usuarios del sistema con auth de supabase, roles de administrador y vendedor. Pantalla de Login, sin registro, al hacer bootstrap de la app se crea un usuario administrador por defecto y este puede crear a los demas usuarios.
  > clientes: nombres, identificacion, direccion, telefono (opcional), correo (opcional)
  > productos: producto base con una variante por defecto. producto: nombre, sku, descripcion, imagen principal (hasta 2), status. variante: sku, nombre, precio en centavos, costo, status, imagenes (hasta 2). opciones de productos: nombre (talla por ejemplo), valores (talla 31, 32, 33, etc). Si el usuario incluye opciones, el sistema creara dinamicamente las variantes y le dejara escoger si editar, agregar mas o quitar variantes.
  > pos: pantalla donde el vendedor/administrador podra vender a un cliente final o seleccionado del sistema, los productos creados y la variante seleccionada. Los precios de productos incluyen iva por lo que no es necesario calcularlo en la venta, solo un descuento como opcional, se guarda un borrador donde se reservan los items y una vez confirmada, se reduce la existencia. metodos de pago efectivo o transferencia. Por efectivo se digita cuanto se recibe y se calcula el cambio a entregar, no hay creditos.
  > inventario y movimientos: se registra cada movimiento de venta o ajuste de stock de los productos para tener historial/trazabilidad.
  >
  > arquitectura: sigue arquitectura recomendada por nextjs con proyectos supabase usando la data api, cada modulo es independiente y escala por su cuenta, los componentes compartidos van en carpeta shared. usa las mejores practicas de seguridad. iniciamos con un desarrollo local con docker que luego se va a desplegar en vercel y supabase. solo ambiente local y development.
  >
  > consulta por dudas antes de armar el plan.
- **L2 (plan approval, verbatim):** "Agrega al plan que el diseno es usando component shadcn y tailwind. ademas la carga de imagenes por producto es opcional, se asigna una imagen por defecto (creala con svg). supuestos: 1. solo admin 2. si 3. si 4. si 5. si 6. si"
- Forecast: well over 400 authored lines; slice boundary = one task per slice. Publishing strategy is asked only when the user wants to push or open PRs.
- Environment policy blocks agent access to dotenv files: the variables are documented in README and the user creates the file. Agent checks export the values from `supabase status` in the shell.
- Next 16 convention: session reads sit in a `<Suspense>` inside each page (not in the shared layout), otherwise sibling navigations block.
- T2 native review (`review-cf838476daac0c17`, lenses risk + reliability): approved, 8 advisory findings. Fixed: R3-001 (e2e for edit and reset), R3-002 (clear message), R3-003, R3-004, R3-005, R3-006, R3-007. R1-001 (sign-in rate limit shared by the server IP) goes to T8.
- T3: first worker run stalled on a Supabase CLI command with stdin open; relaunched with `</dev/null` and timeouts. All later CLI calls do the same.
- T4/T5 seam: `save_product` removes variants through `private.remove_variant(uuid)` (delete, or archive when a foreign key still references it). T5 replaces that function to also reject variants with stock or reservations.
- T4 review by the parent: added a version check (`product_changed`, RED seen in pgTAP) so two administrators cannot overwrite each other, and made `useIsMobile` hydration-safe.
- T4 native review (`review-81497f133d704c8b`): approved, 4 advisory. Fixed in T5's commit: R1-001/R3-001 (missing version, RED seen). Pending, not blocking: R3-002 (orphan uploads when a form is abandoned), R3-003 (unit tests for the editor draft).
- The user already has real products in the local database: never reset it nor delete rows the session did not create.
- T5/T6 seam: `inventory_movements` has no link to its sale yet; T6 adds `sale_id` and extends `private.move_stock`. T6 also covers concurrent sales, which pgTAP cannot.
- T5 native review (`review-b3bab0e8cdc046e4`): approved, 5 advisory. The version fix edited an applied migration on purpose: the only existing database got the function by hand. R4-002 (a retried stock adjustment can apply twice) goes to T7. Pending: R3-002 (backfill of old variants not covered by a test).
- T6 parent review: the printed page now measures the ticket (`@page` cannot be `80mm auto`), proven on the PDF.
- T6 was committed once and then split, contents identical, because it exceeded the native review budget: b5c2cc7 (schema) and 2418545 (screens). `backup/store-admin-t6` keeps the original commit.
- T6 native reviews: schema `review-c36546d1053e87d5` approved; screens `review-85d890b06b405f11` found a real defect (after a lost answer, an edited cart was reported as the sale already made, so the additions went uncharged). Corrected with RED/GREEN, validated and approved.
- T7 native reviews: schema `review-50959e56e922d0c8` found the same defect in stock adjustments, corrected and approved; screens `review-5c6a2a9ad4fff989` approved; the same rule was then applied to returns, `review-d6ad78ab04ab2175` approved. T8 login `review-87f66d777fd7631f` approved.
- `supabase db diff` reports no difference between the migrations from scratch and the local database.
- Open, not blocking: orphan images when a product form is abandoned; unit tests for the product editor draft; no backfill test for `inventory_levels`; closing and reopening a dialog after a lost answer starts a new request.
- Final verification on the last commit: e2e 50/50, unit 119/119, pgTAP 385/385, lint, typecheck and build clean. Next step for the user: clean the local test data and decide whether to publish.
