"use client";

import { createContext, use, useState, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/shared/lib/action-result";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

type FormState = { pending: boolean; fieldErrors: Record<string, string> };

const FormContext = createContext<FormState>({ pending: false, fieldErrors: {} });

type ActionFormProps<T> = Omit<ComponentProps<"form">, "action" | "onSubmit" | "children"> & {
  action: (formData: FormData) => Promise<ActionResult<T>>;
  onSuccess?: (data: T) => void;
  successMessage?: string;
  children: ReactNode;
};

/**
 * Runs a Server Action and shows its errors. It does not use the form `action`
 * prop because React would then clear the inputs after a failed submission.
 */
export function ActionForm<T>({ action, onSuccess, successMessage, children, ...props }: ActionFormProps<T>) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Dialog forms are portals: without this a parent form would submit too.
    event.stopPropagation();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action(formData);
      } catch (thrown) {
        unstable_rethrow(thrown);
        console.error(thrown);
        // The form stays as it is, to try again.
        result = { ok: false, error: "No hubo respuesta del servidor. Inténtalo de nuevo." };
      }
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setError(null);
      setFieldErrors({});
      if (successMessage) toast.success(successMessage);
      onSuccess?.(result.data);
    });
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  return (
    // `post` keeps values out of the URL if it is submitted before hydration.
    <form method="post" noValidate {...props} onSubmit={handleSubmit}>
      <FormContext value={{ pending, fieldErrors }}>
        {error && !hasFieldErrors && <FieldError>{error}</FieldError>}
        {children}
      </FormContext>
    </form>
  );
}

type TextFieldProps = ComponentProps<typeof Input> & {
  name: string;
  label: string;
  description?: string;
  multiline?: boolean;
  /** Leaves out "(opcional)", for a field that explains itself. */
  hideOptional?: boolean;
  /** For forms that keep their own errors, outside `ActionForm`. */
  error?: string;
};

export function TextField({
  name,
  label,
  description,
  multiline,
  hideOptional,
  error: ownError,
  ...props
}: TextFieldProps) {
  const { fieldErrors } = use(FormContext);
  const error = ownError ?? fieldErrors[name];
  const id = props.id ?? `field-${name}`;
  const shared = {
    id,
    name,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>
        {label}
        {!props.required && !hideOptional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </FieldLabel>
      {multiline ? (
        <Textarea {...(props as ComponentProps<typeof Textarea>)} {...shared} />
      ) : (
        <Input {...props} {...shared} />
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}

export function SubmitButton({ children, ...props }: ComponentProps<typeof Button>) {
  const { pending } = use(FormContext);
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled}>
      {pending ? "Guardando…" : children}
    </Button>
  );
}
