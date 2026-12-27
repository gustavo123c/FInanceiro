"use client";

import { useState } from "react";
import { salvarCofrinho } from "@/app/acoes-cofrinhos";
import { useAcao } from "@/components/ajustes/comum";
import { CampoValor } from "@/components/app/CamposLancamento";
import { Folha } from "@/components/ui/Folha";
import { lerObjetivo, situacaoDoCofrinho, type Cofrinho } from "@/lib/financas/cofrinhos";
import { formatarBRL } from "@/lib/financas/dinheiro";

interface Campos {
  nome: string;
  valor: number;
  prazo: string;
  inicial: number;
}

const VAZIO: Campos = { nome: "", valor: 0, prazo: "", inicial: 0 };

/** Criar escrevendo uma frase, ou editar os campos direto. */
export function FormCofrinho({ aberto, editar, hoje, onFechar }: { aberto: boolean; editar: Cofrinho | null; hoje: string; onFechar: () => void }) {
  const [frase, setFrase] = useState("");
  const [c, setC] = useState<Campos>(VAZIO);
  const [antes, setAntes] = useState(false);
  const { pendente, rodar } = useAcao();
  if (antes !== aberto) {
    setAntes(aberto);
    if (aberto) {
      setFrase("");
      setC(editar ? { nome: editar.nome, valor: editar.objetivoCentavos, prazo: editar.prazo ?? "", inicial: editar.inicialCentavos } : VAZIO);
    }
  }
  const escrever = (texto: string) => {
    setFrase(texto);
    const o = lerObjetivo(texto, hoje);
    setC((x) => ({ ...x, nome: o.nome, valor: o.valorCentavos ?? 0, prazo: o.prazo ?? "" }));
  };
  const previa = !editar && c.valor > 0 && c.prazo > hoje;
  const porMes = previa
    ? situacaoDoCofrinho({ id: "", nome: "", objetivoCentavos: c.valor, inicialCentavos: c.inicial, prazo: c.prazo, criadoEm: hoje }, c.inicial, hoje).porMes
    : null;
  return (
    <Folha
      aberta={aberto}
      onFechar={onFechar}
      titulo={editar ? "Editar cofrinho" : "Novo cofrinho"}
      rodape={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-cofrinho" className="btn btn-primario" disabled={pendente}>
            Salvar
          </button>
        </div>
      }
    >
      <form
        id="form-cofrinho"
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(
            () => salvarCofrinho({ id: editar?.id, nome: c.nome, objetivoCentavos: c.valor, prazo: c.prazo || null, inicialCentavos: c.inicial }),
            editar ? "Cofrinho atualizado" : "Cofrinho criado",
            onFechar,
          );
        }}
      >
        {!editar && (
          <label className="block">
            <span className="rotulo">Escreva o objetivo</span>
            <input
              className="campo mt-1"
              data-foco
              autoComplete="off"
              maxLength={120}
              placeholder="viagem, R$ 2.000 até julho"
              value={frase}
              onChange={(e) => escrever(e.target.value)}
            />
          </label>
        )}
        <CampoValor valor={c.valor} onValor={(valor) => setC({ ...c, valor })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="rotulo">Nome</span>
            <input className="campo mt-1" maxLength={60} autoComplete="off" value={c.nome} onChange={(e) => setC({ ...c, nome: e.target.value })} />
          </label>
          <label className="block">
            <span className="rotulo">Até quando (opcional)</span>
            <input type="date" className="campo mt-1" min={hoje} value={c.prazo} onChange={(e) => setC({ ...c, prazo: e.target.value })} />
          </label>
        </div>
        {!editar && (
          <label className="block">
            <span className="rotulo">Já tenho guardado (não mexe no saldo do mês)</span>
            <input
              className="campo valor mt-1"
              inputMode="numeric"
              autoComplete="off"
              placeholder="R$ 0,00"
              value={c.inicial ? formatarBRL(c.inicial) : ""}
              onChange={(e) => setC({ ...c, inicial: Number(e.target.value.replace(/\D/g, "").slice(0, 11) || 0) })}
            />
          </label>
        )}
        <p aria-live="polite" className="min-h-[1.5em] text-[15px]">
          {porMes !== null && (
            <>
              São <b className="valor font-semibold">{formatarBRL(porMes)}</b> por mês.
            </>
          )}
        </p>
      </form>
    </Folha>
  );
}
