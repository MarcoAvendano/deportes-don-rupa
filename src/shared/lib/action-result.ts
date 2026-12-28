import type { ZodError } from "zod";

/** What every Server Action returns, so forms handle errors the same way. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function success(): ActionResult;
export function success<T>(data: T): ActionResult<T>;
export function success(data?: unknown): ActionResult<unknown> {
  return { ok: true, data };
}

export function failure(error: string): ActionResult<never> {
  return { ok: false, error };
}

export function invalidInput(error: ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    fieldErrors[issue.path.join(".")] ??= issue.message;
  }
  return {
    ok: false,
    error: error.issues[0]?.message ?? "Revisa los datos ingresados.",
    fieldErrors,
  };
}
