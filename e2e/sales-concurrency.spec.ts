import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createTestUser, db, levelOf, seedStock, signIn, type Client } from "./support";

let admin: Client;
let sellers: Client[];

test.beforeAll(async () => {
  admin = await signIn((await createTestUser("admin")).email);
  const users = await Promise.all(Array.from({ length: 8 }, () => createTestUser("seller")));
  sellers = await Promise.all(users.map((user) => signIn(user.email)));
});

const sale = (id: string, variantIds: string[], quantity = 1) => ({
  id,
  customer_id: null,
  discount: null,
  items: variantIds.map((variant_id) => ({ variant_id, quantity, discount: null })),
});

const checkout = (client: Client, id: string, variantIds: string[], total: number) =>
  client.rpc("checkout_sale", {
    payload: sale(id, variantIds),
    payment: { method: "cash", received_cents: total, reference: null },
    expected_total_cents: total,
  });

async function movementSum(variantId: string) {
  const { data, error } = await db.from("inventory_movements").select("quantity").eq("variant_id", variantId);
  if (error) throw error;
  return data.reduce((sum, movement) => sum + movement.quantity, 0);
}

async function expectStock(variantId: string, onHand: number, reserved = 0) {
  expect(await levelOf(variantId)).toEqual({ on_hand: onHand, reserved });
  expect(await movementSum(variantId)).toBe(onHand);
}

const errorsOf = (results: { error: { message: string } | null }[]) =>
  results.flatMap((result) => (result.error ? [result.error.message] : []));

test("the last unit is sold exactly once", async () => {
  const item = await seedStock(admin, "RACE", 100, 1);
  const results = await Promise.all(sellers.map((seller) => checkout(seller, randomUUID(), [item.variantId], 100)));

  expect(results.filter((result) => !result.error)).toHaveLength(1);
  expect(errorsOf(results)).toEqual(Array(7).fill("insufficient_stock"));
  await expectStock(item.variantId, 0);
});

test("the same sale sent five times at once sells once", async () => {
  const item = await seedStock(admin, "SAME", 100, 5);
  const id = randomUUID();
  const results = await Promise.all(Array.from({ length: 5 }, () => checkout(sellers[0], id, [item.variantId], 100)));

  expect(results.filter((result) => !result.error)).toHaveLength(1);
  expect(errorsOf(results)).toEqual(Array(4).fill("sale_not_draft"));
  await expectStock(item.variantId, 4);
});

test("drafts holding two variants in opposite order do not deadlock", async () => {
  const first = await seedStock(admin, "LOCKA", 100, 100);
  const second = await seedStock(admin, "LOCKB", 100, 100);
  const orders = [
    [first.variantId, second.variantId],
    [second.variantId, first.variantId],
  ];
  const ids = sellers.map(() => randomUUID());
  const saveAll = (quantity: number, turn: number) =>
    Promise.all(
      sellers.map((seller, i) =>
        seller.rpc("save_sale_draft", { payload: sale(ids[i], orders[(i + turn) % 2], quantity) }),
      ),
    );

  for (const turn of [0, 1, 2, 3]) {
    expect(errorsOf(await saveAll(turn + 1, turn))).toEqual([]);
  }
  await expectStock(first.variantId, 100, 32);
  await expectStock(second.variantId, 100, 32);

  // Half check out while the other half cancel, again in both orders.
  const results = await Promise.all(
    sellers.map((seller, i) =>
      i < 4
        ? seller.rpc("checkout_sale", {
            payload: sale(ids[i], orders[i % 2], 4),
            payment: { method: "transfer", received_cents: null, reference: null },
            expected_total_cents: 800,
          })
        : seller.rpc("cancel_sale_draft", { p_sale_id: ids[i] }),
    ),
  );
  expect(errorsOf(results)).toEqual([]);
  await expectStock(first.variantId, 84);
  await expectStock(second.variantId, 84);
});

