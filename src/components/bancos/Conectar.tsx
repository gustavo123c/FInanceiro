"use client";

import { useState } from "react";
import { Landmark, Link2 } from "lucide-react";
import { conectarInstituicao } from "@/app/acoes-bancos";
import type { Instituicao } from "@/lib/bancos/tipos";
import { Folha } from "@/components/ui/Folha";
import { useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { AvisoSimulado } from "./AvisoSimulado";

export function NovaConexao({ instituicoes }: { instituicoes: (Instituicao & { conectada: boolean })[] }) {
  const { podeEditar } = useApp();
  const { pendente, rodar } = useAcao();
  const [aberta, setAberta] = useState(false);
  if (!podeEditar) return null;
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberta(true)}>
        <Link2 className="size-4" aria-hidden /> Conectar instituição
      </button>
      <Folha aberta={aberta} onFechar={() => setAberta(false)} titulo="Conectar instituição">
        <div className="space-y-3 px-5 pb-5 md:px-6">
          <AvisoSimulado />
          <ul className="divide-borda border-borda divide-y rounded-lg border">
            {instituicoes.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
                <Landmark className="text-texto-2 size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 text-[14px] font-medium">{i.nome}</span>
                <button
                  type="button"
                  className="btn btn-secundario btn-sm"
                  aria-label={`Conectar ${i.nome}`}
                  disabled={pendente || i.conectada}
                  onClick={() =>
                    rodar(
                      () => conectarInstituicao(i.id),
                      `${i.nome} conectado. Agora ligue as contas`,
                      () => setAberta(false),
                    )
                  }
                >
                  {i.conectada ? "Conectada" : "Conectar"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Folha>
    </>
  );
}

/** Pluggy: a pessoa autoriza o banco no Pluggy Passport e traz o código da conexão. */
export function NovaPorCodigo() {
  const { podeEditar } = useApp();
  const { pendente, rodar } = useAcao();
  const [aberta, setAberta] = useState(false);
  const [codigo, setCodigo] = useState("");
  if (!podeEditar) return null;
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberta(true)}>
        <Link2 className="size-4" aria-hidden /> Conectar banco
      </button>
      <Folha aberta={aberta} onFechar={() => setAberta(false)} titulo="Conectar banco">
        <form
          className="space-y-4 px-5 pb-5 text-[14px] md:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            rodar(
              () => conectarInstituicao(codigo),
              "Banco conectado. Agora ligue as contas",
              () => {
                setAberta(false);
                setCodigo("");
              },
            );
          }}
        >
          <ol className="text-texto-2 list-decimal space-y-1.5 pl-5">
            <li>
              Conecte o banco no{" "}
              <a href="https://passport.pluggy.ai" target="_blank" rel="noreferrer" className="text-marca underline">
                Pluggy Passport
              </a>
              .
            </li>
            <li>Em Acesso à API, marque essa conexão para compartilhar.</li>
            <li>Copie o código dela (itemId) e cole aqui.</li>
          </ol>
          <label className="block">
            <span className="rotulo">Código da conexão</span>
            <input
              className="campo mt-1"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              required
              maxLength={60}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="00000000-0000-0000-0000-000000000000"
            />
          </label>
          <p className="text-texto-2 text-[13px]">O Saldo só lê saldo e movimentações. Ele não vê a sua senha do banco e não faz pagamentos.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setAberta(false)}>
              Voltar
            </button>
            <button className="btn btn-primario" disabled={pendente}>
              {pendente ? "Conectando…" : "Conectar"}
            </button>
          </div>
        </form>
      </Folha>
    </>
  );
}
