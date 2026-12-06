import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../../../components/ui/cx";

type Props = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  to: string;
  tone?: "default" | "danger";
};

/** Tarjeta de indicador; toda la tarjeta es un enlace (≥ 44 px) a la lista relacionada. */
export function KpiCard({ label, value, hint, to, tone = "default" }: Props) {
  return (
    <Link
      to={to}
      className={cx(
        "flex min-h-24 flex-col justify-between gap-1 rounded-xl border p-3 active:bg-neutral-50",
        tone === "danger"
          ? "border-red-200 bg-red-50"
          : "border-neutral-200 bg-white",
      )}
    >
      <span className="text-xs font-medium text-neutral-700">{label}</span>
      <span
        className={cx(
          "text-xl font-bold leading-tight",
          tone === "danger" && "text-red-800",
        )}
      >
        {value}
      </span>
      <span className="text-xs text-neutral-600">{hint ?? " "}</span>
    </Link>
  );
}
