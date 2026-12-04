import { Search, X } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { cx } from "./cx";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value" | "type"
> & {
  value: string;
  onChange: (value: string) => void;
};

export function SearchInput({
  value,
  onChange,
  className,
  placeholder = "Buscar…",
  ...rest
}: Props) {
  return (
    <div className={cx("relative", className)}>
      <Search
        size={20}
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
      />
      <input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-12 w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-11 text-base outline-none focus:ring-2 focus:ring-pink-500 [&::-webkit-search-cancel-button]:hidden"
        {...rest}
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => onChange("")}
          className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center text-neutral-500"
        >
          <X size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}
