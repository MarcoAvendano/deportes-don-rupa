import "server-only";
import { requireAdmin } from "@/modules/auth/server";
import { STORE_TIME_ZONE } from "@/shared/lib/dates";
import { createClient } from "@/shared/supabase/server";
import type { Period } from "./period";
import {
  inventoryCapitalSchema,
  latestSalesSchema,
  leaksSchema,
  overviewSchema,
  productRankingSchema,
} from "./schemas";

const periodArgs = ({ from, to }: Period) => ({ p_from: from, p_to: to, p_time_zone: STORE_TIME_ZONE });

function read<T>(
  what: string,
  schema: { parse: (value: unknown) => T },
  { data, error }: { data: unknown; error: unknown },
): T {
  if (error) throw new Error(`Could not read ${what}`, { cause: error });
  try {
    return schema.parse(data);
  } catch (cause) {
    throw new Error(`Could not read ${what}`, { cause });
  }
}

export async function getOverview(period: Period) {
  await requireAdmin();
  const supabase = await createClient();
  return read("the sales overview", overviewSchema, await supabase.rpc("report_overview", periodArgs(period)));
}

/** Not limited to the period. */
export async function getLatestSales() {
  await requireAdmin();
  const supabase = await createClient();
  return read("the latest sales", latestSalesSchema, await supabase.rpc("report_latest_sales"));
}

export async function getProductRanking(period: Period) {
  await requireAdmin();
  const supabase = await createClient();
  return read("the product ranking", productRankingSchema, await supabase.rpc("report_products", periodArgs(period)));
}

export async function getLeaks(period: Period) {
  await requireAdmin();
  const supabase = await createClient();
  return read("the margin leaks", leaksSchema, await supabase.rpc("report_leaks", periodArgs(period)));
}

/** Today's stock. */
export async function getInventoryCapital(idleDays: number) {
  await requireAdmin();
  const supabase = await createClient();
  return read(
    "the inventory capital",
    inventoryCapitalSchema,
    await supabase.rpc("report_inventory", { p_idle_days: idleDays }),
  );
}