/** A confirmed sale of `quantity` units at $1.00 of a new product, and its line. */
async function sold(prefix: string, quantity: number) {
  const item = await seedStock(admin, prefix, 100, quantity);
  const id = randomUUID();
  const { error } = await sellers[0].rpc("checkout_sale", {
    payload: sale(id, [item.variantId], quantity),
    payment: { method: "transfer", received_cents: null, reference: null },
    expected_total_cents: 100 * quantity,
  });
  expect(error).toBeNull();
  const line = await db.from("sale_items").select("id").eq("sale_id", id).single();
  if (line.error) throw line.error;
  return { ...item, id, lineId: line.data.id };
}

const giveBack = (returnId: string, saleId: string, lineId: string) =>
  admin.rpc("return_sale_items", {
    p_return_id: returnId,
    p_sale_id: saleId,
    items: [{ sale_item_id: lineId, quantity: 1 }],
    p_reason: "Devolución",
    p_refund_method: "cash",
  });

/** The refunds of the sale, of its returns and of its lines must agree. */
async function refundedOf(saleId: string) {
  const [header, entries, lines] = await Promise.all([
    db.from("sales").select("total_cents, refunded_cents").eq("id", saleId).single(),
    db.from("sale_returns").select("refund_cents").eq("sale_id", saleId),
    db.from("sale_items").select("refunded_cents").eq("sale_id", saleId),
  ]);
  const { total_cents, refunded_cents } = header.data!;
  expect(entries.data!.reduce((sum, row) => sum + row.refund_cents, 0)).toBe(refunded_cents);
  expect(lines.data!.reduce((sum, row) => sum + row.refunded_cents, 0)).toBe(refunded_cents);
  expect(refunded_cents).toBeLessThanOrEqual(total_cents);
  return refunded_cents;
}

test("the same unit returned five times at once comes back once", async () => {
  const item = await sold("RET1", 1);
  const results = await Promise.all(Array.from({ length: 5 }, () => giveBack(randomUUID(), item.id, item.lineId)));

  expect(results.filter((result) => !result.error)).toHaveLength(1);
  expect(errorsOf(results)).toEqual(Array(4).fill("excess_quantity"));
  expect(await refundedOf(item.id)).toBe(100);
  await expectStock(item.variantId, 1);
});

test("the same return sent five times at once applies once", async () => {
  const item = await sold("RET5", 5);
  const returnId = randomUUID();
  const results = await Promise.all(Array.from({ length: 5 }, () => giveBack(returnId, item.id, item.lineId)));

  expect(errorsOf(results)).toEqual([]);
  expect(results.map((result) => result.data)).toEqual(Array(5).fill({ id: returnId, refund_cents: 100 }));
  expect(await refundedOf(item.id)).toBe(100);
  await expectStock(item.variantId, 1);
});

test("a void racing a return never refunds more than the total", async () => {
  for (let turn = 0; turn < 5; turn++) {
    const item = await sold("VRACE", 2);
    const results = await Promise.all([
      admin.rpc("void_sale", {
        p_return_id: randomUUID(),
        p_sale_id: item.id,
        p_reason: "Anulación",
        p_refund_method: "cash",
      }),
      giveBack(randomUUID(), item.id, item.lineId),
    ]);

    // The void always fits; the return only if it came first.
    expect(results[0].error).toBeNull();
    expect(errorsOf(results).filter((error) => error !== "sale_not_confirmed")).toEqual([]);
    expect(await refundedOf(item.id)).toBe(200);
    await expectStock(item.variantId, 2);
  }
});

test("the same adjustment sent five times at once applies once", async () => {
  const item = await seedStock(admin, "ADJ", 100, 1);
  const requestId = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      admin.rpc("adjust_stock", {
        p_variant_id: item.variantId,
        p_mode: "increase",
        p_quantity: 4,
        p_reason: "Compra",
        p_request_id: requestId,
      }),
    ),
  );

  expect(errorsOf(results)).toEqual([]);
  expect(results.map((result) => result.data)).toEqual(Array(5).fill(5));
  await expectStock(item.variantId, 5);
});
