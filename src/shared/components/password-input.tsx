"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type PasswordInputProps = Omit<ComponentProps<typeof Input>, "type"> & {
  /** Hides it no matter what, so browsers treat it as a password when it is sent. */
  concealed?: boolean;
};

export function PasswordInput({ concealed = false, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      {/* Edge adds an eye of its own. */}
      <Input
        {...props}
        type={visible && !concealed ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        className="pr-9 [&::-ms-reveal]:hidden"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-controls={props.id}
        onClick={() => setVisible(!visible)}
        className="absolute top-0.5 right-0.5 text-muted-foreground hover:bg-transparent active:not-aria-[haspopup]:translate-y-0"
      >
        <Icon />
      </Button>
    </div>
  );
}
