import { formatDateTime } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { discountToText, type Discount } from "../totals";
import { FINAL_CONSUMER, PAYMENT_LABELS, type SaleDetail } from "../types";

/** "10%" or "$1.50". */
export function formatDiscount(discount: Discount): string {
  return discount.type === "percent" ? `${discountToText(discount)}%` : formatCents(discount.value);
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${strong ? "text-sm font-bold" : ""}`}>
      <span>{label}</span>
      <span className="min-w-0 text-right break-all">{value}</span>
    </div>
  );
}

/** An 80 mm ticket of a confirmed or voided sale. */
export function Receipt({ sale }: { sale: SaleDetail }) {
  const payment = sale.payment!;
  return (
    <article
      aria-label="Ticket"
      className="mx-auto w-full max-w-[80mm] bg-white p-[4mm] font-mono text-xs leading-snug text-black tabular-nums"
    >
      <header className="text-center">
        <h1 className="text-base font-bold">Deportes Don Rupa</h1>
        <p>Venta #{sale.number}</p>
        <p>{formatDateTime(sale.date)}</p>
        {sale.status === "voided" && <p className="mt-1 border-2 border-black text-xl font-bold">ANULADA</p>}
      </header>
      <div className="my-2 border-y border-dashed border-black py-1 break-words">
        <p>Vendedor: {sale.sellerName}</p>
        <p>Cliente: {sale.customerName ?? FINAL_CONSUMER}</p>
        {sale.customerIdentification && <p>Identificación: {sale.customerIdentification}</p>}
      </div>
      <ul className="grid gap-1">
        {sale.items.map((item) => (
          <li key={item.id} className="break-inside-avoid">
            <p className="break-words">
              {item.productName} · {item.variantName}
            </p>
            <Row
              label={`${item.quantity} × ${formatCents(item.unitPriceCents)}`}
              value={formatCents(item.unitPriceCents * item.quantity)}
            />
            {item.discount && item.discountCents > 0 && (
              <Row label={`Descuento ${formatDiscount(item.discount)}`} value={`−${formatCents(item.discountCents)}`} />
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 break-inside-avoid border-t border-dashed border-black pt-1">
        <Row label="Subtotal" value={formatCents(sale.subtotalCents)} />
        {sale.discount && sale.discountCents > 0 && (
          <Row label={`Descuento ${formatDiscount(sale.discount)}`} value={`−${formatCents(sale.discountCents)}`} />
        )}
        <Row label="TOTAL" value={formatCents(sale.totalCents)} strong />
        <Row label="Pago" value={PAYMENT_LABELS[payment.method]} />
        {payment.receivedCents !== null && <Row label="Recibido" value={formatCents(payment.receivedCents)} />}
        {payment.changeCents !== null && <Row label="Cambio" value={formatCents(payment.changeCents)} />}
        {payment.reference && <Row label="Referencia" value={payment.reference} />}
      </div>
      {sale.returns.length > 0 && (
        <div className="mt-2 break-inside-avoid border-t border-dashed border-black pt-1">
          <Row label="Reembolsado" value={`−${formatCents(sale.refundedCents)}`} />
          <Row label="TOTAL NETO" value={formatCents(sale.totalCents - sale.refundedCents)} strong />
        </div>
      )}
      <footer className="mt-3 text-center">
        <p>Precios incluyen IVA</p>
        <p>Documento sin validez tributaria</p>
      </footer>
    </article>
  );
}
