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

## Tasks
- [x] T1 Foundation: Supabase local, shadcn, shared layer, test runners, module boundaries (S1-S3) — inline — c713788; unit 16/16, build ok; assessed medium, review not due (under_budget)
- [x] T2 Auth: schema, login, roles, bootstrap, user management (S4) — inline — RED: pgTAP without migration; GREEN: pgTAP 17/17, e2e 5/5
- [ ] T3 Customers (S5) — inline
- [ ] T4 Products: options, variants, images, default SVG (S6, S7) — inline
- [ ] T5 Inventory: stock, adjustments, movement history (S12) — inline
- [ ] T6 POS: draft, reservation, discounts, payment, receipt (S8-S10) — inline
- [ ] T7 Voids and partial returns (S11) — inline
- [ ] T8 Development environment: config and guide for Vercel + Supabase (S2) — inline; deploying needs the user's accounts and authorization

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
