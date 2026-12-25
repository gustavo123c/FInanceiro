"use client";

import { useId, useRef, useState, useTransition } from "react";
import { criarLancamento } from "@/app/acoes-lancamentos";
import { somarDias } from "@/lib/financas/datas";
import { MAX_PARCELAS } from "@/lib/financas/parcelas";
import { Folha } from "@/components/ui/Folha";
import { CampoValor, estadoVazio, paraEnvio, type EstadoLancamento } from "@/components/app/CamposLancamento";
import { CamposAgrupadores } from "@/components/app/Fluxo";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";

type Tipo = "saida" | "entrada";

/** Cadastro de uma conta a pagar ou a receber: nasce em aberto, com vencimento. */
export function NovaConta({ tipo, aberta, hoje, onFechar }: { tipo: Tipo; aberta: boolean; hoje: string; onFechar: () => void }) {
  return (
    <Folha aberta={aberta} onFechar={onFechar} titulo={tipo === "saida" ? "Nova conta a pagar" : "Nova conta a receber"}>
      {/* O formulário recomeça vazio a cada abertura. */}
      {aberta && <Formulario tipo={tipo} hoje={hoje} onFechar={onFechar} />}
    </Folha>
  );
}

function Formulario({ tipo, hoje, onFechar }: { tipo: Tipo; hoje: string; onFechar: () => void }) {
  const { dados, toast, destacar } = useApp();
  const [estado, setEstado] = useState<EstadoLancamento>(() => ({ ...estadoVazio(dados, tipo, hoje), status: "pendente", vencimento: somarDias(hoje, 7) }));
  const [parcelas, setParcelas] = useState(1);
  const [erro, setErro] = useState<string | null>(null);
  const [duplicata, setDuplicata] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const ultimoEnvio = useRef<{ conteudo: string; id: string | undefined } | null>(null);
  const lista = useId();
  const mudar = (p: Partial<EstadoLancamento>) => {
    setErro(null);
    setDuplicata(null);
    setEstado((e) => ({ ...e, ...p }));
  };
  const pagar = tipo === "saida";
  const pessoas = dados.pessoas.filter((p) => p.tipo === "ambos" || p.tipo === "outro" || p.tipo === (pagar ? "fornecedor" : "cliente"));

  function salvar(confirmarDuplicata = false) {
    if (!estado.descricao.trim()) return setErro("Digite a descrição.");
    if (!estado.valorCentavos) return setErro("Informe um valor maior que zero.");
    if (!estado.vencimento) return setErro("Escolha o vencimento.");
    const envio = { ...paraEnvio({ ...estado, data: estado.vencimento }, dados), confirmarDuplicata, parcelas, empresaId: dados.empresa.id };
    const conteudo = JSON.stringify(envio);
    // Repetir sem mudar nada usa o mesmo código, e o banco não grava duas vezes.
    if (ultimoEnvio.current?.conteudo !== conteudo) ultimoEnvio.current = { conteudo, id: crypto.randomUUID?.() };
    const envioId = ultimoEnvio.current.id;
    iniciar(async () => {
      const r = await semQueda(() => criarLancamento({ ...envio, envioId }));
      if (r.ok) {
        ultimoEnvio.current = null;
        toast({ mensagem: r.mensagem });
        destacar(r.id);
        onFechar();
      } else if ("duplicata" in r) setDuplicata(r.duplicata);
      else setErro(r.erro);
    });
  }

  return (
    <form
      className="space-y-4 px-5 pb-5 md:px-6"
      onSubmit={(e) => {
        e.preventDefault();
        salvar();
      }}
    >
      <CampoValor valor={estado.valorCentavos} onValor={(valorCentavos) => mudar({ valorCentavos })} autoFoco />
      <label className="block">
        <span className="rotulo">Descrição</span>
        <input
          className="campo mt-1"
          maxLength={120}
          value={estado.descricao}
          placeholder={pagar ? "Ex.: Aluguel do escritório" : "Ex.: Parcela do contrato"}
          onChange={(e) => mudar({ descricao: e.target.value })}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">{parcelas > 1 ? "Vencimento da 1ª parcela" : "Vencimento"}</span>
          <input type="date" className="campo mt-1" value={estado.vencimento ?? ""} onChange={(e) => mudar({ vencimento: e.target.value || null })} />
        </label>
        <label className="block">
          <span className="rotulo">
            {pagar ? "Fornecedor" : "Cliente"} <span className="text-texto-3 font-normal">(opcional)</span>
          </span>
          <input
            className="campo mt-1"
            list={lista}
            autoComplete="off"
            maxLength={60}
            value={estado.pessoa}
            onChange={(e) => mudar({ pessoa: e.target.value })}
          />
          <datalist id={lista}>
            {pessoas.map((p) => (
              <option key={p.id} value={p.nome} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="rotulo">{pagar ? "Pagar pela conta" : "Receber na conta"}</span>
          <select className="campo mt-1" value={estado.contaId ?? ""} onChange={(e) => mudar({ contaId: e.target.value || null })}>
            {dados.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        {pagar && (
          <>
            <label className="block">
              <span className="rotulo">Categoria</span>
              <select
                className="campo mt-1"
                value={estado.categoriaId ?? ""}
                onChange={(e) => mudar({ categoriaId: e.target.value || null, categoriaManual: true })}
              >
                <option value="">Sem categoria</option>
                {dados.categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="rotulo">Parcelas mensais</span>
              <select className="campo mt-1" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "Sem parcelar" : `${n}×`}
                  </option>
                ))}
              </select>
              {parcelas > 1 && <span className="text-texto-3 mt-1 block text-[12.5px]">O valor acima é o total e será dividido.</span>}
            </label>
          </>
        )}
      </div>
      <CamposAgrupadores estado={estado} mudar={mudar} dados={dados} />
      <label className="block">
        <span className="rotulo">
          Observação <span className="text-texto-3 font-normal">(opcional)</span>
        </span>
        <textarea className="campo mt-1" rows={2} maxLength={500} value={estado.observacao} onChange={(e) => mudar({ observacao: e.target.value })} />
      </label>
      {erro && (
        <p role="alert" className="text-perigo text-[13.5px]">
          {erro}
        </p>
      )}
      {duplicata && (
        <div role="alert" className="bg-marca-suave flex flex-wrap items-center gap-3 rounded-lg p-3 text-[13.5px]">
          <span className="min-w-0 flex-1">{duplicata}</span>
          <button type="button" className="btn btn-secundario btn-sm" disabled={pendente} onClick={() => salvar(true)}>
            Criar mesmo assim
          </button>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secundario" onClick={onFechar}>
          Fechar
        </button>
        <button className="btn btn-primario" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}
