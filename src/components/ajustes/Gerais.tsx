"use client";

import { limparPaginasOffline } from "@/lib/fila-offline";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, KeyRound, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { sair } from "@/app/acoes-sessao";
import { exportarTudo, salvarCartao, salvarNome } from "@/app/acoes-ajustes";
import { copiaCompleta } from "@/app/acoes-seguranca";
import type { ModoCartao } from "@/lib/financas/tipos";
import {
  aplicarDensidade,
  aplicarMovimento,
  aplicarTema,
  alternarPrivado,
  assinarPreferencias,
  lerDensidade,
  lerMovimento,
  lerTema,
  movimentoReduzido,
  privadoAtivo,
  type Densidade,
  type Movimento,
  type Tema,
} from "@/lib/preferencias";
import { baixar, paraCSV, paraXLSX } from "@/lib/exportar";
import { hojeISO } from "@/lib/financas/datas";
import { SeletorModoCartao } from "@/app/(app)/ajustes/ModoCartao";
import { ExcluirConta } from "@/app/(app)/ajustes/ExcluirConta";
import { useApp } from "@/components/app/contexto";
import { OPCOES_DIA, Secao, useAcao } from "./comum";

export function SecaoConta() {
  const { dados } = useApp();
  const [nome, setNome] = useState(dados.perfil.nome ?? "");
  const { pendente, rodar } = useAcao();
  return (
    <Secao id="conta" titulo="Minha conta" descricao="Seu nome aparece para a equipe nos comentários e nas atribuições.">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(() => salvarNome(nome), "Nome salvo");
        }}
      >
        <label className="block">
          <span className="rotulo">Como quer ser chamado</span>
          <div className="mt-1 flex gap-2">
            <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Seu nome" />
            <button className="btn btn-secundario" disabled={pendente || nome === (dados.perfil.nome ?? "")}>
              Salvar
            </button>
          </div>
        </label>
        <div>
          <span className="rotulo">{dados.email?.endsWith("@meusgastos.local") ? "Usuário de acesso" : "E-mail"}</span>
          <p className="mt-1 flex h-9 items-center truncate font-mono text-[13.5px]">{dados.email?.replace("@meusgastos.local", "")}</p>
        </div>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/nova-senha" className="btn btn-secundario">
          <KeyRound className="size-4" aria-hidden /> Alterar senha
        </Link>
        <form action={sair} onSubmit={() => void limparPaginasOffline()}>
          <button className="btn btn-secundario">
            <LogOut className="size-4" aria-hidden /> Sair
          </button>
        </form>
      </div>
    </Secao>
  );
}

