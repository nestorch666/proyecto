import type { SizeCount } from "../../../domain/metrics";

/** Barras horizontales en CSS puro; la más larga ocupa todo el ancho. */
export function SizeBars({ sizes }: { sizes: readonly SizeCount[] }) {
  const max = Math.max(...sizes.map((s) => s.count), 1);
  return (
    <ul className="flex flex-col gap-2">
      {sizes.map(({ size, count }) => (
        <li key={size} className="flex items-center gap-3">
          <span className="w-9 shrink-0 text-sm font-semibold">{size}</span>
          <div className="h-5 flex-1 overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full rounded-full bg-pink-600"
              style={{ width: `${Math.max(6, (count / max) * 100)}%` }}
            />
          </div>
          <span className="w-8 shrink-0 text-right text-sm tabular-nums">
            {count}
          </span>
        </li>
      ))}
    </ul>
  );
}
