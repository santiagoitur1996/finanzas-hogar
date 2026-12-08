"use client";

import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: string };

/** Control segmentado accesible (radiogroup). */
export function Segmented<T extends string>({
  name,
  value,
  onChange,
  options,
  className,
  label,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: Option<T>[];
  className?: string;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1", className)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex h-9 cursor-pointer items-center justify-center rounded-lg text-sm font-medium text-muted-foreground transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            value === o.value && "bg-background text-foreground shadow-sm",
          )}
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}
