"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, X } from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { racharLancamento } from "@/app/acoes-baixa";
import { formatarBRL, parseValorBR } from "@/lib/financas/dinheiro";
import { partesDoRacha } from "@/lib/financas/racha";
import { capitalizar, normalizar } from "@/lib/financas/texto";
import type { TransacaoVista } from "@/lib/tipos-app";
import { useApp } from "./contexto";
import { semQueda } from "@/lib/acao-cliente";

/** Rachar um gasto: escolhe as pessoas, divide (igual ou valores diferentes) e cada parte vira "a receber". */
export function Racha({ transacao, onFechar }: { transacao: TransacaoVista | null; onFechar: () => void }) {
  return (
    <Folha aberta={!!transacao} onFechar={onFechar} titulo="Rachar a conta">
      {transacao && <Conteudo key={transacao.id} t={transacao} onFechar={onFechar} />}
    </Folha>
  );
}

function Conteudo({ t, onFechar }: { t: TransacaoVista; onFechar: () => void }) {
  const { dados, toast } = useApp();
  const router = useRouter();
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [nova, setNova] = useState("");
  const [eu, setEu] = useState(true);
  const [igual, setIgual] = useState(true);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [envioId] = useState(() => crypto.randomUUID());
  const [salvando, iniciar] = useTransition();
  const total = t.valorCentavos;

  const conhecidas = [...new Set([...dados.pessoas.map((p) => p.nome), ...escolhidas])];
  const alternar = (nome: string) => {
    setErro(null);
    setEscolhidas((e) => (e.includes(nome) ? e.filter((x) => x !== nome) : [...e, nome]));
  };
  function adicionar() {
    const nome = capitalizar(nova.trim());
    if (!nome) return;
    const existente = conhecidas.find((n) => normalizar(n) === normalizar(nome));
    const final = existente ?? nome;
    if (!escolhidas.includes(final)) setEscolhidas((e) => [...e, final]);
    setNova("");
  }

  const iguais = partesDoRacha(total, escolhidas, eu);
  const partes = igual
    ? iguais
    : escolhidas.map((pessoa, i) => ({
        pessoa,
        valorCentavos: valores[pessoa] !== undefined ? (parseValorBR(valores[pessoa]) ?? 0) : iguais[i].valorCentavos,
      }));
  const somaDeles = partes.reduce((s, p) => s + p.valorCentavos, 0);
  const minhaParte = total - somaDeles;
  const excede = somaDeles > total;

  function salvar() {
    if (!escolhidas.length) return setErro("Escolha pelo menos uma pessoa.");
    if (partes.some((p) => p.valorCentavos <= 0)) return setErro("Toda parte precisa de um valor maior que zero.");
    if (excede) return setErro("As partes somam mais do que o gasto.");
    iniciar(async () => {
      const r = await semQueda(() => racharLancamento({ envioId, transacaoId: t.id, partes }));
      if (!r.ok) return setErro("erro" in r ? r.erro : "Não foi possível rachar.");
      navigator.vibrate?.(15);
      onFechar();
      toast({ mensagem: r.mensagem, acao: { rotulo: "Cobrar", executar: () => router.push("/transacoes?fila=espera") }, duracao: 8000 });
    });
  }

  return (
    <div className="space-y-5 px-5 pt-1 pb-5 md:px-6">
      <div className="bg-superficie-2 flex items-center justify-between gap-3 rounded-xl px-4 py-3">
        <span className="min-w-0 truncate text-[14px] font-medium">{t.descricao}</span>
        <span className="valor shrink-0 text-[15px]">{formatarBRL(total)}</span>
      </div>

      <fieldset>
        <legend className="rotulo">Com quem?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {conhecidas.map((nome) => {
            const ativo = escolhidas.includes(nome);
            return (
              <button key={nome} type="button" className="chip min-h-11 md:min-h-9" data-ativo={ativo} aria-pressed={ativo} onClick={() => alternar(nome)}>
                {ativo && <Check className="size-3.5" aria-hidden />} {nome}
              </button>
            );
          })}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            adicionar();
          }}
        >
          <label htmlFor="racha-nova" className="sr-only">
            Outra pessoa
          </label>
          <input
            id="racha-nova"
            className="campo h-11 md:h-9"
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            placeholder="Outra pessoa"
            maxLength={60}
          />
          <button type="submit" className="btn btn-secundario btn-icone size-11 shrink-0 md:size-9" aria-label="Adicionar pessoa" disabled={!nova.trim()}>
            <Plus className="size-4" aria-hidden />
          </button>
        </form>
      </fieldset>

      <label className="flex min-h-11 items-center gap-3 text-[14px]">
        <input type="checkbox" className="size-5" checked={eu} onChange={(e) => setEu(e.target.checked)} />
        Eu também entro na divisão
      </label>

      {escolhidas.length > 0 && (
        <div>
          <div className="bg-superficie-2 inline-flex rounded-lg p-0.5" role="radiogroup" aria-label="Como dividir">
            {[
              [true, "Partes iguais"],
              [false, "Valores diferentes"],
            ].map(([v, rotulo]) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={igual === v}
                className={`h-9 rounded-md px-3 text-[13px] ${igual === v ? "bg-superficie font-medium shadow-sm" : "text-texto-2"}`}
                onClick={() => setIgual(v as boolean)}
              >
                {rotulo as string}
              </button>
            ))}
          </div>
          <ul className="divide-borda mt-3 divide-y">
            {partes.map((p, i) => (
              <li key={p.pessoa} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[14px]">{p.pessoa}</span>
                {igual ? (
                  <span className="valor text-entrada text-[14px]">{formatarBRL(p.valorCentavos)}</span>
                ) : (
                  <input
                    className="campo valor h-10 w-32 text-right"
                    inputMode="decimal"
                    aria-label={`Parte de ${p.pessoa}`}
                    value={valores[p.pessoa] ?? (iguais[i].valorCentavos / 100).toFixed(2).replace(".", ",")}
                    onChange={(e) => setValores((v) => ({ ...v, [p.pessoa]: e.target.value }))}
                  />
                )}
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-11 md:size-9"
                  aria-label={`Tirar ${p.pessoa}`}
                  onClick={() => alternar(p.pessoa)}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
            <li className="text-texto-2 flex items-center justify-between py-2 text-[14px]">
              <span>{eu ? "Sua parte" : "Fica com você"}</span>
              <span className={`valor ${excede ? "text-perigo" : ""}`}>{formatarBRL(Math.max(0, minhaParte))}</span>
            </li>
          </ul>
          {igual && eu && escolhidas.length > 0 && (
            <p className="text-texto-3 text-[12px]">
              {formatarBRL(total)} ÷ {escolhidas.length + 1} pessoas
              {total % (escolhidas.length + 1) ? "; os centavos que sobram ficam nas primeiras partes." : "."}
            </p>
          )}
        </div>
      )}

      {erro && (
        <p role="alert" className="text-perigo text-[13px]">
          {erro}
        </p>
      )}
      <p className="text-texto-3 text-[12px]">
        Cada parte vai para “Quem te deve”, com cobrança por WhatsApp e Pix. O gasto continua com o valor inteiro que você pagou.
      </p>
      <button type="button" className="btn btn-primario h-11 w-full" onClick={salvar} disabled={salvando || !escolhidas.length}>
        {salvando
          ? "Salvando…"
          : escolhidas.length
            ? `Rachar com ${escolhidas.length} ${escolhidas.length === 1 ? "pessoa" : "pessoas"}`
            : "Escolha com quem rachar"}
      </button>
    </div>
  );
}
