"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/shared/components/action-form";
import { createBrowserClient } from "@/shared/supabase/browser";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { FieldError } from "@/shared/ui/field";
import { createImageUploads, saveProduct } from "../actions";
import { PRODUCT_IMAGE_BUCKET } from "../images";
import { MAX_OPTIONS, MAX_VARIANTS, productSchema } from "../schemas";
import type { ImageItem, ProductDetail, VariantRow } from "../types";
import { isExcluded, sameCombination, variantCombinations, type Combination } from "../variants";
import { filledOptions, initialDraft, rebuild, toPayload, type Draft } from "./draft";
import { ImagePicker } from "./image-picker";
import { OptionFields, type EditorOption } from "./option-fields";
import { VariantDataFields, StatusSelect, VariantFields } from "./variant-fields";

const UPLOAD_ERROR = "No se pudieron subir las imágenes.";
const PENDING_PATH = "products/00000000-0000-0000-0000-000000000000.png";
/** Stops a huge cartesian product from freezing the page. */
const MAX_COMBINATIONS = 1000;

type Errors = Record<string, string>;
type Pending = Extract<ImageItem, { file: File }>;

/** Replaces the position in a payload path with the key of what was sent there. */
function keyedErrors(fieldErrors: Errors, draft: Draft): Errors {
  const keys: Record<string, string[]> = {
    options: filledOptions(draft.options).map((option) => option.key),
    variants: draft.rows.map((row) => row.key),
  };
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([path, message]) => {
      const [list, index, field] = path.split(".");
      const owner = keys[list]?.[Number(index)];
      if (owner) return [[list, owner, field].filter(Boolean).join("."), message];
      return [list === "images" ? list : path, message];
    }),
  );
}

async function upload(files: Pending[]): Promise<{ uploaded: Map<ImageItem, ImageItem>; error: string | null }> {
  const uploaded = new Map<ImageItem, ImageItem>();
  if (!files.length) return { uploaded, error: null };

  const result = await createImageUploads(files.map(({ file }) => ({ type: file.type, size: file.size })));
  if (!result.ok) return { uploaded, error: result.error };

  const bucket = createBrowserClient().storage.from(PRODUCT_IMAGE_BUCKET);
  await Promise.all(
    files.map(async (item, index) => {
      const { path, token } = result.data[index];
      const { error } = await bucket.uploadToSignedUrl(path, token, item.file, {
        contentType: item.file.type,
        cacheControl: "31536000",
      });
      if (!error) uploaded.set(item, { path });
    }),
  );
  return { uploaded, error: uploaded.size === files.length ? null : UPLOAD_ERROR };
}

function withUploaded(draft: Draft, uploaded: Map<ImageItem, ImageItem>): Draft {
  const swap = (images: ImageItem[]) => images.map((image) => uploaded.get(image) ?? image);
  const swapRow = (row: VariantRow) => ({ ...row, images: swap(row.images) });
  return { ...draft, images: swap(draft.images), rows: draft.rows.map(swapRow), stash: draft.stash.map(swapRow) };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
    </Card>
  );
}

