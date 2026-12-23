"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, FileSpreadsheet, KeyRound, Link2, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { Avatar } from "@/components/ui/Equipe";
import { adicionarMembro, alterarMembro, removerMembro } from "@/app/acoes-equipe";
import { exportarTudo } from "@/app/acoes-ajustes";
import { baixar, paraCSV, paraXLSX } from "@/lib/exportar";
import { PAPEIS } from "@/lib/atividade";
import { hojeISO } from "@/lib/financas/datas";
import type { Papel } from "@/lib/tipos-app";
import { useApp } from "./contexto";
import { semQueda } from "@/lib/acao-cliente";

const ORDEM_PAPEIS: Papel[] = ["admin", "editor", "visualizador"];

/** Senha inicial legível e forte (sem caracteres ambíguos), gerada no navegador. */
function gerarSenha(): string {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const n = new Uint32Array(14);
  crypto.getRandomValues(n);
  return Array.from(n, (x) => letras[x % letras.length]).join("");
}

function sugerirUsuario(nome: string) {
  const partes = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!partes.length) return "";
  return partes.length === 1 ? partes[0] : `${partes[0]}.${partes[partes.length - 1]}`;
}

function Convidar({ onCriado }: { onCriado: (acesso: { usuario: string; senha: string; nome: string }) => void }) {
  const { toast } = useApp();
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [usuario, setUsuario] = useState("");
  const [usuarioManual, setUsuarioManual] = useState(false);
  const [cargo, setCargo] = useState("");
  const [papel, setPapel] = useState<Papel>("editor");
  const [senha, setSenha] = useState(gerarSenha);
  const [pendente, iniciar] = useTransition();
  const usuarioFinal = usuarioManual ? usuario : sugerirUsuario(nome);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await semQueda(() => adicionarMembro({ nome, usuario: usuarioFinal, senha, papel, cargo }));
          if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
          onCriado({ usuario: usuarioFinal, senha, nome });
          setNome("");
          setUsuario("");
          setUsuarioManual(false);
          setCargo("");
          setSenha(gerarSenha());
          router.refresh();
        });
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="rotulo">Nome</span>
          <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ana Lima" required maxLength={60} />
        </label>
        <label className="block space-y-1">
          <span className="rotulo">Cargo (opcional)</span>
          <input className="campo" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Analista financeira" maxLength={60} />
        </label>
        <label className="block space-y-1">
          <span className="rotulo">Usuário de acesso</span>
          <input
            className="campo font-mono"
            value={usuarioFinal}
            onChange={(e) => {
              setUsuarioManual(true);
              setUsuario(e.target.value.toLowerCase());
            }}
            placeholder="ana.lima"
            required
            pattern="[a-z0-9._\-]{3,40}"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="block space-y-1">
          <span className="rotulo">Senha inicial</span>
          <span className="flex gap-1.5">
            <input className="campo font-mono" value={senha} onChange={(e) => setSenha(e.target.value)} minLength={10} required spellCheck={false} />
            <button
              type="button"
              className="btn btn-secundario btn-icone shrink-0"
              onClick={() => setSenha(gerarSenha())}
              aria-label="Gerar outra senha"
              data-dica="Gerar outra"
            >
              <KeyRound className="size-4" />
            </button>
          </span>
        </label>
      </div>
      <fieldset>
        <legend className="rotulo mb-1.5">Permissão</legend>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {ORDEM_PAPEIS.map((p) => (
            <label
              key={p}
              className={`cursor-pointer rounded-lg border p-2.5 transition-colors ${papel === p ? "border-texto bg-superficie-2" : "border-borda-forte hover:bg-superficie-2"}`}
            >
              <input type="radio" name="papel" value={p} checked={papel === p} onChange={() => setPapel(p)} className="sr-only" />
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {PAPEIS[p].rotulo}
                {papel === p && <Check className="size-3.5" aria-hidden />}
              </span>
              <span className="text-texto-3 mt-0.5 block text-[12px] leading-snug">{PAPEIS[p].descricao}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end">
        <button className="btn btn-primario" disabled={pendente || !nome.trim() || !usuarioFinal}>
          <UserPlus className="size-4" aria-hidden /> {pendente ? "Criando acesso…" : "Adicionar à equipe"}
        </button>
      </div>
    </form>
  );
}

function AcessoCriado({ acesso, onFechar }: { acesso: { usuario: string; senha: string; nome: string }; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const texto = `Olá, ${acesso.nome.split(" ")[0]}! Seu acesso ao Saldo:\n${location.origin}/entrar\nUsuário: ${acesso.usuario}\nSenha inicial: ${acesso.senha}\nTroque a senha em Ajustes › Conta no primeiro acesso.`;
  return (
    <div className="border-entrada/30 bg-entrada-suave space-y-2 rounded-lg border p-3">
      <p className="flex items-center gap-2 text-[13.5px] font-medium">
        <ShieldCheck className="text-entrada size-4" aria-hidden /> Acesso criado para {acesso.nome}
      </p>
      <pre className="bg-superficie border-borda overflow-x-auto rounded-md border p-2.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">
        {texto}
      </pre>
      <p className="text-texto-2 text-[12px]">A senha não fica salva em lugar nenhum. Copie agora e envie por um canal seguro.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-secundario btn-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(texto);
            setCopiado(true);
          }}
        >
          {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copiado ? "Copiado" : "Copiar mensagem"}
        </button>
        <button type="button" className="btn btn-fantasma btn-sm" onClick={onFechar}>
          Fechar
        </button>
      </div>
    </div>
  );
}

