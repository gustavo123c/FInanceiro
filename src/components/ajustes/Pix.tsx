"use client";

import { useState } from "react";
import { removerPix, salvarPix } from "@/app/acoes-pix";
import { normalizarChave } from "@/lib/financas/pix";
import { useApp } from "@/components/app/contexto";
import { Secao, useAcao } from "./comum";

const TIPOS = { cpf: "CPF", cnpj: "CNPJ", telefone: "celular", email: "e-mail", aleatoria: "chave aleatória" } as const;

export function SecaoPix() {
  const { dados } = useApp();
  const atual = dados.pix;
  const [chave, setChave] = useState(atual?.chave ?? "");
  const [nome, setNome] = useState(atual?.nome ?? dados.perfil.nome ?? "");
  const [cidade, setCidade] = useState(atual?.cidade ?? "");
  const { pendente, rodar } = useAcao();
  const lida = normalizarChave(chave);
  const mudou = chave !== (atual?.chave ?? "") || nome !== (atual?.nome ?? dados.perfil.nome ?? "") || cidade !== (atual?.cidade ?? "");
  return (
    <Secao
      id="pix"
      titulo="Pix para cobrar"
      descricao="Com sua chave, as cobranças de “Quem te deve” e das contas rachadas vão com QR Code e Pix copia e cola no valor certo. Só você vê a chave."
    >
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(() => salvarPix({ chave, nome, cidade }), "Chave Pix salva");
        }}
      >
        <label className="block sm:col-span-3">
          <span className="rotulo">Chave Pix</span>
          <input
            className="campo mt-1"
            value={chave}
            onChange={(e) => setChave(e.target.value)}
            placeholder="CPF, celular, e-mail ou chave aleatória"
            autoComplete="off"
            inputMode="text"
            maxLength={77}
          />
          <span className={`mt-1 block text-[12px] ${chave && !lida ? "text-perigo" : "text-texto-3"}`}>
            {!chave ? "A mesma chave que você usa para receber no banco." : lida ? `Chave do tipo ${TIPOS[lida.tipo]}.` : "Não parece uma chave Pix válida."}
          </span>
        </label>
        <label className="block sm:col-span-2">
          <span className="rotulo">Nome de quem recebe</span>
          <input className="campo mt-1" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Como está no banco" />
        </label>
        <label className="block">
          <span className="rotulo">Cidade</span>
          <input className="campo mt-1" value={cidade} onChange={(e) => setCidade(e.target.value)} maxLength={40} placeholder="Ex.: Recife" />
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <button className="btn btn-primario" disabled={pendente || !mudou || !lida || nome.trim().length < 2 || cidade.trim().length < 2}>
            Salvar
          </button>
          {atual && (
            <button
              type="button"
              className="btn btn-secundario"
              disabled={pendente}
              onClick={() =>
                rodar(removerPix, "Chave Pix removida", () => {
                  setChave("");
                  setCidade("");
                })
              }
            >
              Remover
            </button>
          )}
        </div>
      </form>
    </Secao>
  );
}