/** Creates a product, or edits `product`. Key it by the product version. */
export function ProductEditor({ product }: { product?: ProductDetail }) {
  const id = useId();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const saving = useRef(false);
  const created = useRef(false);
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(() => initialDraft(product));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Routes stay mounted when hidden: "Nuevo producto" must not show the one just created.
  useLayoutEffect(
    () => () => {
      if (!created.current) return;
      created.current = false;
      saving.current = false;
      setDraft(initialDraft());
      setError(null);
      setErrors({});
    },
    [],
  );

  // After saving finishes: a disabled field cannot take the focus.
  useEffect(() => {
    if (!pending) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors, pending]);

  function change(update: (current: Draft) => Draft) {
    setDirty(true);
    setDraft(update);
  }

  function changeRow(rowKey: string, changes: Partial<VariantRow>) {
    change((current) => ({
      ...current,
      rows: current.rows.map((row) => (row.key === rowKey ? { ...row, ...changes } : row)),
    }));
  }

  function setValues(option: EditorOption, values: string[]): string | null {
    const options = draft.options.map((other) => (other.key === option.key ? { ...other, values } : other));
    const size = options.reduce((total, item) => total * (item.values.length || 1), 1);
    if (size > MAX_COMBINATIONS || rebuild(draft, { options }).rows.length > MAX_VARIANTS) {
      return `Máximo ${MAX_VARIANTS} variantes.`;
    }
    change((current) => rebuild(current, { options }));
    return null;
  }

  function removeRow(row: VariantRow) {
    change((current) => ({
      ...current,
      rows: current.rows.filter((other) => other.key !== row.key),
      stash: [row, ...current.stash],
      excluded: [...current.excluded, row.values],
    }));
  }

  const hasOptions = draft.options.some((option) => option.values.length > 0);
  const missing = hasOptions
    ? variantCombinations(draft.options).filter((combination) => isExcluded(combination, draft.excluded))
    : [];
  const label = (combination: Combination) =>
    draft.options.flatMap((option) => combination[option.key] ?? []).join(" / ");

  function addBack(combination: Combination) {
    const excluded = missing.filter((other) => !sameCombination(other, combination));
    change((current) => rebuild(current, { excluded }));
  }

  const dropped = product?.variants.filter((variant) => !draft.rows.some((row) => row.id === variant.id)).length ?? 0;
  const variantErrors = (row: VariantRow) => ({
    name: errors[`variants.${row.key}.name`],
    sku: errors[`variants.${row.key}.sku`],
    price_cents: errors[`variants.${row.key}.price_cents`],
    cost_cents: errors[`variants.${row.key}.cost_cents`],
    initial_stock: errors[`variants.${row.key}.initial_stock`],
    images: errors[`variants.${row.key}.images`],
  });
  // From the product, not the draft: the inventory may change it while this form is open.
  const onHandOf = (row: VariantRow) => product?.variants.find((variant) => variant.id === row.id)?.onHand ?? null;
  const stockNote = product && (
    <p className="text-sm text-muted-foreground">
      Las existencias de una variante guardada no se editan aquí:{" "}
      <Link href={`/inventory?q=${encodeURIComponent(product.sku)}`} className="underline underline-offset-4">
        ajústalas en Inventario
      </Link>
      .
    </p>
  );
  // An error with a field on screen is shown there; otherwise the message goes on top.
  const placed = Object.keys(errors).some(
    (path) => path !== "options" && path !== "variants" && (hasOptions || !/^variants\..*\.name$/.test(path)),
  );

  function fail(message: string, fieldErrors: Errors = {}) {
    setError(message);
    setErrors(keyedErrors(fieldErrors, draft));
    toast.error(message);
  }

  async function save() {
    const check = productSchema.safeParse(toPayload(draft, product, PENDING_PATH));
    if (!check.success) {
      const fieldErrors: Errors = {};
      for (const issue of check.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
      fail(check.error.issues[0].message, fieldErrors);
      return false;
    }

    const files = [draft, ...draft.rows]
      .flatMap((owner) => owner.images)
      .filter((image): image is Pending => "file" in image);
    const { uploaded, error: uploadError } = await upload(files);
    // Kept even if saving fails, so a retry does not upload them again.
    const ready = withUploaded(draft, uploaded);
    setDraft(ready);
    if (uploadError) {
      fail(uploadError);
      return false;
    }

    const result = await saveProduct(toPayload(ready, product));
    if (!result.ok) {
      fail(result.error, result.fieldErrors);
      return false;
    }
    setError(null);
    setErrors({});
    setDirty(false);
    toast.success("Producto guardado");
    if (!product) {
      created.current = true;
      router.replace(`/products/${result.data.id}`);
    }
    return true;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // State updates are not immediate enough to stop a second submit.
    if (saving.current) return;
    saving.current = true;
    startTransition(async () => {
      let saved = false;
      try {
        saved = await save();
      } catch (cause) {
        unstable_rethrow(cause);
        fail("No se pudo guardar el producto. Revisa tu conexión e inténtalo de nuevo.");
      }
      // Stays locked while leaving the page of a product just created.
      saving.current = saved && !product;
    });
  }

  const defaultRow = draft.rows[0];

  return (
    <form ref={formRef} method="post" noValidate onSubmit={handleSubmit}>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {error && !placed && <FieldError>{error}</FieldError>}

        <Section title="Datos del producto">
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,10rem)]">
            <TextField
              id={`${id}-name`}
              name="name"
              label="Nombre"
              value={draft.name}
              onChange={(event) => change((current) => ({ ...current, name: event.target.value }))}
              error={errors.name}
              maxLength={120}
              required
              autoComplete="off"
            />
            <TextField
              id={`${id}-sku`}
              name="sku"
              label="SKU"
              value={draft.sku}
              onChange={(event) => change((current) => rebuild(current, { sku: event.target.value }))}
              error={errors.sku}
              maxLength={64}
              required
              autoComplete="off"
            />
            <StatusSelect
              value={draft.status}
              statuses={["active", "inactive", "archived"]}
              onChange={(status) => change((current) => ({ ...current, status }))}
            />
          </div>
          <TextField
            id={`${id}-description`}
            name="description"
            label="Descripción"
            multiline
            value={draft.description}
            onChange={(event) => change((current) => ({ ...current, description: event.target.value }))}
            error={errors.description}
            maxLength={2000}
          />
        </Section>

        <Section title="Imágenes">
          <ImagePicker
            label="Imágenes del producto"
            alt={draft.name || "Producto"}
            images={draft.images}
            onChange={(images) => change((current) => ({ ...current, images }))}
            error={errors.images}
          />
        </Section>

        <Section title={hasOptions ? "Opciones" : "Precio y opciones"}>
          {!hasOptions && stockNote}
          {!hasOptions && defaultRow && (
            <div role="group" aria-label="Variante única" className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <VariantDataFields
                row={defaultRow}
                onHand={onHandOf(defaultRow)}
                errors={variantErrors(defaultRow)}
                onChange={(changes) => changeRow(defaultRow.key, changes)}
              />
            </div>
          )}
          {draft.options.map((option, index) => (
            <OptionFields
              key={option.key}
              option={option}
              number={index + 1}
              nameError={errors[`options.${option.key}.name`]}
              valuesError={errors[`options.${option.key}.values`]}
              onRename={(name) =>
                change((current) => ({
                  ...current,
                  options: current.options.map((other) => (other.key === option.key ? { ...other, name } : other)),
                }))
              }
              onValues={(values) => setValues(option, values)}
              onRemove={() =>
                change((current) =>
                  rebuild(current, { options: current.options.filter((other) => other.key !== option.key) }),
                )
              }
            />
          ))}
          {draft.options.length < MAX_OPTIONS && (
            <Button
              type="button"
              variant="outline"
              className="justify-self-start"
              onClick={() =>
                change((current) => ({
                  ...current,
                  options: [...current.options, { key: crypto.randomUUID(), name: "", values: [] }],
                }))
              }
            >
              <Plus /> Agregar opción
            </Button>
          )}
        </Section>

        {hasOptions && (
          <Section title={`Variantes (${draft.rows.length})`}>
            {stockNote}
            {draft.rows.map((row) => (
              <VariantFields
                key={row.key}
                row={row}
                onHand={onHandOf(row)}
                errors={variantErrors(row)}
                onChange={(changes) => changeRow(row.key, changes)}
                onRemove={() => removeRow(row)}
              />
            ))}
            {errors.variants && <FieldError>{errors.variants}</FieldError>}
            {missing.length > 0 && (
              <div className="grid gap-2">
                <p className="text-sm text-muted-foreground">Combinaciones quitadas</p>
                <div className="flex flex-wrap gap-2">
                  {missing.map((combination) => (
                    <Button
                      key={JSON.stringify(combination)}
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Agregar variante ${label(combination)}`}
                      onClick={() => addBack(combination)}
                    >
                      <Plus /> {label(combination)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Section>
        )}

        {dropped > 0 && (
          <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            {dropped === 1
              ? "Al guardar se quitará 1 variante guardada. Si tiene historial, queda archivada."
              : `Al guardar se quitarán ${dropped} variantes guardadas. Las que tengan historial quedan archivadas.`}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" asChild>
            <Link href="/products">Volver</Link>
          </Button>
          <Button type="submit">{pending ? "Guardando…" : "Guardar producto"}</Button>
        </div>
      </fieldset>
    </form>
  );
}
