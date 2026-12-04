import { Minus, Plus } from "lucide-react";

type Props = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
};

export function Stepper({
  value,
  onChange,
  min = 0,
  max = Number.POSITIVE_INFINITY,
  label = "Cantidad",
}: Props) {
  const btn =
    "flex size-12 items-center justify-center rounded-full bg-neutral-100 active:bg-neutral-200 disabled:opacity-40";
  return (
    <fieldset
      aria-label={label}
      className="m-0 inline-flex items-center gap-2 border-0 p-0"
    >
      <button
        type="button"
        aria-label="Disminuir"
        className={btn}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <Minus size={20} aria-hidden />
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isNaN(n) ? min : Math.min(max, Math.max(min, n)));
        }}
        className="h-12 w-16 rounded-xl border border-neutral-300 text-center text-lg font-semibold outline-none focus:ring-2 focus:ring-pink-500"
      />
      <button
        type="button"
        aria-label="Aumentar"
        className={btn}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Plus size={20} aria-hidden />
      </button>
    </fieldset>
  );
}
