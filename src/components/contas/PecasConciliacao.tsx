import { Destaque } from "@/components/ui/Destaque";
import { Dobra } from "@/components/ui/Dobra";
import type { DadosConciliacao } from "@/lib/dados";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";

/** Quantos itens entram na tela por vez, em cada lista. */
export const PAGINA = 50;
/** O final de "Confirmar…": todos, só os que não deixam dúvida, ou nada quando é um só. */
export const quais = (certos: number, total: number) =>
  certos === total ? (total === 1 ? "" : `os ${total}`) : certos === 1 ? "o mais certo" : `os ${certos} mais certos`;

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Saldo no site em destaque e, embaixo, se ele bate com o banco. */
export function QuadrosDaConta({ conta, temExtrato }: { conta: DadosConciliacao["conta"]; temExtrato: boolean }) {
  const { banco } = conta;
  const diferenca = banco ? banco.saldoNoDia - banco.saldo : null;
  return (
    <Destaque rotulo="Saldo no site hoje" centavos={conta.saldo} tom={conta.saldo < 0 ? "text-perigo" : ""}>
      {!banco ? (
        temExtrato ? (
          "O extrato não trouxe o saldo do banco para comparar."
        ) : (
          "Envie o extrato para comparar com o banco."
        )
      ) : diferenca === 0 ? (
        <span className="text-entrada">Bate com o banco em {formatarData(banco.data)}.</span>
      ) : (
        <>
          <span className="text-alerta">
            Diferença de <span className="valor">{formatarBRL(diferenca!, { sinal: true })}</span> para o banco.
          </span>{" "}
          Em {formatarData(banco.data)}, o banco tinha <span className="valor">{formatarBRL(banco.saldo)}</span> e o site,{" "}
          <span className="valor">{formatarBRL(banco.saldoNoDia)}</span>.
        </>
      )}
    </Destaque>
  );
}

/** Cartão não tem saldo para comparar com o do banco: o que importa é quanto já foi gasto e o que falta conferir. */
export function QuadrosDoCartao({ mes, gastoNoMes, aConferir }: { mes: string; gastoNoMes: number; aConferir: { quantos: number; centavos: number } }) {
  return (
    <Destaque rotulo={`Gasto em ${mes}`} centavos={gastoNoMes}>
      {aConferir.quantos ? (
        <>
          {aConferir.quantos === 1 ? "Falta conferir 1 compra" : `Faltam conferir ${aConferir.quantos} compras`} do banco:{" "}
          <span className="valor">{formatarBRL(aConferir.centavos)}</span>.
        </>
      ) : (
        "Tudo o que veio do banco já foi visto."
      )}
    </Destaque>
  );
}

/** Uma lista da conferência. Com `quantos`, fica recolhida numa linha: não pede nada agora. */
export function Bloco({
  titulo,
  descricao,
  acao,
  quantos,
  children,
}: {
  titulo: string;
  descricao: string;
  acao?: React.ReactNode;
  quantos?: number;
  children: React.ReactNode;
}) {
  if (quantos !== undefined)
    return (
      <Dobra titulo={titulo} valor={quantos}>
        <p className="text-texto-2 mb-2 text-[15px] text-pretty">{descricao}</p>
        {children}
      </Dobra>
    );
  return (
    <section aria-label={titulo}>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <div className="min-w-0">
          <h2 className="titulo-secao">{titulo}</h2>
          <p className="text-texto-2 text-[14px]">{descricao}</p>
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
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-3 py-4 text-[15px]">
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
