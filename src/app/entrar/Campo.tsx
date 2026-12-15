"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Campo da tela de entrar: rótulo, ícone à esquerda e (opcional) algo à direita. */
export function Campo({
  rotulo,
  icone: Icone,
  children,
  direita,
  dica,
}: {
  rotulo: string;
  icone: LucideIcon;
  children: ReactNode;
  direita?: ReactNode;
  dica?: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{rotulo}</span>
      <span className="login-campo relative block">
        <Icone className="login-campo-icone size-[18px]" aria-hidden />
        {children}
        {direita && <span className="absolute inset-y-0 right-0 flex items-center">{direita}</span>}
      </span>
      {dica}
    </label>
  );
}
