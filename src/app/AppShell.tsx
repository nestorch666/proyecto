import { Home, Plus, Shirt, ShoppingBag, Users } from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { SignOutButton } from "../features/auth/components/SignOutButton";

const items = [
  { to: "/", label: "Inicio", icon: Home, end: true },
  { to: "/catalogo", label: "Catálogo", icon: Shirt },
  { to: "/cotizar", label: "Cotizar", icon: Plus, primary: true },
  { to: "/pedidos", label: "Pedidos", icon: ShoppingBag },
  { to: "/clientes", label: "Clientes", icon: Users },
] as const;

export function AppShell() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white shadow-sm">
      <header className="sticky top-0 z-10 flex h-14 items-center border-b border-neutral-200 bg-white px-4">
        <span className="text-base font-bold text-pink-700">CRM Tienda</span>
        <SignOutButton />
      </header>
      <main className="flex-1 p-4 pb-24">
        <Outlet />
      </main>
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="flex items-end justify-around">
          {items.map(({ to, label, icon: Icon, ...rest }) => (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                end={"end" in rest}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                    isActive ? "text-pink-700" : "text-neutral-600"
                  }`
                }
              >
                {({ isActive }) =>
                  "primary" in rest ? (
                    <>
                      <span
                        className={`-mt-5 flex size-14 items-center justify-center rounded-full text-white shadow-lg ${
                          isActive ? "bg-pink-800" : "bg-pink-600"
                        }`}
                      >
                        <Icon size={28} aria-hidden />
                      </span>
                      {label}
                    </>
                  ) : (
                    <>
                      <Icon size={22} aria-hidden />
                      {label}
                    </>
                  )
                }
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
