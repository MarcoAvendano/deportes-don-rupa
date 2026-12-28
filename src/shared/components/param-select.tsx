"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

type ParamSelectProps = {
  /** The search param it writes. */
  param: string;
  label: string;
  options: readonly { value: string; label: string }[];
  /** Left out of the URL. */
  defaultValue: string;
};

/** A list setting kept in the URL; changing it goes back to the first page. An unknown value in the URL shows the default. */
export function ParamSelect({ param, label, options, defaultValue }: ParamSelectProps) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams().get(param);
  const value = options.some((option) => option.value === current) ? current! : defaultValue;

  function handleChange(next: string) {
    const params = new URLSearchParams(window.location.search);
    if (next === defaultValue) params.delete(param);
    else params.set(param, next);
    params.delete("page");
    const search = params.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  }

  return (
    <Select value={value} onValueChange={handleChange}>
      <SelectTrigger size="sm" aria-label={label} className="text-foreground">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
