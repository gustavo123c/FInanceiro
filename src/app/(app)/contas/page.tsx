import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Check, ChevronRight, CreditCard, Landmark, PiggyBank, Plus, Wallet } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { exigirComDados, saldosDasContas } from "@/lib/dados";
import { dataCurta } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { ContaComSaldo } from "@/lib/tipos-app";

export const metadata: Metadata = { title: "Contas" };

const GRUPOS: { titulo: string; tipos: ContaComSaldo["tipo"][] }[] = [
  { titulo: "Disponível", tipos: ["corrente", "carteira"] },
  { titulo: "Investimentos", tipos: ["investimento"] },
  { titulo: "Cartões de crédito", tipos: ["cartao"] },
];

const ICONES = { corrente: Landmark, carteira: Wallet, investimento: PiggyBank, cartao: CreditCard };

function Situacao({ c }: { c: ContaComSaldo }) {
  // Cartão não parte de um saldo: vale o que foi comprado e o que falta conferir.
  if (c.tipo === "cartao") return c.aConferir > 0 ? null : <span className="text-texto-3">Nada para conferir</span>;
  if (!c.saldoInicial.data) return <span className="text-alerta">Informe o saldo inicial para ver o valor real</span>;
  if (!c.banco) return <span className="text-texto-3">Envie o extrato para conferir com o banco</span>;
  const diferenca = c.banco.saldoNoDia - c.banco.saldo;
  if (diferenca === 0)
    return (
      <span className="text-entrada inline-flex items-center gap-1">
        <Check className="size-3.5" aria-hidden /> Bate com o banco em {dataCurta(c.banco.data)}
      </span>
    );
  return (
    <span className="text-alerta inline-flex items-center gap-1">
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      <span>
        Diferença de <span className="valor">{formatarBRL(Math.abs(diferenca))}</span> para o banco em {dataCurta(c.banco.data)}
      </span>
    </span>
  );
}

async function Conteudo() {
  const { papel, dados: contas } = await exigirComDados((u) => saldosDasContas(u.supabase));
  return (
    <div className="mx-auto max-w-[900px] space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Contas</h1>
          <p className="text-texto-2 text-[13px]">Quanto tem em cada conta hoje, e se bate com o banco.</p>
        </div>
        {papel !== "visualizador" && (
          <Link href="/ajustes#contas" className="btn btn-secundario btn-sm">
            <Plus className="size-4" aria-hidden /> Nova conta
          </Link>
        )}
      </div>
      {GRUPOS.map(({ titulo, tipos }) => {
        const lista = contas.filter((c) => tipos.includes(c.tipo));
        if (!lista.length) return null;
        return (
          <section key={titulo} aria-label={titulo} className="solta">
            <div className="border-borda flex items-baseline justify-between gap-3 border-b pt-4 pb-3">
              <h2 className="titulo-secao">{titulo}</h2>
              <p className="valor text-[24px] leading-none font-medium tracking-[-0.03em] md:text-[28px]">
                {formatarBRL(lista.reduce((s, c) => s + c.saldo, 0))}
              </p>
            </div>
            <ul className="divide-borda divide-y">
              {lista.map((c) => {
                const Icone = ICONES[c.tipo];
                return (
                  <li key={c.id}>
                    <Link href={`/contas/${c.id}`} className="linha-toque toque flex items-center gap-3 py-3.5">
                      <Icone className="text-texto-2 size-5 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="max-w-full truncate text-[15px] font-medium">{c.nome}</span>
                          <span className="valor text-[15px] font-medium">{formatarBRL(c.saldo)}</span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px]">
                          <Situacao c={c} />
                          {c.aConferir > 0 && (
                            <span className="text-texto-2">
                              {c.aConferir} {c.aConferir === 1 ? "item" : "itens"} do extrato para conferir
                            </span>
                          )}
                        </span>
                      </span>
                      <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <p className="text-texto-3 text-[12.5px]">
        O saldo soma os lançamentos pagos até hoje. O que está pendente, na espera ou com data futura fica de fora. No cartão, negativo é o que falta pagar.
      </p>
    </div>
  );
}

export default function PaginaContas() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
