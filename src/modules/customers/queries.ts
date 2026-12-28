import "server-only";
import { requireUser } from "@/modules/auth/server";
import { containsPattern, pageRange } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import type { CustomerPage, CustomerSort, SortDirection } from "./types";

export const CUSTOMER_COLUMNS = "id, full_name, identification, address, phone, email, created_at";

const SORT_COLUMNS = { name: "full_name", created: "created_at" } as const;

type CustomerRow = {
  id: string;
  full_name: string;
  identification: string;
  address: string;
  phone: string | null;
  email: string | null;
  created_at: string;
};

export function toCustomer({ full_name, created_at, ...row }: CustomerRow) {
  return { ...row, fullName: full_name, createdAt: created_at };
}

type ListParams = {
  q: string;
  page: number;
  pageSize: number;
  sort: CustomerSort;
  direction: SortDirection;
};

export async function listCustomers(params: ListParams): Promise<CustomerPage> {
  await requireUser();
  const { q, page, pageSize, sort, direction } = params;
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  let query = supabase.from("customers").select(CUSTOMER_COLUMNS, { count: "exact" });
  if (q) query = query.ilike("search_text", containsPattern(q));
  const { data, count, error } = await query
    .order(SORT_COLUMNS[sort], { ascending: direction === "asc" })
    .order("id")
    .range(from, to);

  // A page past the end is an error or an empty result, depending on the offset.
  const pastTheEnd = page > 1 && (error?.code === "PGRST103" || data?.length === 0);
  if (pastTheEnd) return listCustomers({ ...params, page: 1 });
  if (error) throw new Error("Could not list customers", { cause: error });
  return { customers: data.map(toCustomer), total: count ?? data.length, page };
}
