import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import type { CatalogFilters as Filters } from "../logic";

type Props = {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  categories: string[];
  colors: string[];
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
}: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Filtros">
      <div className="space-y-5 pb-2">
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
            onClick={() => onChange({ category: "", color: "" })}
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
