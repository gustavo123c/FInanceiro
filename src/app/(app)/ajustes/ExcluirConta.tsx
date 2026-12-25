"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { excluirMinhaConta } from "@/app/acoes-sessao";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { semQueda } from "@/lib/acao-cliente";
import { limparPaginasOffline } from "@/lib/fila-offline";

export function ExcluirConta({ pedirSenha }: { pedirSenha: boolean }) {
  const { toast } = useApp();
  const [aberto, setAberto] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");
  const [senha, setSenha] = useState("");
  const [excluindo, iniciar] = useTransition();

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="btn btn-perigo">
        <Trash2 className="size-4" aria-hidden /> Excluir minha conta
      </button>
      <Folha
        aberta={aberto}
        onFechar={() => setAberto(false)}
        titulo="Excluir conta"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn bg-perigo text-white hover:opacity-90"
              disabled={confirmacao.trim() !== "EXCLUIR" || (pedirSenha && !senha) || excluindo}
              onClick={() =>
                iniciar(async () => {
                  await limparPaginasOffline(); // antes: se der certo, a página troca e nada mais roda aqui
                  const r = await semQueda(() => excluirMinhaConta(senha));
                  if (r && !r.ok) toast({ mensagem: r.erro, tipo: "erro" });
                })
              }
            >
              {excluindo ? "Excluindo…" : "Excluir tudo para sempre"}
            </button>
          </div>
        }
      >
        <div className="space-y-4 px-5 pb-5 md:px-6">
          <p className="text-texto-2 text-[14px]">
            Isso apaga <b className="text-texto">para sempre</b> sua conta, lançamentos, categorias, pessoas, metas e arquivos importados. Não dá para desfazer.
            Se quiser guardar uma cópia, exporte seus dados antes.
          </p>
          <p className="text-texto-2 text-[13px]">
            As cópias de segurança automáticas do site ainda guardam esses dados por até 8 semanas e depois são apagadas. Os dados de empresas que você divide
            com outras pessoas continuam com elas.
          </p>
          <label className="block">
            <span className="rotulo">
              Digite <b className="text-texto">EXCLUIR</b> para confirmar
            </span>
            <input className="campo mt-1" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="off" />
          </label>
          {pedirSenha && (
            <label className="block">
              <span className="rotulo">Sua senha</span>
              <input
                className="campo mt-1"
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="current-password"
                maxLength={200}
              />
            </label>
          )}
        </div>
      </Folha>
    </>
  );
}
