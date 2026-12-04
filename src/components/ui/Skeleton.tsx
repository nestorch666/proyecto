import { cx } from "./cx";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cx(
        "animate-pulse rounded-lg bg-neutral-200",
        className ?? "h-4 w-full",
      )}
    />
  );
}
