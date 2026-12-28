"use client";

import { useRouter } from "next/navigation";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { canGoBack } from "@/lib/browser";
import type { AppError } from "@/lib/errors";
import { Icon } from "./icons";

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold";

export const buttonStyles = {
  primary: `${BUTTON} bg-lamp text-lamp-ink active:brightness-90 disabled:opacity-50`,
  secondary: `${BUTTON} bg-raised text-text active:bg-line disabled:opacity-50`,
};

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonStyles }) {
  return <button type="button" className={`${buttonStyles[variant]} ${className}`} {...props} />;
}

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="gutter pt-[calc(1.25rem+env(safe-area-inset-top))] pb-4">
      <h1 className="font-display text-[34px] leading-tight">{title}</h1>
    </header>
  );
}

/** Home Screen apps have no browser back button, so every inner page needs one. */
export function BackButton({ fallback = "/", className = "" }: { fallback?: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => (canGoBack() ? router.back() : router.push(fallback))}
      className={`grid size-11 place-items-center rounded-full bg-ink/70 backdrop-blur-md active:bg-raised ${className}`}
    >
      <Icon name="back" />
    </button>
  );
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-panel p-4">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-[15px] leading-relaxed text-dim">{children}</div>}
    </div>
  );
}

export function ErrorNotice({ title, error, onRetry }: { title: string; error: AppError; onRetry: () => void }) {
  return (
    <div role="alert">
      <Notice title={title}>
        <p>{error.message}</p>
        <Button className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      </Notice>
    </div>
  );
}

interface ChoiceProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, options, value, onChange }: ChoiceProps<T> & { label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-panel p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className="min-h-10 rounded-lg px-4 text-[15px] font-semibold text-dim aria-pressed:bg-raised aria-pressed:text-text"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SortSelect<T extends string>({ options, value, onChange }: ChoiceProps<T>) {
  return (
    <label className="relative flex min-w-0 items-center">
      <span className="sr-only">Sort by</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="min-h-11 w-full min-w-0 appearance-none truncate rounded-xl bg-panel py-2 pr-9 pl-3 font-semibold"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon name="chevron" width={16} height={16} className="pointer-events-none absolute right-3" />
    </label>
  );
}
