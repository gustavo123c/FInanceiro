"use client";

import { movimentoReduzido } from "@/lib/preferencias";
import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { hojeISO, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { interpretarTexto } from "@/lib/financas/texto-livre";
import { LINHAS_INICIAIS, type Linha } from "./dados";
import { Numero } from "@/components/ui/Numero";

const LIMITE = 100_000_000; // R$ 1 milhão: só para o exemplo caber na tela
const VISIVEIS = 5;
const EXEMPLO = "uber 24,50";
const SUGESTOES = ["mercado 187,40", "recebi 65 do caio ontem", "gasolina 80 sábado"];

type Livro = { linhas: Linha[]; saldo: number; lancados: number; lancar: (l: Omit<Linha, "id" | "saldo">) => void };
const Contexto = createContext<Livro | null>(null);
function useLivro() {
  const livro = useContext(Contexto);
  if (!livro) throw new Error("useLivro precisa do ProvedorLivro");
  return livro;
}

/** O que o visitante lança no topo continua valendo até o fim da página. Nada sai do navegador. */
export function ProvedorLivro({ children }: { children: ReactNode }) {
  const [linhas, setLinhas] = useState(LINHAS_INICIAIS);
  const lancar = useCallback((l: Omit<Linha, "id" | "saldo">) => setLinhas((a) => [{ ...l, id: `v${a.length}`, saldo: a[0].saldo + l.valor }, ...a]), []);
  const valor = useMemo(() => ({ linhas, saldo: linhas[0].saldo, lancados: linhas.length - LINHAS_INICIAIS.length, lancar }), [linhas, lancar]);
  return <Contexto value={valor}>{children}</Contexto>;
}

function ler(texto: string) {
  const l = interpretarTexto(texto, hojeISO());
  if (!l) return null;
  const hoje = hojeISO();
  const [, m, d] = l.data.split("-");
  return {
    dia: l.data === hoje ? "Hoje" : l.data === somarDias(hoje, -1) ? "Ontem" : `${d}/${m}`,
    descricao: l.descricao.slice(0, 40),
    categoria: l.tipo === "entrada" ? "Entrada" : l.tipo === "investimento" ? "Investimento" : (l.categoria ?? "Sem categoria"),
    valor: l.valorCentavos === null ? null : l.tipo === "entrada" ? l.valorCentavos : -l.valorCentavos,
  };
}

const comSinal = (v: number) => formatarBRL(v, { sinal: true });

export function LivroVivo() {
  const { linhas, saldo, lancar } = useLivro();
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const papel = useRef<HTMLOListElement>(null);
  const topo = useRef(linhas[0].id);
  const mostrou = useRef(false);
  const pararExemplo = useRef<(() => void) | null>(null);

  const previa = texto ? ler(texto) : null;

  const registrar = useCallback(
    (frase: string) => {
      const l = ler(frase);
      if (!l) return setAviso("Escreva um gasto, por exemplo: uber 24,50");
      if (!l.valor) return setAviso("Faltou o valor. Por exemplo: uber 24,50");
      if (Math.abs(l.valor) > LIMITE) return setAviso("Neste exemplo o limite é de R$ 1 milhão.");
      lancar({ ...l, valor: l.valor });
      setAviso(null);
      setTexto("");
      setAnuncio(`${l.descricao}, ${l.categoria}, ${comSinal(l.valor)} lançado.`);
    },
    [lancar],
  );

  // O papel anda uma linha para baixo quando entra um lançamento. Se outro entrar antes de parar, continua de onde está.
  useLayoutEffect(() => {
    const el = papel.current;
    if (!el || topo.current === linhas[0].id) return;
    topo.current = linhas[0].id;
    if (movimentoReduzido()) return;
    const y = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
    el.getAnimations().forEach((a) => a.cancel());
    const altura = el.firstElementChild?.getBoundingClientRect().height ?? 0;
    el.animate([{ transform: `translateY(${y - altura}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }, [linhas]);

  // Uma demonstração só, na chegada. Para assim que a pessoa encosta no campo.
  useEffect(() => {
    // Ao voltar para a página, o navegador traz o que já estava nela: não lança o exemplo de novo.
    if (mostrou.current || movimentoReduzido()) return;
    let t: ReturnType<typeof setTimeout>;
    let n = 0;
    const passo = () => {
      mostrou.current = true;
      n++;
      setTexto(EXEMPLO.slice(0, n));
      if (n < EXEMPLO.length) t = setTimeout(passo, EXEMPLO[n] === " " ? 150 : 75);
      else
        t = setTimeout(() => {
          pararExemplo.current = null;
          registrar(EXEMPLO);
        }, 750);
    };
    t = setTimeout(passo, 1100);
    const parar = () => {
      clearTimeout(t);
      pararExemplo.current = null;
      setTexto("");
    };
    pararExemplo.current = parar;
    return () => pararExemplo.current?.();
  }, [registrar]);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    // "Lançar" no meio da demonstração lança o exemplo inteiro, não o pedaço já escrito.
    const frase = pararExemplo.current && texto ? EXEMPLO : texto;
    pararExemplo.current?.();
    registrar(frase);
  };

  return (
    <div className="livro">
      <form className="livro-campo" onSubmit={enviar}>
        <label htmlFor="lancar" className="sr-only">
          Escreva um gasto para testar
        </label>
        <input
          id="lancar"
          value={texto}
          onPointerDown={() => pararExemplo.current?.()}
          onFocus={() => pararExemplo.current?.()}
          onChange={(e) => {
            pararExemplo.current?.();
            setTexto(e.target.value);
            setAviso(null);
          }}
          placeholder="uber 24,50"
          maxLength={80}
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="done"
          aria-describedby="livro-aviso"
        />
        <button className="ini-botao" data-ima>
          Lançar
        </button>
      </form>

      <p id="livro-aviso" className="livro-dica" role={aviso ? "alert" : undefined}>
        {aviso ?? (
          <>
            Funciona de verdade, pode testar:{" "}
            {SUGESTOES.map((s, i) => (
              <Fragment key={s}>
                <span className="whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      pararExemplo.current?.();
                      registrar(s);
                    }}
                  >
                    {s}
                  </button>
                  {i < SUGESTOES.length - 1 && ","}
                </span>{" "}
              </Fragment>
            ))}
          </>
        )}
      </p>

      <div className="livro-saldo">
        <span>Saldo</span>
        <Numero centavos={saldo} />
      </div>

      <div className="livro-linha livro-previa" data-vazia={previa ? undefined : ""} aria-hidden>
        <span>{previa?.dia ?? "Hoje"}</span>
        <span>{previa?.descricao ?? "Descrição"}</span>
        <span>{previa?.categoria ?? "Categoria"}</span>
        <span>{previa?.valor ? comSinal(previa.valor) : "Valor"}</span>
        <span>{previa?.valor ? formatarBRL(saldo + previa.valor) : "Saldo"}</span>
      </div>

      <div className="livro-janela">
        <ol ref={papel} aria-label="Últimos lançamentos do exemplo">
          {linhas.slice(0, VISIVEIS + 1).map((l, i) => (
            <li key={l.id} className="livro-linha" data-nova={l.id.startsWith("v") && i === 0 ? "" : undefined} aria-hidden={i >= VISIVEIS || undefined}>
              <span>{l.dia}</span>
              <span>{l.descricao}</span>
              <span>{l.categoria}</span>
              <span className={l.valor > 0 ? "text-entrada" : undefined}>{comSinal(l.valor)}</span>
              <span>{formatarBRL(l.saldo)}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="sr-only" aria-live="polite">
        {anuncio}
      </p>
    </div>
  );
}

/** O número do fim é o mesmo do topo, com tudo que a pessoa lançou no caminho. */
export function SaldoFinal() {
  const { saldo, lancados } = useLivro();
  return (
    <>
      <p className="fecho-conta">
        {lancados === 0
          ? "O saldo deste exemplo é"
          : `Com ${lancados === 1 ? "1 lançamento feito" : `${lancados} lançamentos feitos`} nesta página, o saldo do exemplo é`}
      </p>
      <Numero centavos={saldo} className="fecho-numero" />
    </>
  );
}
