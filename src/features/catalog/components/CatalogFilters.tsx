import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import {
  CATALOG_STATUS_LABELS,
  CATALOG_STATUSES,
  type CatalogFilters as Filters,
} from "../logic";

type Props = {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  categories: string[];
  colors: string[];
  /** 11.4: filtro por estado (ocultas, sin foto…) para quien administra el catálogo. */
  showStatus?: boolean;
};

function Group({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: string[];
  value: string;
  onSelect: (v: string) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        <Chip selected={value === ""} onClick={() => onSelect("")}>
          Todas
        </Chip>
        {options.map((o) => (
          <Chip key={o} selected={value === o} onClick={() => onSelect(o)}>
            {o}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

export function CatalogFilters({
  open,
  onClose,
  filters,
  onChange,
  categories,
  colors,
  showStatus = false,
}: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Filtros">
      <div className="space-y-5 pb-2">
        {showStatus && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Estado</legend>
            <div className="flex flex-wrap gap-2">
              {(["", ...CATALOG_STATUSES] as const).map((s) => (
                <Chip
                  key={s || "published"}
                  selected={filters.status === s}
                  onClick={() => onChange({ status: s })}
                >
                  {CATALOG_STATUS_LABELS[s]}
                </Chip>
              ))}
            </div>
          </fieldset>
        )}
        <Group
          label="Categoría"
          options={categories}
          value={filters.category}
          onSelect={(category) => onChange({ category })}
        />
        <Group
          label="Color"
          options={colors}
          value={filters.color}
          onSelect={(color) => onChange({ color })}
        />
        <div className="flex gap-2">
          <Button
            variant="secondary"
            fullWidth
            onClick={() => onChange({ category: "", color: "", status: "" })}
          >
            Limpiar
          </Button>
          <Button fullWidth onClick={onClose}>
            Ver resultados
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
