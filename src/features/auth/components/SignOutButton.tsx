import { LogOut } from "lucide-react";
import { IconButton } from "../../../components/ui/IconButton";
import { authEnabled } from "../../../lib/supabase";
import { useSignOut } from "../hooks";

/** Cerrar sesión (header). Solo existe en modo Supabase. */
export function SignOutButton() {
  if (!authEnabled) return null;
  return <SignOutIcon />;
}

function SignOutIcon() {
  const signOut = useSignOut();
  return (
    <IconButton
      label="Cerrar sesión"
      className="ml-auto"
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      <LogOut size={22} aria-hidden />
    </IconButton>
  );
}
