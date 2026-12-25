"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { criarEmpresa, trocarEmpresa } from "@/app/acoes-equipe";
import { semQueda } from "@/lib/acao-cliente";
import { PAPEIS } from "@/lib/atividade";
import { LogoEmpresa } from "@/components/ui/Marca";
import { useApp } from "./contexto";
import { useFora } from "./useFora";

/** Troca de empresa (workspace), como no Linear/Vercel. */
export function SeletorEmpresa({ aoTrocar }: { aoTrocar?: () => void }) {
  const { dados, toast } = useApp();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [pendente, iniciar] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));

  const trocar = (id: string) =>
    iniciar(async () => {
      const r = await semQueda(() => trocarEmpresa(id));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      setAberto(false);
      aoTrocar?.();
      router.push("/");
      router.refresh();
    });

  const criar = () =>
    iniciar(async () => {
      const r = await semQueda(() => criarEmpresa(nome));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      toast({ mensagem: `Empresa “${nome.trim()}” criada` });
      setAberto(false);
      setCriando(false);
      setNome("");
      aoTrocar?.();
      router.push("/");
      router.refresh();
    });

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        className="hover:bg-superficie-2 flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors"
      >
        <LogoEmpresa nome={dados.empresa.nome} logoUrl={dados.empresa.logo_url} tamanho={28} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] leading-tight font-semibold">{dados.empresa.nome}</span>
          <span className="text-texto-3 block text-[11.5px] leading-tight">
            {PAPEIS[dados.papel].rotulo} · {dados.equipe.length} {dados.equipe.length === 1 ? "pessoa" : "pessoas"}
          </span>
        </span>
        <ChevronsUpDown className="text-texto-3 size-4" aria-hidden />
      </button>
      {aberto && (
        <div role="menu" className="menu top-12 left-0 w-[264px]">
          <p className="sobrelinha px-2.5 pt-1.5 pb-1">Empresas</p>
          {dados.empresas.map((e) => (
            <button
              key={e.id}
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={pendente}
              onClick={() => e.id !== dados.empresa.id && trocar(e.id)}
            >
              <LogoEmpresa nome={e.nome} tamanho={20} />
              <span className="flex-1 truncate">{e.nome}</span>
              {e.id === dados.empresa.id ? (
                <Check className="size-4" aria-label="atual" />
              ) : (
                <span className="text-texto-3 text-[11.5px]">{PAPEIS[e.papel].rotulo}</span>
              )}
            </button>
          ))}
          <div className="bg-borda my-1 h-px" />
          {criando ? (
            <form
              className="flex gap-1.5 p-1"
              onSubmit={(e) => {
                e.preventDefault();
                criar();
              }}
            >
              <input
                autoFocus
                data-foco
                className="campo h-8 text-[13px]"
                placeholder="Nome da empresa"
                aria-label="Nome da empresa"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                maxLength={80}
              />
              <button className="btn btn-primario btn-sm" disabled={pendente || !nome.trim()}>
                Criar
              </button>
            </form>
          ) : (
            <button type="button" role="menuitem" className="menu-item text-texto-2" onClick={() => setCriando(true)}>
              <Plus className="size-4" /> Nova empresa
            </button>
          )}
        </div>
      )}
    </div>
  );
}
