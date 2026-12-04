import { type InputHTMLAttributes, useId } from "react";
import { cx } from "./cx";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
};

export function Input({ label, error, className, id, ...rest }: Props) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-neutral-700"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-err` : undefined}
        className={cx(
          "min-h-12 rounded-xl border bg-white px-4 text-base outline-none focus:ring-2 focus:ring-pink-500",
          error ? "border-red-600" : "border-neutral-300",
          className,
        )}
        {...rest}
      />
      {error && (
        <p id={`${inputId}-err`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
