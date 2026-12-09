"use client";

import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { SUPPORTED_CURRENCIES } from "@/utils/currencies";

interface CurrencySelectProps {
  value: string;
  onChange: (currency: string) => void;
  id?: string;
  testId?: string;
  ariaLabel?: string;
  className?: string;
}

export function CurrencySelect({ value, onChange, id, testId, ariaLabel, className = "" }: CurrencySelectProps) {
  const selected = SUPPORTED_CURRENCIES.find((c) => c.code === value);
  return (
    <SelectPrimitive.Root value={value} onValueChange={onChange}>
      <SelectPrimitive.Trigger
        id={id}
        data-testid={testId}
        aria-label={ariaLabel}
        className={`flex h-10 items-center justify-between gap-3 rounded-[2px] border border-fj-line bg-fj-surface px-3 text-left text-[13.5px] font-medium text-fj-ink transition-colors hover:border-fj-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent data-[state=open]:border-fj-accent ${className}`}
      >
        <span className="truncate">
          {selected ? `${selected.symbol} ${selected.code}` : value}
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-4 w-4 flex-none text-fj-muted" aria-hidden="true" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 max-h-[min(20rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-y-auto rounded-[3px] border border-fj-line bg-fj-surface p-1 shadow-[0_14px_30px_-12px_rgba(17,27,51,0.28)]"
        >
          <SelectPrimitive.Viewport>
            {SUPPORTED_CURRENCIES.map((c) => (
              <SelectPrimitive.Item
                key={c.code}
                value={c.code}
                className="relative flex cursor-pointer select-none items-center gap-2 rounded-[2px] py-2 pl-8 pr-3 text-[13.5px] font-medium text-fj-ink outline-none data-[highlighted]:bg-fj-wash data-[highlighted]:text-fj-accent-deep data-[state=checked]:font-semibold"
              >
                <span className="absolute left-2 flex h-4 w-4 items-center justify-center text-fj-accent">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>
                  {c.symbol} {c.code}
                </SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
