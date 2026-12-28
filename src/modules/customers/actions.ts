"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/modules/auth/server";
import { failure, invalidInput, success, type ActionResult } from "@/shared/lib/action-result";
import { containsPattern } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import { CUSTOMER_COLUMNS, toCustomer } from "./queries";
import { createCustomerSchema, searchTermSchema, updateCustomerSchema } from "./schemas";
import type { Customer, CustomerSummary } from "./types";

const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo.";
const DUPLICATE_IDENTIFICATION = "Ya existe un cliente con esa identificación.";

function writeFailure(action: string, code: string): ActionResult<never> {
  // The identification is the only unique value a user can type.
  if (code === "23505") {
    return { ok: false, error: DUPLICATE_IDENTIFICATION, fieldErrors: { identification: DUPLICATE_IDENTIFICATION } };
  }
  console.error(`${action} failed`, code);
  return failure(GENERIC_ERROR);
}

export async function searchCustomers(term: string): Promise<CustomerSummary[]> {
  await requireUser();
  const parsed = searchTermSchema.safeParse(term);
  if (!parsed.success || !parsed.data) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, identification")
    .ilike("search_text", containsPattern(parsed.data))
    .order("full_name")
    .order("id")
    .limit(10);
  if (error) throw new Error("Could not search customers", { cause: error });
  return data.map((row) => ({ id: row.id, fullName: row.full_name, identification: row.identification }));
}

export async function createCustomer(formData: FormData): Promise<ActionResult<Customer>> {
  await requireUser();
  const parsed = createCustomerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").insert(parsed.data).select(CUSTOMER_COLUMNS).single();
  if (error) return writeFailure("createCustomer", error.code);
  revalidatePath("/", "layout");
  return success(toCustomer(data));
}

export async function updateCustomer(formData: FormData): Promise<ActionResult<Customer>> {
  await requireUser();
  const parsed = updateCustomerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, ...changes } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update(changes)
    .eq("id", id)
    .select(CUSTOMER_COLUMNS)
    .maybeSingle();
  if (error) return writeFailure("updateCustomer", error.code);
  if (!data) return failure("El cliente ya no existe.");
  revalidatePath("/", "layout");
  return success(toCustomer(data));
}
