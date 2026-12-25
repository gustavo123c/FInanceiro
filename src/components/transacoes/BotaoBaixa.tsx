"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { darBaixa, desfazerBaixa, desfazerRecebimento, receberDaEspera } from "@/app/acoes-baixa";
import { Folha } from "@/components/ui/Folha";
import { CampoValor } from "@/components/app/CamposLancamento";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { TransacaoVista } from "@/lib/tipos-app";
import { useApp } from "@/components/app/contexto";
import { formatarData, hojeISO, somarDias } from "@/lib/financas/datas";
import { semQueda } from "@/lib/acao-cliente";

/**
 * "Na espera": ao tocar em Recebi (ou Paguei), uma janela pergunta quando e quanto.
 * Valor inteiro: o lançamento ganha a data e passa a contar nos totais.
 * Parte do valor: o recebido entra com a data escolhida e o resto continua na espera.
 * Conta em aberto com vencimento na data: muda só o dia e a situação, sempre no valor inteiro.
 * O aviso traz "Desfazer", que devolve tudo como estava.
 */
export function BotaoBaixa({ t }: { t: TransacaoVista }) {
  const { toast } = useApp();
  const [aberta, setAberta] = useState(false);
  const [data, setData] = useState("");
  const [valor, setValor] = useState(t.valorCentavos);
  const [salvando, setSalvando] = useState(false);
  const entrada = t.tipo === "entrada";
  const rotulo = entrada ? "Recebi" : t.tipo === "investimento" ? "Investi" : t.tipo === "transferencia" ? "Feito" : "Paguei";
  const verbo = entrada ? "recebeu" : t.tipo === "investimento" ? "investiu" : t.tipo === "transferencia" ? "transferiu" : "pagou";
  const hoje = hojeISO();
  const ontem = somarDias(hoje, -1);
  const naEspera = t.data === null;
  const parcial = valor > 0 && valor < t.valorCentavos;

  function abrir() {
    setData(hoje);
    setValor(t.valorCentavos);
    setAberta(true);
  }

  async function confirmar() {
    if (!data || valor <= 0 || valor > t.valorCentavos) return;
    setSalvando(true);
    const quando = data === hoje ? "hoje" : data === ontem ? "ontem" : `em ${formatarData(data)}`;
    if (!naEspera) {
      const b = await semQueda(() => darBaixa(t.id, data));
      setSalvando(false);
      if (!b.ok) return toast({ mensagem: "erro" in b ? b.erro : "Não foi possível salvar agora.", tipo: "erro" });
      setAberta(false);
      return toast({
        mensagem: `${t.descricao}: ${entrada ? "recebido" : "pago"} ${quando}`,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            if (!(await semQueda(() => desfazerBaixa(t.id, b.antes))).ok) toast({ mensagem: "Não foi possível desfazer.", tipo: "erro" });
          },
        },
      });
    }
    const r = await semQueda(() => receberDaEspera(t.id, data, valor, t.valorCentavos));
    setSalvando(false);
    if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível salvar agora.", tipo: "erro" });
    setAberta(false);
    toast({
      mensagem: r.parcial
        ? `${formatarBRL(valor)} ${quando}. Faltam ${formatarBRL(t.valorCentavos - valor)} na espera.`
        : `${t.descricao}: ${entrada ? "recebido" : "feito"} ${quando}. Já conta nos totais.`,
      acao: {
        rotulo: "Desfazer",
        executar: async () => {
          const d = await semQueda(() => desfazerRecebimento(t.id, r.novoId, r.valorAntes));
          if (!d.ok) toast({ mensagem: d.erro, tipo: "erro" });
        },
      },
    });
  }

  return (
    <>
      <button type="button" onClick={abrir} className="btn btn-secundario btn-sm botao-baixa" aria-label={`${rotulo}: ${t.descricao}`}>
        <Check className="size-4" aria-hidden /> <span>{rotulo}</span>
      </button>
      {/* A janela fica dentro da linha no React: os toques nela não podem chegar aos gestos da linha. */}
      <div
        className="contents"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <Folha
          aberta={aberta}
          onFechar={() => setAberta(false)}
          titulo={entrada ? `Recebi${t.pessoa ? ` de ${t.pessoa}` : ""}` : rotulo}
          rodape={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secundario" onClick={() => setAberta(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primario"
                disabled={salvando || !data || valor <= 0 || valor > t.valorCentavos}
                onClick={() => void confirmar()}
              >
                {salvando ? "Salvando…" : parcial ? `Confirmar ${formatarBRL(valor)}` : "Confirmar"}
              </button>
            </div>
          }
        >
          <div className="space-y-5 px-5 pb-5 md:px-6">
            <p className="text-texto-2 text-[14px]">
              {t.descricao} · esperado <span className="valor text-texto">{formatarBRL(t.valorCentavos)}</span>
            </p>
            <div>
              <span className="rotulo">Quando você {verbo}?</span>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="chip" aria-pressed={data === hoje} onClick={() => setData(hoje)}>
                  Hoje
                </button>
                <button type="button" className="chip" aria-pressed={data === ontem} onClick={() => setData(ontem)}>
                  Ontem
                </button>
                <input
                  type="date"
                  aria-label="Outra data"
                  value={data}
                  max={naEspera ? undefined : hoje}
                  onChange={(e) => setData(e.target.value)}
                  className="chip tabular cursor-pointer"
                  data-ativo={data !== hoje && data !== ontem}
                />
              </div>
            </div>
            <div hidden={!naEspera}>
              <CampoValor valor={valor} onValor={setValor} />
              <p className={`mt-2 text-[13px] ${valor > t.valorCentavos ? "text-perigo" : "text-texto-2"}`}>
                {valor > t.valorCentavos
                  ? `Maior que o esperado (${formatarBRL(t.valorCentavos)}).`
                  : parcial
                    ? `Só uma parte: ${formatarBRL(t.valorCentavos - valor)} continuam na espera.`
                    : `Valor inteiro. Se ${verbo} só uma parte, mude o valor: o resto continua na espera.`}
              </p>
            </div>
          </div>
        </Folha>
      </div>
    </>
  );
}
