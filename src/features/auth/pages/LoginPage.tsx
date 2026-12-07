import { useEffect, useState } from "react";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { AuthLayout } from "../components/AuthLayout";
import { useSendOtp, useVerifyOtp } from "../hooks";
import {
  authErrorMessage,
  isCompleteOtp,
  isValidEmail,
  normalizeEmail,
  OTP_LENGTH,
  RESEND_SECONDS,
  sanitizeOtp,
} from "../logic";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string>();
  const send = useSendOtp();

  function submitEmail() {
    if (!isValidEmail(email)) {
      setEmailError("Escribe un correo válido");
      return;
    }
    setEmailError(undefined);
    const target = normalizeEmail(email);
    send.mutate(target, { onSuccess: () => setSentTo(target) });
  }

  if (sentTo) {
    return (
      <CodeStep
        email={sentTo}
        onChangeEmail={() => {
          setSentTo(null);
          send.reset();
        }}
      />
    );
  }

  return (
    <AuthLayout
      title="Entra a tu tienda"
      subtitle="Te enviamos un código de 6 dígitos a tu correo. Sin contraseñas."
    >
      <form
        noValidate
        className="flex flex-1 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submitEmail();
        }}
      >
        <Input
          label="Correo"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          placeholder="tucorreo@ejemplo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={emailError}
        />
        {send.isError && (
          <p role="alert" className="text-sm text-red-700">
            {authErrorMessage(send.error)}
          </p>
        )}
        <div className="mt-auto">
          <Button type="submit" fullWidth disabled={send.isPending}>
            {send.isPending ? "Enviando…" : "Enviarme el código"}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}

function CodeStep({
  email,
  onChangeEmail,
}: {
  email: string;
  onChangeEmail: () => void;
}) {
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(RESEND_SECONDS);
  const verify = useVerifyOtp();
  const resend = useSendOtp();

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  function submit(value: string) {
    if (!isCompleteOtp(value) || verify.isPending) return;
    verify.mutate({ email, code: value });
  }

  return (
    <AuthLayout
      title="Revisa tu correo"
      subtitle={`Escribe el código de ${OTP_LENGTH} dígitos que enviamos a ${email}.`}
    >
      <form
        className="flex flex-1 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit(code);
        }}
      >
        <Input
          label="Código"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={OTP_LENGTH + 4}
          placeholder="123456"
          className="text-center text-2xl tracking-[0.5em]"
          value={code}
          onChange={(e) => {
            const next = sanitizeOtp(e.target.value);
            setCode(next);
            if (isCompleteOtp(next)) submit(next);
          }}
          autoFocus
        />
        {verify.isError && (
          <p role="alert" className="text-sm text-red-700">
            {authErrorMessage(verify.error)}
          </p>
        )}
        {resend.isSuccess && wait > 0 && (
          <p className="text-sm text-neutral-700">Te enviamos otro código.</p>
        )}
        {resend.isError && (
          <p role="alert" className="text-sm text-red-700">
            {authErrorMessage(resend.error)}
          </p>
        )}
        <div className="mt-auto flex flex-col gap-2">
          <Button
            type="submit"
            fullWidth
            disabled={!isCompleteOtp(code) || verify.isPending}
          >
            {verify.isPending ? "Verificando…" : "Entrar"}
          </Button>
          <Button
            variant="ghost"
            fullWidth
            disabled={wait > 0 || resend.isPending}
            onClick={() => {
              resend.mutate(email, {
                onSuccess: () => setWait(RESEND_SECONDS),
              });
            }}
          >
            {wait > 0 ? `Reenviar código (${wait} s)` : "Reenviar código"}
          </Button>
          <Button variant="ghost" fullWidth onClick={onChangeEmail}>
            Usar otro correo
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
