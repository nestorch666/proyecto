import type { ReactNode } from "react";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-12">
      <p className="text-base font-bold text-pink-700">CRM Tienda</p>
      <h1 className="mt-6 text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-neutral-700">{subtitle}</p>
      <div className="mt-8 flex flex-1 flex-col gap-4">{children}</div>
    </div>
  );
}
