"use client";

import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Atalho } from "@/lib/financas/atalhos";
import { BotaoMicrofone, useVoz } from "../Voz";
import type { TipoMovimento } from "@/lib/financas/tipos";

const EXEMPLOS: Record<TipoMovimento, string> = {
  saida: "uber 24,50 ontem",
  entrada: "recebi 500 da Ana",
  transferencia: "reserva do mês 300",
  investimento: "tesouro 200",
};

/** "O que foi?": escrever, falar, colar um comprovante ou repetir um lançamento de sempre. */
export function CampoTexto({
  chave,
  texto,
  tipo,
  voz,
  atalhos,
  ajuda,
  onEscrever,
  onColar,
  onAtalho,
}: {
  /** Muda para o campo ganhar o foco de novo */
  chave: number;
  texto: string;
  tipo: TipoMovimento;
  voz: ReturnType<typeof useVoz>;
  atalhos: Atalho[];
  /** O que o site entendeu do texto */
  ajuda: string | null;
  onEscrever: (texto: string) => void;
  onColar: (e: React.ClipboardEvent<HTMLInputElement>) => void;
  onAtalho: (a: Atalho) => void;
}) {
  return (
    <div>
      <label htmlFor="texto-lancamento" className="rotulo">
        O que foi?
      </label>
      <div className="border-borda-forte focus-within:border-marca mt-1 flex items-center gap-2 border-b-2">
        <input
          key={chave}
          id="texto-lancamento"
          onPaste={onColar}
          autoFocus
          data-foco
          value={texto}
          onChange={(e) => onEscrever(e.target.value)}
          maxLength={160}
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby="ajuda-lancamento"
          placeholder={voz.ouvindo ? "Fale agora…" : EXEMPLOS[tipo]}
          className="placeholder:text-texto-3 h-12 min-w-0 flex-1 bg-transparent text-[20px] font-medium outline-none"
        />
        {voz.suportado && (!texto || voz.ouvindo) && <BotaoMicrofone ouvindo={voz.ouvindo} onClick={voz.ouvindo ? voz.parar : voz.iniciar} className="-mr-2" />}
      </div>
      {/* Um espaço só, de altura fixa: a janela não pula enquanto a pessoa digita. */}
      <div className="mt-2 flex min-h-11 items-center">
        {atalhos.length > 0 ? (
          <div className="trilho -mx-5 flex gap-2 overflow-x-auto px-5 md:-mx-6 md:px-6" role="group" aria-label="Repetir um de sempre">
            {atalhos.map((a) => (
              <button key={a.descricao} type="button" onClick={() => onAtalho(a)} className="chip shrink-0">
                <span className="max-w-[9rem] truncate">{a.descricao}</span>
                {a.valorCentavos !== null && <span className="valor text-texto-3">{formatarBRL(a.valorCentavos)}</span>}
              </button>
            ))}
          </div>
        ) : (
          <p id="ajuda-lancamento" className="text-texto-2 text-[13px]" aria-live="polite">
            {voz.ouvindo
              ? voz.parcial
                ? `“${voz.parcial}”`
                : "Ouvindo…"
              : (ajuda ?? (!texto && "Escreva junto o valor e o dia, ou cole o texto de um comprovante."))}
          </p>
        )}
      </div>
    </div>
  );
}
