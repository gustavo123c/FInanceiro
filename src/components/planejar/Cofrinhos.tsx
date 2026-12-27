"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { arquivarCofrinho } from "@/app/acoes-cofrinhos";
import { useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { situacaoDoCofrinho, type SituacaoDoCofrinho } from "@/lib/financas/cofrinhos";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { CofrinhoComSaldo } from "@/lib/dados/cofrinhos";
import { FormCofrinho } from "./FormCofrinho";
import { MoverCofrinho } from "./MoverCofrinho";

function Ritmo({ s, prazo }: { s: SituacaoDoCofrinho; prazo: string | null }) {
  const valor = (c: number) => <span className="valor text-texto font-medium">{formatarBRL(c)}</span>;
  if (s.ritmo === "completo") return <p className="text-entrada text-[14px] font-medium">Objetivo alcançado.</p>;
  if (s.ritmo === "sem-prazo") return <p className="text-texto-2 text-[14px]">Faltam {valor(s.falta)}. Com um prazo, o site diz quanto guardar por mês.</p>;
  if (s.ritmo === "prazo-passou")
    return (
      <p className="text-texto-2 text-[14px]">
        O prazo era {formatarData(prazo)} e faltam {valor(s.falta)}. Edite para escolher outro.
      </p>
    );
  return (
    <p className="text-texto-2 text-[14px] text-pretty">
      Guarde {valor(s.porMes!)} por mês para chegar em {formatarData(prazo)}.{" "}
      {s.ritmo === "atrasado" ? (
        <span className="text-alerta">Está {formatarBRL(s.atraso)} atrás do ritmo.</span>
      ) : (
        <span className="text-entrada">No ritmo.</span>
      )}
    </p>
  );
}

export function Cofrinhos({ cofrinhos, hoje }: { cofrinhos: CofrinhoComSaldo[]; hoje: string }) {
  const { podeEditar } = useApp();
  const [form, setForm] = useState<{ aberto: boolean; editar: CofrinhoComSaldo | null }>({ aberto: false, editar: null });
  const [mover, setMover] = useState<{ aberto: boolean; cofrinho: CofrinhoComSaldo | null; tirar: boolean }>({ aberto: false, cofrinho: null, tirar: false });
  const { pendente, rodar } = useAcao();
  const ativos = cofrinhos.filter((c) => !c.arquivado);
  const arquivados = cofrinhos.filter((c) => c.arquivado);
  const total = ativos.reduce((s, c) => s + c.guardado, 0);
  return (
    <div className="mx-auto max-w-[760px] space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Cofrinhos</h1>
          <p className="text-texto-2 text-[13px]">
            {ativos.length ? (
              <>
                <span className="valor">{formatarBRL(total)}</span> guardados ao todo.
              </>
            ) : (
              "Um objetivo, um valor e um prazo."
            )}
          </p>
        </div>
        {podeEditar && ativos.length > 0 && (
          <button type="button" className="btn btn-primario shrink-0" onClick={() => setForm({ aberto: true, editar: null })}>
            <Plus className="size-4" aria-hidden /> Novo
          </button>
        )}
      </div>

      {ativos.length === 0 && (
        <section className="painel">
          <h2 className="titulo-secao">Para que você quer juntar?</h2>
          <p className="text-texto-2 mt-2 text-[15px] text-pretty">
            Escreva como “viagem, R$ 2.000 até julho”. O site calcula quanto guardar por mês e avisa se você sair do ritmo.
          </p>
          {podeEditar && (
            <button type="button" className="btn btn-primario mt-4" onClick={() => setForm({ aberto: true, editar: null })}>
              <Plus className="size-4" aria-hidden /> Criar cofrinho
            </button>
          )}
        </section>
      )}

      {ativos.map((c) => {
        const s = situacaoDoCofrinho(c, c.guardado, hoje);
        const pct = Math.floor(s.fracao * 100);
        return (
          <section key={c.id} className="painel" aria-label={c.nome}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="titulo-secao min-w-0 truncate">{c.nome}</h2>
              <span className="text-texto-2 shrink-0 text-[14px]">{pct}%</span>
            </div>
            <p className="mt-2">
              <span className="valor text-[30px] leading-tight font-semibold tracking-tight">{formatarBRL(c.guardado)}</span>{" "}
              <span className="text-texto-2 text-[14px] whitespace-nowrap">
                de <span className="valor">{formatarBRL(c.objetivoCentavos)}</span>
              </span>
            </p>
            <div
              className="bg-superficie-3 my-3 h-2 rounded-full"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={`Guardado em ${c.nome}`}
            >
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${s.fracao * 100}%`, background: s.ritmo === "completo" ? "var(--entrada)" : "var(--marca)" }}
              />
            </div>
            <Ritmo s={s} prazo={c.prazo} />
            {podeEditar && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-secundario" onClick={() => setMover({ aberto: true, cofrinho: c, tirar: false })}>
                  Guardar
                </button>
                <button
                  type="button"
                  className="btn btn-fantasma"
                  disabled={c.guardado <= 0}
                  onClick={() => setMover({ aberto: true, cofrinho: c, tirar: true })}
                >
                  Retirar
                </button>
                <button type="button" className="btn btn-fantasma" onClick={() => setForm({ aberto: true, editar: c })}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn-fantasma"
                  disabled={pendente}
                  onClick={() => rodar(() => arquivarCofrinho(c.id, true), `${c.nome} arquivado. Os lançamentos continuam.`)}
                >
                  Arquivar
                </button>
              </div>
            )}
          </section>
        );
      })}

      {arquivados.length > 0 && (
        <details className="dobra">
          <summary className="flex min-h-12 cursor-pointer items-center text-[14px] font-medium">Arquivados ({arquivados.length})</summary>
          <ul className="divide-borda divide-y">
            {arquivados.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-3 py-2 text-[15px]">
                <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                <span className="valor text-texto-2">{formatarBRL(c.guardado)}</span>
                {podeEditar && (
                  <button
                    type="button"
                    className="btn btn-fantasma"
                    disabled={pendente}
                    onClick={() => rodar(() => arquivarCofrinho(c.id, false), `${c.nome} de volta`)}
                  >
                    Reabrir
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <FormCofrinho {...form} hoje={hoje} onFechar={() => setForm((f) => ({ ...f, aberto: false }))} />
      <MoverCofrinho {...mover} onFechar={() => setMover((m) => ({ ...m, aberto: false }))} />
    </div>
  );
}
