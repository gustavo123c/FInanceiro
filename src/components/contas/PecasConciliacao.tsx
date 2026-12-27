import type { DadosConciliacao } from "@/lib/dados";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";

/** Quantos itens entram na tela por vez, em cada lista. */
export const PAGINA = 50;
/** O final de "Confirmar…": todos, só os que não deixam dúvida, ou nada quando é um só. */
export const quais = (certos: number, total: number) =>
  certos === total ? (total === 1 ? "" : `os ${total}`) : certos === 1 ? "o mais certo" : `os ${certos} mais certos`;

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function Quadro({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: string; detalhe: string; tom?: "ok" | "alerta" }) {
  return (
    <div className="painel min-w-0">
      <p className="text-texto-2 text-[12.5px]">{rotulo}</p>
      <p className={`valor mt-1 text-[24px] leading-tight font-medium ${tom === "ok" ? "text-entrada" : tom === "alerta" ? "text-alerta" : ""}`}>{valor}</p>
      <p className="text-texto-3 mt-1 text-[12px]">{detalhe}</p>
    </div>
  );
}

/** Saldo no site, saldo no banco e a diferença entre os dois. */
export function QuadrosDaConta({ conta, temExtrato }: { conta: DadosConciliacao["conta"]; temExtrato: boolean }) {
  const diferenca = conta.banco ? conta.banco.saldoNoDia - conta.banco.saldo : null;
  return (
    <div className="faixa grid grid-cols-2 sm:grid-cols-3 [&>:last-child]:max-sm:order-first [&>:last-child]:max-sm:col-span-2">
      <Quadro rotulo="Saldo no site" valor={formatarBRL(conta.saldo)} detalhe={`Hoje, ${plural(conta.movimentos, "lançamento pago", "lançamentos pagos")}`} />
      <Quadro
        rotulo="Saldo no banco"
        valor={conta.banco ? formatarBRL(conta.banco.saldo) : "—"}
        detalhe={
          conta.banco ? `Em ${formatarData(conta.banco.data)}, pelo extrato` : temExtrato ? "O extrato não trouxe o saldo" : "Envie o extrato para comparar"
        }
      />
      <Quadro
        rotulo="Diferença"
        valor={diferenca === null ? "—" : formatarBRL(diferenca, { sinal: diferenca !== 0 })}
        detalhe={
          diferenca === null
            ? "Site menos banco"
            : diferenca === 0
              ? "Tudo certo: os dois batem"
              : `No site havia ${formatarBRL(conta.banco!.saldoNoDia)} em ${formatarData(conta.banco!.data)}`
        }
        tom={diferenca === null ? undefined : diferenca === 0 ? "ok" : "alerta"}
      />
    </div>
  );
}

/** Cartão não tem saldo para comparar com o do banco: o que importa é quanto já foi gasto e o que falta conferir. */
export function QuadrosDoCartao({ mes, gastoNoMes, aConferir }: { mes: string; gastoNoMes: number; aConferir: { quantos: number; centavos: number } }) {
  return (
    <div className="faixa grid grid-cols-2">
      <Quadro rotulo={`Gasto em ${mes}`} valor={formatarBRL(gastoNoMes)} detalhe="Compras já lançadas" />
      <Quadro
        rotulo="Falta conferir"
        valor={String(aConferir.quantos)}
        detalhe={
          aConferir.quantos
            ? `${aConferir.quantos === 1 ? "Compra" : "Compras"} do banco: ${formatarBRL(aConferir.centavos)}`
            : "Tudo o que veio do banco já foi visto"
        }
        tom={aConferir.quantos ? undefined : "ok"}
      />
    </div>
  );
}

export function Bloco({ titulo, descricao, acao, children }: { titulo: string; descricao: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className="solta">
      <div className="border-borda flex flex-wrap items-center justify-between gap-3 border-b py-3">
        <div className="min-w-0">
          <h2 className="titulo-secao">{titulo}</h2>
          <p className="text-texto-2 text-[13px]">{descricao}</p>
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** O banco manda semanas de antes de a pessoa começar aqui: um toque tira tudo da frente. */
export function DeAntes({
  quantos,
  desde,
  ocupado,
  onIgnorar,
  onMostrar,
}: {
  quantos: number;
  desde: string;
  ocupado: boolean;
  onIgnorar: () => void;
  onMostrar?: () => void;
}) {
  return (
    <div role="note" className="border-borda-forte flex flex-wrap items-center gap-x-3 gap-y-3 border-y py-4 text-[13.5px]">
      <p className="min-w-0 flex-1 basis-60">
        <b className="font-medium">{plural(quantos, "movimentação é", "movimentações são")} de antes do seu primeiro lançamento</b>, em {dataCurta(desde)}.
        Ignorar não muda nenhum total e dá para desfazer.
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secundario btn-sm" disabled={ocupado} onClick={onIgnorar}>
          {quantos === 1 ? "Ignorar" : `Ignorar as ${quantos}`}
        </button>
        {onMostrar && (
          <button type="button" className="btn btn-fantasma btn-sm" onClick={onMostrar}>
            Ver na lista
          </button>
        )}
      </div>
    </div>
  );
}

export function VerMais({ total, limite, onMais }: { total: number; limite: number; onMais: () => void }) {
  if (total <= limite) return null;
  return (
    <button type="button" className="text-marca border-borda min-h-11 w-full border-t text-[13px] font-medium" onClick={onMais}>
      Mostrar mais ({total - limite})
    </button>
  );
}
