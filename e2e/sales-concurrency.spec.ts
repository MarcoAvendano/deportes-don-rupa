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
