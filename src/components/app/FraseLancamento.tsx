"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { IconeCategoria } from "@/components/Icone";
import { somarDias, formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { montarFrase, type Palavra } from "@/lib/financas/frase";
import { parcelar } from "@/lib/financas/parcelas";
import { normalizar } from "@/lib/financas/texto";
import { FORMAS_PAGAMENTO, type FormaPagamento } from "@/lib/financas/tipos";
import type { DadosApp } from "@/lib/tipos-app";
import { aoTrocarConta, type EstadoLancamento } from "./CamposLancamento";
import { NovaCategoria } from "./novo/NovaCategoria";

const NOMES: Record<Palavra, string> = {
  categoria: "Categoria",
  data: "Data",
  conta: "Conta",
  destino: "Conta de destino",
  forma: "Forma de pagamento",
  parcelas: "Parcelas",
  pessoa: "Pessoa",
};

interface Props {
  estado: EstadoLancamento;
  mudar: (p: Partial<EstadoLancamento>) => void;
  dados: DadosApp;
  hoje: string;
  /** Só na criação: um lançamento que já existe não muda de parcelas. */
  parcelas?: { n: number; mudar: (n: number) => void };
  /** Conta que ainda vai ser paga: a data é o vencimento. */
  aberta?: boolean;
}

/** O lançamento em forma de frase: cada palavra sublinhada abre as opções dela logo abaixo, uma de cada vez. */
export function FraseLancamento({ estado, mudar, dados, hoje, parcelas, aberta: aVencer }: Props) {
  const [aberta, setAberta] = useState<Palavra | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const idPainel = useId();
  const conta = (id: string | null) => dados.contas.find((c) => c.id === id)?.nome ?? null;
  const podeParcelar = !!parcelas && estado.tipo === "saida" && !!estado.data;
  const partes = montarFrase({
    tipo: estado.tipo,
    data: estado.data,
    hoje,
    categoria: dados.categorias.find((c) => c.id === estado.categoriaId)?.nome ?? null,
    conta: conta(estado.contaId),
    destino: conta(estado.contaDestinoId),
    forma: estado.formaPagamento,
    parcelas: podeParcelar ? parcelas.n : null,
    pessoa: estado.pessoa.trim(),
    aberta: aVencer,
  });
  // Trocar o tipo pode tirar da frase a palavra que estava aberta.
  const painel = aberta && partes.some((p) => p.palavra === aberta) ? aberta : null;

  /** Escolheu: fecha as opções e devolve o foco à palavra. */
  const escolher = (p: Partial<EstadoLancamento>) => {
    mudar(p);
    const voltar = painel;
    setAberta(null);
    requestAnimationFrame(() => caixa.current?.querySelector<HTMLElement>(`[data-palavra="${voltar}"]`)?.focus({ preventScroll: true }));
  };

  return (
    <div>
      <div ref={caixa} role="group" aria-label="Detalhes do lançamento" className="frase">
        {partes.map((p, i) =>
          p.palavra ? (
            <span key={p.palavra} className="inline-flex max-w-full items-center">
              <button
                type="button"
                data-palavra={p.palavra}
                data-vazia={p.vazia || undefined}
                aria-expanded={painel === p.palavra}
                aria-controls={painel === p.palavra ? idPainel : undefined}
                aria-label={`${NOMES[p.palavra]}: ${p.texto}`}
                onClick={() => setAberta(painel === p.palavra ? null : p.palavra!)}
                className="frase-palavra"
              >
                <span>{p.texto}</span>
              </button>
              {p.depois}
            </span>
          ) : (
            <span key={i}>{p.texto}</span>
          ),
        )}
      </div>
      {painel && (
        <div id={idPainel} role="group" aria-label={NOMES[painel]} className="frase-opcoes">
          {painel === "categoria" && <Categorias estado={estado} dados={dados} escolher={escolher} />}
          {painel === "data" && <Datas estado={estado} hoje={hoje} mudar={mudar} escolher={escolher} />}
          {(painel === "conta" || painel === "destino") && (
            <div className="flex flex-wrap gap-2">
              {dados.contas
                .filter((c) => painel === "conta" || c.id !== estado.contaId)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="chip"
                    aria-pressed={(painel === "conta" ? estado.contaId : estado.contaDestinoId) === c.id}
                    onClick={() => escolher(painel === "conta" ? aoTrocarConta(estado, c.id, dados.contas) : { contaDestinoId: c.id })}
                  >
                    {c.nome}
                  </button>
                ))}
            </div>
          )}
          {painel === "forma" && (
            <div className="flex flex-wrap gap-2">
              {(Object.entries(FORMAS_PAGAMENTO) as [FormaPagamento, string][]).map(([forma, rotulo]) => (
                <button
                  key={forma}
                  type="button"
                  className="chip"
                  aria-pressed={estado.formaPagamento === forma}
                  onClick={() => escolher({ formaPagamento: estado.formaPagamento === forma ? null : forma })}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          )}
          {painel === "parcelas" && podeParcelar && <Parcelas {...parcelas} total={estado.valorCentavos} data={estado.data!} />}
          {painel === "pessoa" && <Pessoas estado={estado} dados={dados} mudar={mudar} escolher={escolher} />}
        </div>
      )}
    </div>
  );
}

type Escolher = (p: Partial<EstadoLancamento>) => void;

function Categorias({ estado, dados, escolher }: { estado: EstadoLancamento; dados: DadosApp; escolher: Escolher }) {
  const [todas, setTodas] = useState(false);
  const cats = dados.categorias.filter((c) => !c.arquivada || c.id === estado.categoriaId).sort((a, b) => b.usos - a.usos);
  const visiveis = todas ? cats : cats.slice(0, 8);
  // A escolhida sempre aparece, mesmo fora das 8 mais usadas.
  const escolhida = cats.find((c) => c.id === estado.categoriaId);
  if (escolhida && !visiveis.includes(escolhida)) visiveis[visiveis.length - 1] = escolhida;
  return (
    <>
      <div className="grid grid-cols-4 gap-1.5">
        {visiveis.map((c) => {
          const sel = estado.categoriaId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={sel}
              onClick={() => escolher({ categoriaId: sel ? null : c.id, categoriaManual: true })}
              className={`toque flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-center text-[12.5px] leading-tight transition-colors duration-150 ${
                sel ? "bg-marca-suave text-texto ring-marca ring-2" : "text-texto-2 hover:bg-superficie-2"
              }`}
            >
              <span
                className="grid size-10 place-items-center rounded-full md:size-9"
                style={{ background: `color-mix(in srgb, ${c.cor} 18%, transparent)`, color: c.cor }}
              >
                <IconeCategoria nome={c.icone} tipo="saida" className="size-5 md:size-[18px]" />
              </span>
              <span className="line-clamp-2">{c.nome}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {cats.length > 8 && (
          <button type="button" onClick={() => setTodas(!todas)} className="btn btn-fantasma btn-sm">
            {todas ? "Mostrar menos" : `Ver todas (${cats.length})`}
            <ChevronDown className={`size-4 transition-transform ${todas ? "rotate-180" : ""}`} aria-hidden />
          </button>
        )}
        <NovaCategoria total={dados.categorias.length} onCriada={(categoriaId) => escolher({ categoriaId, categoriaManual: true })} />
      </div>
    </>
  );
}

function Datas({
  estado,
  hoje,
  mudar,
  escolher,
}: {
  estado: EstadoLancamento;
  hoje: string;
  mudar: (p: Partial<EstadoLancamento>) => void;
  escolher: Escolher;
}) {
  const id = useId();
  const ontem = somarDias(hoje, -1);
  const naEspera = estado.data === null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="chip" aria-pressed={estado.data === hoje} onClick={() => escolher({ data: hoje })}>
          Hoje
        </button>
        <button type="button" className="chip" aria-pressed={estado.data === ontem} onClick={() => escolher({ data: ontem })}>
          Ontem
        </button>
        {/* Fica aberto: a explicação de "Na espera" aparece logo abaixo. */}
        <button type="button" className="chip" aria-pressed={naEspera} onClick={() => mudar({ data: null })}>
          Na espera
        </button>
        <label htmlFor={id} className="sr-only">
          Outra data
        </label>
        {/* Setas de um dia: corrigir a data com um toque, sem abrir o calendário. */}
        <div className="flex items-center">
          <button
            type="button"
            className="btn btn-fantasma btn-icone"
            aria-label="Dia anterior"
            onClick={() => mudar({ data: somarDias(estado.data ?? hoje, -1) })}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <input
            id={id}
            type="date"
            value={estado.data ?? ""}
            onChange={(e) => mudar({ data: e.target.value || null })}
            className="chip tabular cursor-pointer"
            data-ativo={!naEspera && estado.data !== hoje && estado.data !== ontem}
          />
          <button
            type="button"
            className="btn btn-fantasma btn-icone"
            aria-label="Dia seguinte"
            onClick={() => mudar({ data: somarDias(estado.data ?? hoje, 1) })}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      {naEspera && (
        <p className="text-texto-2 mt-2 text-[13px]">
          Sem data certa, como alguém que te deve. Fica fora dos totais até você marcar que {estado.tipo === "entrada" ? "recebeu" : "pagou"}.
        </p>
      )}
    </>
  );
}

const OPCOES_PARCELAS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24];

/** Compra parcelada: o valor digitado é o total da compra. */
function Parcelas({ n, mudar, total, data }: { n: number; mudar: (n: number) => void; total: number; data: string }) {
  const ultima = parcelar(Math.max(total, 0), n, data).at(-1)!;
  // Uma quantidade fora da lista ("em 7x") também aparece.
  const opcoes = OPCOES_PARCELAS.includes(n) ? OPCOES_PARCELAS : [...OPCOES_PARCELAS, n].sort((a, b) => a - b);
  return (
    <>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Parcelas">
        {opcoes.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={n === x} data-ativo={n === x} onClick={() => mudar(x)} className="chip">
            {x === 1 ? "À vista" : `${x}×`}
          </button>
        ))}
      </div>
      {n > 1 && (
        <p className="text-texto-2 mt-2 text-[13px]" aria-live="polite">
          {total > 0 ? (
            <>
              <span className="valor text-texto">
                {n}× de {formatarBRL(ultima.valorCentavos)}
              </span>
              , uma por mês até {formatarData(ultima.data)}. O valor de cima é o total da compra.
            </>
          ) : (
            "Digite acima o valor total da compra."
          )}
        </p>
      )}
    </>
  );
}

function Pessoas({
  estado,
  dados,
  mudar,
  escolher,
}: {
  estado: EstadoLancamento;
  dados: DadosApp;
  mudar: (p: Partial<EstadoLancamento>) => void;
  escolher: Escolher;
}) {
  const id = useId();
  const termo = normalizar(estado.pessoa);
  const nomes = dados.pessoas.filter((p) => !termo || (normalizar(p.nome).includes(termo) && normalizar(p.nome) !== termo)).slice(0, 8);
  return (
    <>
      <label htmlFor={id} className="sr-only">
        Nome da pessoa ou empresa
      </label>
      <input
        id={id}
        autoFocus
        value={estado.pessoa}
        maxLength={60}
        autoComplete="off"
        placeholder="Nome da pessoa ou empresa"
        onChange={(e) => mudar({ pessoa: e.target.value })}
        onKeyDown={(e) => {
          // Enter termina o nome; quem salva é o botão.
          if (e.key !== "Enter") return;
          e.preventDefault();
          escolher({ pessoa: estado.pessoa });
        }}
        className="campo"
      />
      {nomes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {nomes.map((p) => (
            <button key={p.id} type="button" className="chip" onClick={() => escolher({ pessoa: p.nome })}>
              <span className="max-w-48 truncate">{p.nome}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
