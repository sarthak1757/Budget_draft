import type { Ref } from "react";
import { INPUT_CLASS, Label } from "./brand/primitives";

interface PinFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}

// A private room's 4-digit PIN. Digits only; phones show the number pad.
export function PinField({ value, onChange, label = "Room PIN", autoFocus = false, ref }: PinFieldProps) {
  return (
    <label className="grid gap-2">
      <Label>{label}</Label>
      <input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 4))}
        inputMode="numeric"
        pattern="[0-9]{4}"
        maxLength={4}
        autoComplete="off"
        autoFocus={autoFocus}
        // Inside a Sheet, the dialog moves focus itself; this tells it where.
        data-autofocus={autoFocus ? true : undefined}
        enterKeyHint="go"
        placeholder="••••"
        className={`${INPUT_CLASS} display-serif text-4xl tracking-[0.4em]`}
      />
    </label>
  );
}

// True for a PIN the server will accept the shape of.
export function isFourDigits(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}
