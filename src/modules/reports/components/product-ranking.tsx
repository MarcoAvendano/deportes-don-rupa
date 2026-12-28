import Link from "next/link";
import { formatCents } from "@/shared/lib/money";
import { formatPercent, marginPct } from "../metrics";
import type { ProductRank, ProductRanking } from "../types";
import { Empty, Figure, Panel, Section } from "./section";

/** The name a product without options gives its only variant. */
const DEFAULT_VARIANT = "Única";

function Figures({ units, salesCents, costCents }: { units: number; salesCents: number; costCents: number }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Figure label="Unidades">{units}</Figure>
      <Figure label="Ventas">{formatCents(salesCents)}</Figure>
      <Figure label="Ganancia">{formatCents(salesCents - costCents)}</Figure>
      <Figure label="Margen">{formatPercent(marginPct(salesCents, costCents))}</Figure>
    </dl>
  );
}

function ProductList({ title, products, empty }: { title: string; products: ProductRank[]; empty: string }) {
  return (
    <div className="grid min-w-0 content-start gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {products.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <Panel>
          <ol aria-label={title} className="divide-y">
            {products.map((product) => {
              const [only] = product.variants;
              const single = product.variants.length === 1;
              return (
                <li key={product.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
                  <p className="font-medium break-words">
                    <Link href={`/products/${product.id}`} className="underline underline-offset-4">
                      {product.name}
                    </Link>
                    {single && only.name !== DEFAULT_VARIANT && (
                      <span className="font-normal text-muted-foreground"> · {only.name}</span>
                    )}
                  </p>
                  <Figures {...product} />
                  {!single && (
                    <details>
                      <summary className="w-fit cursor-pointer text-xs underline underline-offset-4">
                        Ver {product.variants.length} variantes
                      </summary>
                      <ul className="mt-2 grid gap-2 border-l pl-3">
                        {product.variants.map((variant) => (
                          <li key={variant.sku} className="grid gap-1">
                            <p className="text-sm break-words">
                              {variant.name} <span className="text-xs text-muted-foreground">{variant.sku}</span>
                            </p>
                            <Figures {...variant} />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        </Panel>
      )}
    </div>
  );
}

export function ProductRankingSection({ ranking }: { ranking: ProductRanking }) {
  return (
    <Section title="Rentabilidad por producto" description="Del periodo. No incluye productos sin costo.">
      <div className="grid gap-4 xl:grid-cols-2">
        <ProductList
          title="Mayor ganancia"
          products={ranking.best}
          empty="Ningún producto dejó ganancia en este periodo."
        />
        <ProductList
          title="Menor margen"
          products={ranking.worst}
          empty="No se vendieron productos con costo en este periodo."
        />
      </div>
    </Section>
  );
}
