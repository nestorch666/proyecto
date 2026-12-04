import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> & {
  selected?: boolean;
  /** Agotado: se ve tachado. */
  struck?: boolean;
};

export function Chip({
  selected = false,
  struck,
  className,
  type = "button",
  ...rest
}: Props) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cx(
        "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm font-medium disabled:opacity-50",
        selected
          ? "border-pink-600 bg-pink-600 text-white"
          : "border-neutral-300 bg-white text-neutral-800",
        struck && "line-through opacity-60",
        className,
      )}
      {...rest}
    />
  );
}
