"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/shared/components/page-header";
import { formatCents } from "@/shared/lib/money";
import { uuidv4 } from "@/shared/lib/uuid";
import { Button } from "@/shared/ui/button";
import { checkout, refreshCart, saveDraft, type SaleResult } from "../actions";
import type { PaymentInput, SaleInput } from "../schemas";
import { calculateTotals, discountToText, parseDiscount } from "../totals";
import type { CartVariant, ConfirmedSale, Draft, SaleCustomer } from "../types";
import { CartLines, lineProblem, type CartLine } from "./cart-lines";
import { CustomerPicker } from "./customer-picker";
import { DiscountInput, type DiscountDraft } from "./discount-input";
import { PaymentDialog } from "./payment-dialog";
import { ProductSearch } from "./product-search";

const NO_DISCOUNT: DiscountDraft = { type: "amount", text: "" };
const NO_ANSWER =
  "No hubo respuesta del servidor. Tu carrito sigue aquí: reintenta, la venta no se registrará dos veces.";
/** The cart is out of date after these. */
const STALE_CART = ["total_changed", "insufficient_stock", "variant_unavailable"];

type Cart = {
  /** Null until the first try; kept for retries so the sale cannot be duplicated. */
  saleId: string | null;
  customer: SaleCustomer | null;
  lines: CartLine[];
  discount: DiscountDraft;
};

type Refusal = Extract<SaleResult<never>, { ok: false }>;

const emptyCart = (): Cart => ({ saleId: null, customer: null, lines: [], discount: NO_DISCOUNT });

const toDiscountDraft = (discount: Draft["discount"]): DiscountDraft =>
  discount ? { type: discount.type, text: discountToText(discount) } : NO_DISCOUNT;

const cartOf = (draft: Draft | null): Cart =>
  draft
    ? {
        saleId: draft.id,
        customer: draft.customer,
        discount: toDiscountDraft(draft.discount),
        lines: draft.lines.map((line) => ({ ...line, discount: toDiscountDraft(line.discount) })),
      }
    : emptyCart();