export function ModalCompartilhar({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const { dados, toast } = useApp();
  const router = useRouter();
  const ehAdmin = dados.papel === "admin";
  const [acesso, setAcesso] = useState<{ usuario: string; senha: string; nome: string } | null>(null);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [exportando, setExportando] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const mudarPapel = (id: string, papel: Papel) =>
    iniciar(async () => {
      const r = await semQueda(() => alterarMembro(id, { papel }));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      toast({ mensagem: `Permissão alterada para ${PAPEIS[papel].rotulo}` });
      router.refresh();
    });

  const remover = (id: string, nome: string) => {
    if (!confirm(`Remover ${nome} da empresa? Os lançamentos continuam; os atribuídos a ${nome} ficam sem responsável.`)) return;
    iniciar(async () => {
      const r = await semQueda(() => removerMembro(id));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      toast({ mensagem: `${nome} saiu da equipe` });
      router.refresh();
    });
  };

  async function exportar(formato: "csv" | "xlsx") {
    setExportando(formato);
    try {
      const ts = await exportarTudo();
      const nome = `${dados.empresa.nome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${hojeISO()}.${formato}`;
      baixar(nome, formato === "csv" ? paraCSV(ts) : await paraXLSX(ts));
      toast({ mensagem: `${ts.length} lançamentos exportados` });
    } catch {
      toast({ mensagem: "Não foi possível exportar.", tipo: "erro" });
    } finally {
      setExportando(null);
    }
  }

  return (
    <Folha aberta={aberta} onFechar={onFechar} titulo={`Compartilhar ${dados.empresa.nome}`}>
      <div className="space-y-6 p-5">
        {ehAdmin ? (
          <section className="space-y-3" aria-labelledby="t-convidar">
            <div>
              <h3 id="t-convidar" className="titulo-secao">
                Convidar colaborador
              </h3>
              <p className="text-texto-2 text-[13px]">A pessoa entra com usuário e senha e já cai nesta empresa, com a permissão escolhida.</p>
            </div>
            {acesso ? <AcessoCriado acesso={acesso} onFechar={() => setAcesso(null)} /> : <Convidar onCriado={setAcesso} />}
          </section>
        ) : (
          <p className="bg-superficie-2 text-texto-2 rounded-lg p-3 text-[13px]">
            Só administradores convidam pessoas e mudam permissões. Seu acesso: <strong className="text-texto">{PAPEIS[dados.papel].rotulo}</strong>.
          </p>
        )}

        <section aria-labelledby="t-equipe" className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h3 id="t-equipe" className="titulo-secao">
              Pessoas com acesso
            </h3>
            <span className="text-texto-3 text-[12px]">{dados.equipe.length}</span>
          </div>
          <ul className="divide-borda border-borda divide-y rounded-lg border">
            {dados.equipe.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <Avatar membro={m} tamanho={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">
                    {m.nome} {m.eu && <span className="text-texto-3 font-normal">(você)</span>}
                  </span>
                  <span className="text-texto-3 block truncate text-[12px]">{m.cargo ?? PAPEIS[m.papel].descricao}</span>
                </span>
                {ehAdmin && !m.eu ? (
                  <>
                    <select
                      aria-label={`Permissão de ${m.nome}`}
                      className="campo h-8 w-auto py-0 pr-7 text-[13px]"
                      value={m.papel}
                      disabled={pendente}
                      onChange={(e) => mudarPapel(m.id, e.target.value as Papel)}
                    >
                      {ORDEM_PAPEIS.map((p) => (
                        <option key={p} value={p}>
                          {PAPEIS[p].rotulo}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-fantasma btn-icone size-8"
                      aria-label={`Remover ${m.nome}`}
                      disabled={pendente}
                      onClick={() => remover(m.id, m.nome)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                ) : (
                  <span className="selo">{PAPEIS[m.papel].rotulo}</span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="t-exportar" className="space-y-2">
          <h3 id="t-exportar" className="titulo-secao">
            Exportar e compartilhar
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button type="button" className="btn btn-secundario justify-start" disabled={!!exportando} onClick={() => exportar("xlsx")}>
              <FileSpreadsheet className="size-4" aria-hidden /> {exportando === "xlsx" ? "Gerando…" : "Excel (.xlsx)"}
            </button>
            <button type="button" className="btn btn-secundario justify-start" disabled={!!exportando} onClick={() => exportar("csv")}>
              <Download className="size-4" aria-hidden /> {exportando === "csv" ? "Gerando…" : "CSV"}
            </button>
            <button
              type="button"
              className="btn btn-secundario justify-start"
              onClick={async () => {
                await navigator.clipboard.writeText(location.href);
                setLinkCopiado(true);
                setTimeout(() => setLinkCopiado(false), 2000);
              }}
            >
              {linkCopiado ? <Check className="size-4" /> : <Link2 className="size-4" aria-hidden />} {linkCopiado ? "Link copiado" : "Copiar link"}
            </button>
          </div>
          <p className="text-texto-3 text-[12px]">O link só abre para quem faz parte da equipe. Relatório em PDF: Relatórios › Imprimir / PDF.</p>
        </section>
      </div>
    </Folha>
  );
}
