import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { bancosDisponiveis } from "@/lib/bancos/indice";
import { PendenciasDaConta } from "@/components/contas/Pendencias";
import { conciliacaoDaConta, exigirComDados, saldosDasContas, type DadosConciliacao } from "@/lib/dados";

export const metadata: Metadata = { title: "Conciliação" };

async function Conteudo() {
  const { dados: pendencias, empresa } = await exigirComDados(async ({ supabase }) => {
    const contas = (await saldosDasContas(supabase, undefined, { arquivadas: true })).filter((c) => c.aConferir > 0);
    const telas = await Promise.all(contas.map((c) => conciliacaoDaConta(supabase, c)));
    return telas.filter((d): d is DadosConciliacao => !!d);
  });
  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div>
        <h1 className="titulo-pagina">Conciliação</h1>
        <p className="text-texto-2 text-[13px]">O que veio do banco e ainda não foi ligado a um lançamento. Nada daqui é conciliado sem você confirmar.</p>
      </div>
      {pendencias.length === 0 ? (
        <div className="solta vazio">
          <span className="vazio-icone">
            <CheckCheck className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nada pendente</p>
          <p className="text-texto-2 text-[13px]">Quando entrar um extrato novo, o que faltar conciliar aparece aqui.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link href="/contas" className="btn btn-secundario btn-sm">
              Ver contas
            </Link>
            {bancosDisponiveis(empresa.id) && (
              <Link href="/bancos" className="btn btn-secundario btn-sm">
                Sincronizar bancos
              </Link>
            )}
          </div>
        </div>
      ) : (
        pendencias.map((d) => (
          <PendenciasDaConta key={d.conta.id} conta={d.conta} pendentes={d.pendentes} candidatos={d.candidatos} negados={d.negados} desde={d.desde} />
        ))
      )}
    </div>
  );
}

export default function PaginaConciliacao() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
