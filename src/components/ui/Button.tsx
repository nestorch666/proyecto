import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-pink-600 text-white active:bg-pink-800",
  secondary: "bg-neutral-100 text-neutral-900 active:bg-neutral-200",
  ghost: "bg-transparent text-pink-700 active:bg-pink-50",
  danger: "bg-red-600 text-white active:bg-red-800",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  fullWidth?: boolean;
};

export function Button({
  variant = "primary",
  fullWidth,
  className,
  type = "button",
  ...rest
}: Props) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold disabled:opacity-50",
        variants[variant],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    />
  );
}
