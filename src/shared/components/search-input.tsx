"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, type ChangeEvent } from "react";
import { Input } from "@/shared/ui/input";

const DEBOUNCE_MS = 300;

/** Writes the term to `?q=` and goes back to the first page. */
export function SearchInput({ label, placeholder }: { label: string; placeholder?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().get("q") ?? "";
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);

  // Follows links and history, without overwriting what is being typed.
  useEffect(() => {
    const input = inputRef.current;
    if (input && input !== document.activeElement) input.value = query;
  }, [query]);

  // Also runs when the route is hidden, so a pending search cannot pull the user back.
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const term = event.target.value.trim();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (term) params.set("q", term);
      else params.delete("q");
      params.delete("page");
      const search = params.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    }, DEBOUNCE_MS);
  }

  return (
    <div className="w-full max-w-sm">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        ref={inputRef}
        id={id}
        type="search"
        defaultValue={query}
        placeholder={placeholder ?? label}
        maxLength={100}
        autoComplete="off"
        onChange={handleChange}
      />
    </div>
  );
}