export function SecaoCartao() {
  const { dados } = useApp();
  const p = dados.perfil;
  const [modo, setModo] = useState<ModoCartao>(p.modo_cartao);
  const [fech, setFech] = useState<number | null>(p.cartao_dia_fechamento);
  const [venc, setVenc] = useState<number | null>(p.cartao_dia_vencimento);
  const { pendente, rodar } = useAcao();
  const mudou = modo !== p.modo_cartao || fech !== p.cartao_dia_fechamento || venc !== p.cartao_dia_vencimento;
  return (
    <Secao id="cartao" titulo="Cartão de crédito" descricao="Como o cartão entra nos seus gastos. Isso evita contar a mesma compra duas vezes.">
      <SeletorModoCartao nome="modo-cartao" valor={modo} aoMudar={setModo} />
      <div className="mt-4 flex flex-wrap items-end gap-4">
        {(
          [
            ["Fecha no dia", fech, setFech],
            ["Vence no dia", venc, setVenc],
          ] as const
        ).map(([rotulo, v, set]) => (
          <label key={rotulo} className="block">
            <span className="rotulo">{rotulo}</span>
            <select className="campo mt-1 w-36" value={v ?? ""} onChange={(e) => set(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Não informar</option>
              {OPCOES_DIA.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          type="button"
          className="btn btn-primario"
          disabled={!mudou || pendente}
          onClick={() => rodar(() => salvarCartao({ modo, fechamento: fech, vencimento: venc }), "Cartão atualizado. Os totais já foram recalculados.")}
        >
          Salvar
        </button>
      </div>
      <p className="text-texto-3 mt-2 text-[12px]">Com o vencimento, a fatura aparece em “O que vence nos próximos dias” no Início.</p>
    </Secao>
  );
}

export function SecaoAparencia() {
  // Preferências lidas do navegador e atualizadas pelo evento "preferencias" (sem efeito + setState).
  const tema = useSyncExternalStore<Tema>(assinarPreferencias, lerTema, () => "sistema");
  const dens = useSyncExternalStore<Densidade>(assinarPreferencias, lerDensidade, () => "confortavel");
  const privado = useSyncExternalStore(assinarPreferencias, privadoAtivo, () => false);
  const movimento = useSyncExternalStore<Movimento>(assinarPreferencias, lerMovimento, () => "sistema");
  const parado = useSyncExternalStore(assinarPreferencias, movimentoReduzido, () => false);
  const TEMAS: { v: Tema; r: string; I: typeof Sun }[] = [
    { v: "sistema", r: "Automático", I: Monitor },
    { v: "claro", r: "Claro", I: Sun },
    { v: "escuro", r: "Escuro", I: Moon },
  ];
  return (
    <Secao id="aparencia" titulo="Aparência" descricao="Fica salvo neste navegador.">
      <div className="space-y-5">
        <div>
          <span className="rotulo">Tema</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {TEMAS.map(({ v, r, I }) => (
              <button key={v} type="button" className="chip" aria-pressed={tema === v} onClick={() => aplicarTema(v)}>
                <I className="size-4" aria-hidden /> {r}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="rotulo">Animações</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["sistema", "Igual ao aparelho"],
                ["completo", "Ligadas"],
                ["reduzido", "Desligadas"],
              ] as const
            ).map(([v, r]) => (
              <button key={v} type="button" className="chip" aria-pressed={movimento === v} onClick={() => aplicarMovimento(v)}>
                {r}
              </button>
            ))}
          </div>
          {movimento === "sistema" && parado && (
            <p className="text-texto-3 mt-2 text-[12.5px]">Seu aparelho pede menos movimento, por isso elas estão paradas. Escolha “Ligadas” para ver.</p>
          )}
        </div>
        <div>
          <span className="rotulo">Densidade da lista</span>
          <div className="mt-2 flex gap-2">
            {(
              [
                ["confortavel", "Confortável"],
                ["compacta", "Compacta"],
              ] as const
            ).map(([v, r]) => (
              <button key={v} type="button" className="chip" aria-pressed={dens === v} onClick={() => aplicarDensidade(v)}>
                {r}
              </button>
            ))}
          </div>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block text-[14px] font-medium">Esconder valores</span>
            <span className="text-texto-2 block text-[13px]">
              Borra os números para usar em público. Atalho: <kbd>⇧H</kbd>
            </span>
          </span>
          <input type="checkbox" role="switch" className="size-5 accent-[var(--marca)]" checked={privado} onChange={() => alternarPrivado()} />
        </label>
      </div>
    </Secao>
  );
}

export function SecaoDados() {
  const { dados, toast } = useApp();
  const [ocupado, setOcupado] = useState<string | null>(null);
  async function copia() {
    setOcupado("json");
    try {
      const r = await copiaCompleta();
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      baixar(`saldo-copia-completa-${hojeISO()}.json`, r.json, "application/json;charset=utf-8");
      toast({ mensagem: `Cópia completa baixada (${r.linhas} registros)` });
    } catch {
      toast({ mensagem: "Não foi possível baixar a cópia.", tipo: "erro" });
    } finally {
      setOcupado(null);
    }
  }
  async function exportar(formato: "csv" | "xlsx") {
    setOcupado(formato);
    try {
      const ts = await exportarTudo();
      const nome = `meus-gastos-${hojeISO()}.${formato}`;
      if (formato === "csv") baixar(nome, paraCSV(ts));
      else baixar(nome, await paraXLSX(ts));
      toast({ mensagem: `${ts.length} lançamentos exportados` });
    } catch {
      toast({ mensagem: "Não foi possível exportar.", tipo: "erro" });
    } finally {
      setOcupado(null);
    }
  }
  return (
    <Secao id="dados" titulo="Seus dados" descricao="Leve tudo com você quando quiser, ou traga de outro lugar.">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secundario" disabled={!!ocupado} onClick={() => exportar("csv")}>
          <Download className="size-4" aria-hidden /> {ocupado === "csv" ? "Exportando…" : "Exportar CSV"}
        </button>
        <button type="button" className="btn btn-secundario" disabled={!!ocupado} onClick={() => exportar("xlsx")}>
          <Download className="size-4" aria-hidden /> {ocupado === "xlsx" ? "Exportando…" : "Exportar Excel"}
        </button>
        <button type="button" className="btn btn-secundario" disabled={!!ocupado} onClick={copia}>
          <Download className="size-4" aria-hidden /> {ocupado === "json" ? "Montando…" : "Cópia completa (backup)"}
        </button>
        <Link href="/adicionar/planilha" className="btn btn-secundario">
          <FileSpreadsheet className="size-4" aria-hidden /> Importar CSV, Excel ou OFX
        </Link>
      </div>
      <p className="text-texto-3 mt-3 text-[12.5px]">
        Além disso, o Saldo guarda sozinho uma cópia de segurança de tudo toda semana (as 8 últimas ficam guardadas).
      </p>
      {dados.ia && (
        <p className="text-texto-2 mt-2 text-[12.5px]">
          Este site usa a IA da Anthropic: as fotos de comprovantes que você compartilha com o Saldo e as perguntas abertas do “Pergunte” (com um resumo dos
          seus lançamentos) são enviadas para ela.
        </p>
      )}
    </Secao>
  );
}

export function SecaoPerigo({ pedirSenha }: { pedirSenha: boolean }) {
  return (
    <Secao id="perigo" titulo="Zona de perigo" descricao="Apaga sua conta e todos os dados deste site, conforme a LGPD.">
      <ExcluirConta pedirSenha={pedirSenha} />
    </Secao>
  );
}
