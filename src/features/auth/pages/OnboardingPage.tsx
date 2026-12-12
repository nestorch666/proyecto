import { useState } from "react";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { Input } from "../../../components/ui/Input";
import { CURRENCY_OPTIONS } from "../../../domain/settings";
import { AuthLayout } from "../components/AuthLayout";
import { useCreateStore, useSession } from "../hooks";
import { storeErrorMessage, validateStoreName } from "../logic";

export function OnboardingPage() {
  const session = useSession();
  const create = useCreateStore();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState<string>(CURRENCY_OPTIONS[0].code);
  const [nameError, setNameError] = useState<string>();

  function submit() {
    const error = validateStoreName(name);
    setNameError(error);
    if (error) return;
    const locale =
      CURRENCY_OPTIONS.find((c) => c.code === currency)?.locale ?? "es-NI";
    create.mutate({ name, currency, locale });
  }

  return (
    <AuthLayout
      title="Crea tu tienda"
      subtitle="Solo necesitamos el nombre. Lo demás lo puedes cambiar luego en Ajustes."
    >
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          label="Nombre de tu tienda"
          autoComplete="organization"
          maxLength={80}
          placeholder="Ej. Moda Lupe"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={nameError}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-neutral-700">
            Moneda
          </legend>
          <div className="flex flex-wrap gap-2">
            {CURRENCY_OPTIONS.map((c) => (
              <Chip
                key={c.code}
                selected={currency === c.code}
                onClick={() => setCurrency(c.code)}
              >
                {c.label}
              </Chip>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-neutral-600">
          ¿Te invitaron a una tienda? Pide a la dueña que te invite con este
          correo
          {session?.user.email ? (
            <>
              {" "}
              (<span className="font-medium">{session.user.email}</span>)
            </>
          ) : null}{" "}
          y vuelve a entrar. Si creas una tienda propia ya no podrás unirte a
          otra con esta cuenta.
        </p>
        {create.isError && (
          <p role="alert" className="text-sm text-red-700">
            {storeErrorMessage(create.error)}
          </p>
        )}
        <div className="mt-auto">
          <Button type="submit" fullWidth disabled={create.isPending}>
            {create.isPending ? "Creando…" : "Crear mi tienda"}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