/** `draftId` is the draft asked for in the URL, `draft` what could be read of it. */
export function Pos({ draftId, draft }: { draftId: string | null; draft: Draft | null }) {
  const router = useRouter();
  const [cart, setCart] = useState(() => cartOf(draft));
  const [version, setVersion] = useState(draft?.version);
  const [missingDraft] = useState(Boolean(draftId) && !draft);
  const [completed, setCompleted] = useState<ConfirmedSale | null>(null);
  const [paying, setPaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The cart was sold in a try whose answer got lost, and has changed since. */
  const [alreadySold, setAlreadySold] = useState(false);
  /** The last try got no answer: only repeating it tells whether it was sold. */
  const [unanswered, setUnanswered] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [pending, startTransition] = useTransition();
  const sold = useRef(false);

  // The draft was saved elsewhere since it was loaded here.
  if (draft && draft.version !== version && !completed) {
    setVersion(draft.version);
    setCart(cartOf(draft));
  }

  function reset() {
    setCart(emptyCart());
    setCompleted(null);
    setProblem(null);
    setAlreadySold(false);
    setUnanswered(false);
    setPaymentError(null);
    setPaying(false);
  }

  // Routes stay mounted when hidden: a finished sale must not be there on the way back.
  useLayoutEffect(() => {
    sold.current = completed !== null;
  }, [completed]);
  const leave = useEffectEvent(() => {
    setPaying(false);
    if (sold.current) reset();
  });
  useLayoutEffect(() => () => leave(), []);

  async function refresh(saleId: string | null) {
    const ids = cart.lines.map((line) => line.variant.variantId);
    const variants = await refreshCart(ids, saleId);
    setCart((current) => ({
      ...current,
      lines: current.lines.map((line) => {
        const { variantId } = line.variant;
        if (!ids.includes(variantId)) return line;
        const variant = variants.find((found) => found.variantId === variantId);
        return { ...line, variant: variant ?? { ...line.variant, sellable: false, available: 0 } };
      }),
    }));
    return variants;
  }

  // Also when the page is shown again: stock and prices may have moved.
  const refreshOnShow = useEffectEvent(() => {
    if (cart.lines.length > 0 && !completed) {
      // A failure here is not worth interrupting: saving checks everything again.
      refresh(cart.saleId).catch((error) => unstable_rethrow(error));
    }
  });
  useEffect(() => {
    const timer = window.setTimeout(() => refreshOnShow());
    return () => window.clearTimeout(timer);
  }, []);

  const parsed = cart.lines.map((line) => parseDiscount(line.discount.type, line.discount.text));
  const orderDiscount = parseDiscount(cart.discount.type, cart.discount.text);
  const totals = calculateTotals(
    cart.lines.map((line, i) => ({
      unitPriceCents: line.variant.priceCents,
      quantity: line.quantity,
      discount: parsed[i].discount,
    })),
    orderDiscount.discount,
  );
  const orderDiscountInvalid = orderDiscount.invalid || totals.invalidOrderDiscount;
  const ready =
    cart.lines.length > 0 &&
    totals.valid &&
    !orderDiscount.invalid &&
    !parsed.some((discount) => discount.invalid) &&
    // The lost sale itself may have taken the units; the database has the last word.
    (unanswered || !cart.lines.some(lineProblem));
  const units = cart.lines.reduce((sum, line) => sum + line.quantity, 0);
  const discounts = totals.lineDiscountCents + totals.orderDiscountCents;

  function add(variant: CartVariant) {
    const inCart = cart.lines.find((line) => line.variant.variantId === variant.variantId)?.quantity ?? 0;
    if (!variant.sellable || inCart >= variant.available) {
      toast.warning(`No hay más unidades disponibles de ${variant.productName} · ${variant.variantName}.`);
    }
    setProblem(null);
    setCart((current) => {
      if (!variant.sellable) return current;
      const found = current.lines.some((line) => line.variant.variantId === variant.variantId);
      if (!found) {
        if (variant.available <= 0) return current;
        return { ...current, lines: [...current.lines, { variant, quantity: 1, discount: NO_DISCOUNT }] };
      }
      return {
        ...current,
        lines: current.lines.map((line) =>
          line.variant.variantId === variant.variantId && line.quantity < variant.available
            ? { ...line, variant, quantity: line.quantity + 1 }
            : line,
        ),
      };
    });
  }

  const payload = (saleId: string): SaleInput => ({
    id: saleId,
    customer_id: cart.customer?.id ?? null,
    discount: orderDiscount.discount,
    items: cart.lines.map((line, i) => ({
      variant_id: line.variant.variantId,
      quantity: line.quantity,
      discount: parsed[i].discount,
    })),
  });

  /** Explains a refusal and brings the cart up to date without losing it. */
  async function handleRefusal({ code, error }: Refusal, saleId: string) {
    if (STALE_CART.includes(code)) {
      setPaying(false);
      setProblem(error);
      const before = cart.lines.map((line) => line.variant);
      const after = await refresh(saleId);
      const repriced = after.flatMap((variant) => {
        const old = before.find((other) => other.variantId === variant.variantId);
        return old && old.priceCents !== variant.priceCents
          ? [`${variant.productName} · ${variant.variantName} ahora cuesta ${formatCents(variant.priceCents)}.`]
          : [];
      });
      setProblem([error, ...repriced].join(" "));
      setCatalogVersion((current) => current + 1);
    } else if (code === "sale_not_draft" || code === "sale_not_found") {
      // The cart goes on as a new sale.
      setPaying(false);
      setCart((current) => ({ ...current, saleId: null }));
      setProblem(`${error} Puedes guardar o cobrar este carrito como una venta nueva.`);
      await refresh(null);
    } else if (code === "already_confirmed") {
      // The id stays: charging this cart again must never make a second sale of it.
      setPaying(false);
      setAlreadySold(true);
      setProblem(error);
    } else if (code === "customer_not_found") {
      setPaying(false);
      setCart((current) => ({ ...current, customer: null }));
      setProblem(error);
    } else {
      setPaymentError(error);
      setProblem(error);
    }
  }

  function submit(run: (saleId: string) => Promise<void>) {
    const saleId = cart.saleId ?? uuidv4();
    setCart((current) => ({ ...current, saleId }));
    setProblem(null);
    setPaymentError(null);
    startTransition(async () => {
      try {
        await run(saleId);
        setUnanswered(false);
      } catch (error) {
        unstable_rethrow(error);
        setUnanswered(true);
        setPaymentError(NO_ANSWER);
        setProblem(NO_ANSWER);
      }
    });
  }

  function finish(sale: ConfirmedSale) {
    setPaying(false);
    setProblem(null);
    setCompleted(sale);
    setCatalogVersion((current) => current + 1);
  }

  function startOver() {
    reset();
    if (draftId) router.replace("/pos");
  }

  function handleSave() {
    submit(async (saleId) => {
      const result = await saveDraft(payload(saleId));
      if (!result.ok) return handleRefusal(result, saleId);
      if (result.data.confirmed) return finish(result.data.confirmed);
      toast.success("Borrador guardado.", { description: "Lo encuentras en Ventas." });
      setCatalogVersion((current) => current + 1);
      startOver();
    });
  }

  function handleCheckout(payment: PaymentInput) {
    const expected = totals.totalCents;
    submit(async (saleId) => {
      const result = await checkout(payload(saleId), payment, expected);
      if (!result.ok) return handleRefusal(result, saleId);
      finish(result.data);
    });
  }

  const header = <PageHeader title="Punto de venta" />;

  if (completed) {
    return (
      <>
        {header}
        <section className="mx-auto grid w-full max-w-sm gap-4 rounded-xl border p-6 text-center">
        <h2 className="text-xl font-semibold">Venta #{completed.number} registrada</h2>
        <dl className="grid gap-1">
          <dt className="text-sm text-muted-foreground">Total</dt>
          <dd className="text-2xl font-semibold tabular-nums">{formatCents(completed.totalCents)}</dd>
          {completed.changeCents !== null && (
            <>
              <dt className="mt-2 text-sm text-muted-foreground">Cambio a entregar</dt>
              <dd className="text-4xl font-bold text-primary tabular-nums">{formatCents(completed.changeCents)}</dd>
            </>
          )}
        </dl>
        <Button asChild size="lg" variant="outline">
          <Link href={`/sales/${completed.id}/receipt`} target="_blank">
            Imprimir ticket
          </Link>
        </Button>
        <Button size="lg" autoFocus onClick={startOver}>
          Nueva venta
        </Button>
      </section>
      </>
    );
  }

  return (
    <>
      {/* A column on small screens, so the totals can stick to the bottom of the whole page. */}
      <div
        // What changed while the request is on its way would be lost or left uncharged.
        inert={pending}
        className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)] lg:items-start"
      >
        {/* The title sits beside the cart, which then fits the window from the start. */}
        <div className="min-w-0">
          {header}
          {missingDraft && cart.saleId === null && cart.lines.length === 0 && (
            <p className="mb-4 rounded-lg border p-3 text-sm">
              Ese borrador no está disponible. Revisa{" "}
              <Link href="/sales" className="underline">
                Ventas
              </Link>{" "}
              o empieza una venta nueva.
            </p>
          )}
          {problem && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
            >
              <p>{problem}</p>
              {alreadySold && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/sales/${cart.saleId}`}>Ver la venta</Link>
                  </Button>
                  <Button size="sm" onClick={startOver}>
                    Empezar una venta nueva
                  </Button>
                </div>
              )}
            </div>
          )}
          <ProductSearch
            saleId={cart.saleId}
            version={catalogVersion}
            onAdd={add}
          />
        </div>
        <div className="contents lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col lg:gap-3">
          <div className="grid content-start gap-3 lg:min-h-0 lg:overflow-y-auto">
            <CustomerPicker
              customer={cart.customer}
              onChange={(customer) => setCart((current) => ({ ...current, customer }))}
            />
            <CartLines
              lines={cart.lines.map((line, i) => ({
                ...line,
                totalCents: totals.lines[i].totalCents,
                invalidDiscount: parsed[i].invalid || totals.lines[i].invalidDiscount,
              }))}
              onChange={(variantId, change) =>
                setCart((current) => ({
                  ...current,
                  lines: current.lines.map((line) =>
                    line.variant.variantId === variantId ? { ...line, ...change } : line,
                  ),
                }))
              }
              onRemove={(variantId) =>
                setCart((current) => ({
                  ...current,
                  lines: current.lines.filter((line) => line.variant.variantId !== variantId),
                }))
              }
            />
            {cart.lines.length > 0 && (
              <div className="rounded-lg border p-3">
                <DiscountInput
                  label="Descuento de la venta"
                  caption="Descuento de la venta"
                  value={cart.discount}
                  onChange={(discount) => setCart((current) => ({ ...current, discount }))}
                  invalid={orderDiscountInvalid}
                />
                {orderDiscountInvalid && (
                  <p className="mt-1 text-xs text-destructive">El descuento no puede superar el subtotal.</p>
                )}
              </div>
            )}
          </div>
          <section
            aria-label="Totales"
            className="sticky bottom-0 z-10 -mx-4 grid gap-2 border-t bg-background p-4 lg:static lg:mx-0 lg:rounded-lg lg:border"
          >
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 text-sm tabular-nums">
              <dt className="text-muted-foreground">
                Antes de descuentos{units > 0 && ` · ${units} ${units === 1 ? "unidad" : "unidades"}`}
              </dt>
              <dd className="text-right">{formatCents(totals.subtotalCents + totals.lineDiscountCents)}</dd>
              <dt className="text-muted-foreground">Descuentos</dt>
              <dd className="text-right">{discounts > 0 ? `−${formatCents(discounts)}` : formatCents(0)}</dd>
              <dt className="self-center text-lg font-semibold">Total</dt>
              <dd className="text-right text-2xl font-semibold">{formatCents(totals.totalCents)}</dd>
            </dl>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="lg" className="h-11" disabled={!ready || pending} onClick={handleSave}>
                Guardar borrador
              </Button>
              <Button size="lg" className="h-11" disabled={!ready || pending} onClick={() => setPaying(true)}>
                Cobrar
              </Button>
            </div>
          </section>
        </div>
      </div>
      <PaymentDialog
        open={paying}
        onClose={() => {
          setPaying(false);
          setPaymentError(null);
        }}
        totalCents={totals.totalCents}
        pending={pending}
        error={paymentError}
        onConfirm={handleCheckout}
      />
    </>
  );
}
