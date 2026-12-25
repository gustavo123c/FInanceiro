"use client";

import Link from "next/link";
import { Users } from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { PilhaAvatares } from "@/components/ui/Equipe";
import { useApp } from "./contexto";
import { SeletorEmpresa } from "./SeletorEmpresa";
import { useTelas } from "./telas";

const LINHA = "toque flex min-h-12 w-full items-center gap-3 text-left text-[16px]";

/** Celular: tudo o que não cabe na barra de baixo, nos mesmos grupos da lateral do computador. */
export function Mais({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const { dados, abrirCompartilhar } = useApp();
  const grupos = useTelas().slice(1);
  return (
    <Folha aberta={aberta} onFechar={onFechar} titulo="Mais">
      <div className="space-y-5 px-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <SeletorEmpresa aoTrocar={onFechar} />
        {grupos.map((g) => (
          <section key={g.titulo} aria-label={g.titulo ?? undefined}>
            <h3 className="sobrelinha pb-1">{g.titulo}</h3>
            <ul className="divide-borda border-borda divide-y border-t">
              {g.telas.map((t) => (
                <li key={t.chave}>
                  <Link
                    href={t.href}
                    onClick={onFechar}
                    aria-current={t.ativa ? "page" : undefined}
                    className={`${LINHA} ${t.ativa ? "text-marca font-medium" : ""}`}
                  >
                    <t.Icone className={`size-5 shrink-0 ${t.ativa ? "" : "text-texto-3"}`} strokeWidth={1.8} aria-hidden />
                    <span className="flex-1">{t.rotulo}</span>
                    {t.contagem > 0 && <span className="valor text-texto-2 text-[14px]">{t.contagem}</span>}
                  </Link>
                </li>
              ))}
              {g.titulo === "Empresa" && (
                <li>
                  <button
                    type="button"
                    className={LINHA}
                    onClick={() => {
                      onFechar();
                      abrirCompartilhar();
                    }}
                  >
                    <Users className="text-texto-3 size-5 shrink-0" strokeWidth={1.8} aria-hidden />
                    <span className="flex-1">Equipe e acesso</span>
                    <PilhaAvatares membros={dados.equipe} max={3} tamanho={22} />
                  </button>
                </li>
              )}
            </ul>
          </section>
        ))}
      </div>
    </Folha>
  );
}
