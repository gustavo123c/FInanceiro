"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound } from "lucide-react";
import { criarChaveApi, desligarChaveApi } from "@/app/acoes-api";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";
import { Secao, useAcao } from "./comum";

export interface ChaveVista {
  id: string;
  nome: string;
  inicio: string;
  podeLancar: boolean;
  /** "ativa até 25/03/2027", "venceu em 25/03/2027" */
  validade: string;
  vencida: boolean;
  /** "usada hoje", "nunca usada" */
  uso: string;
  dono: string | null;
}

const VALIDADES = [
  { dias: 30, rotulo: "30 dias" },
  { dias: 90, rotulo: "90 dias" },
  { dias: 365, rotulo: "1 ano" },
] as const;

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const { toast } = useApp();
  return (
    <button
      type="button"
      className="btn btn-secundario"
      onClick={() =>
        void navigator.clipboard.writeText(texto).then(
          () => toast({ mensagem: "Copiado" }),
          () => toast({ mensagem: "Não foi possível copiar. Selecione o texto.", tipo: "erro" }),
        )
      }
    >
      <Copy className="size-4" aria-hidden /> {rotulo}
    </button>
  );
}

function NovaChave({ podeEditar, pedirSenha, onCriada }: { podeEditar: boolean; pedirSenha: boolean; onCriada: (chave: string) => void }) {
  const [nome, setNome] = useState("");
  const [podeLancar, setPodeLancar] = useState(podeEditar);
  const [dias, setDias] = useState<30 | 90 | 365>(90);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [criando, iniciar] = useTransition();
  return (
    <form
      className="border-borda mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await semQueda(() => criarChaveApi({ nome, podeLancar, dias, senha }));
          if (!r.ok) return setErro(r.erro);
          setNome("");
          setSenha("");
          setErro(null);
          onCriada(r.chave);
        });
      }}
    >
      <label className="block sm:col-span-2">
        <span className="rotulo">Onde você vai usar</span>
        <input
          className="campo mt-1"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={60}
          placeholder="Ex.: Atalho do iPhone"
          autoComplete="off"
        />
      </label>
      <fieldset>
        <legend className="rotulo">O que a chave pode fazer</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          <button type="button" className="chip min-h-11 md:min-h-9" data-ativo={!podeLancar} aria-pressed={!podeLancar} onClick={() => setPodeLancar(false)}>
            Só consultar
          </button>
          {podeEditar && (
            <button type="button" className="chip min-h-11 md:min-h-9" data-ativo={podeLancar} aria-pressed={podeLancar} onClick={() => setPodeLancar(true)}>
              Consultar e lançar
            </button>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend className="rotulo">Vale por</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {VALIDADES.map((v) => (
            <button
              key={v.dias}
              type="button"
              className="chip min-h-11 md:min-h-9"
              data-ativo={dias === v.dias}
              aria-pressed={dias === v.dias}
              onClick={() => setDias(v.dias)}
            >
              {v.rotulo}
            </button>
          ))}
        </div>
      </fieldset>
      {pedirSenha && (
        <label className="block">
          <span className="rotulo">Sua senha atual</span>
          <input className="campo mt-1" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
      )}
      <div className="flex items-end">
        <button className="btn btn-primario" disabled={criando || nome.trim().length < 2 || (pedirSenha && !senha)}>
          <KeyRound className="size-4" aria-hidden /> {criando ? "Criando…" : "Criar chave"}
        </button>
      </div>
      {erro && (
        <p role="alert" className="text-perigo text-sm sm:col-span-2">
          {erro}
        </p>
      )}
    </form>
  );
}

function ChaveNova({ chave, site, onGuardei }: { chave: string; site: string; onGuardei: () => void }) {
  return (
    <div className="border-borda mt-5 border-t pt-5" role="status">
      <p className="font-medium">Guarde esta chave agora</p>
      <p className="text-texto-2 mt-1 text-[13px]">Ela não aparece de novo. Quem tiver a chave usa os dados desta empresa sem senha: não mande para ninguém.</p>
      <p className="valor bg-superficie-2 mt-3 rounded-lg px-3 py-2.5 font-mono text-[13px] break-all select-all">{chave}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Copiar texto={chave} rotulo="Copiar a chave" />
        <Copiar
          texto={`curl -X POST ${site}/api/v1/lancamentos -H "Authorization: Bearer ${chave}" -H "Content-Type: application/json" -d '{"texto":"uber 24,50"}'`}
          rotulo="Copiar um exemplo"
        />
        <button type="button" className="btn btn-primario" onClick={onGuardei}>
          Já guardei
        </button>
      </div>
    </div>
  );
}

export function SecaoIntegracoes({ chaves, pedirSenha, site }: { chaves: ChaveVista[]; pedirSenha: boolean; site: string }) {
  const { dados } = useApp();
  const [criada, setCriada] = useState<string | null>(null);
  const { pendente, rodar } = useAcao();
  const podeEditar = dados.papel !== "visualizador";
  return (
    <>
      <Secao
        id="chaves"
        titulo="Chaves de acesso"
        descricao="Ligue outros programas ao Saldo: um atalho do celular, uma planilha ou outro site seu. Cada chave vale só para esta empresa."
      >
        {chaves.length > 0 && (
          <ul className="divide-borda divide-y">
            {chaves.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="font-medium break-words">{c.nome}</p>
                  <p className="text-texto-2 text-[13px]">
                    <span className="font-mono">{c.inicio}…</span> · {c.podeLancar ? "consulta e lança" : "só consulta"} ·{" "}
                    <span className={c.vencida ? "text-perigo" : ""}>{c.validade}</span> · {c.uso}
                    {c.dono && ` · de ${c.dono}`}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secundario text-perigo"
                  disabled={pendente}
                  onClick={() => {
                    if (confirm(`Desligar “${c.nome}”? O programa que usa esta chave para de funcionar na hora.`))
                      rodar(() => desligarChaveApi(c.id), "Chave desligada");
                  }}
                >
                  Desligar
                </button>
              </li>
            ))}
          </ul>
        )}
        {criada ? (
          <ChaveNova chave={criada} site={site} onGuardei={() => setCriada(null)} />
        ) : (
          <NovaChave podeEditar={podeEditar} pedirSenha={pedirSenha} onCriada={setCriada} />
        )}
      </Secao>

      <Secao id="como-usar" titulo="Como usar" descricao="Um pedido com a chave já lança, escrito como você escreve aqui: “uber 24,50 ontem”.">
        <div className="space-y-6">
          <div>
            <h3 className="font-medium">No iPhone, lançar com a Siri ou com um toque</h3>
            <ol className="text-texto-2 mt-2 list-decimal space-y-1.5 pl-5 text-[14px]">
              <li>No app Atalhos, crie um atalho e adicione “Solicitar Entrada”, com a pergunta “Quanto e com o quê?”.</li>
              <li>
                Adicione “Obter Conteúdo de URL” com o endereço <span className="font-mono text-[13px] break-all select-all">{site}/api/v1/lancamentos</span>
              </li>
              <li>Em “Mostrar Mais”, escolha o método POST.</li>
              <li>
                Em Cabeçalhos, adicione <span className="font-mono text-[13px]">Authorization</span> com o valor{" "}
                <span className="font-mono text-[13px]">Bearer</span>, um espaço e a sua chave.
              </li>
              <li>
                Em Corpo da Solicitação, deixe JSON e adicione um campo de texto chamado <span className="font-mono text-[13px]">texto</span>, com a “Entrada
                Fornecida”.
              </li>
              <li>
                Para ouvir a confirmação, adicione “Obter Valor do Dicionário”, com a chave <span className="font-mono text-[13px]">mensagem</span>, e depois
                “Falar Texto”.
              </li>
              <li>Dê um nome curto, como “Lançar gasto”. Aí é só dizer “E aí Siri, Lançar gasto”.</li>
            </ol>
          </div>
          <div>
            <h3 className="font-medium">Em outro site ou programa</h3>
            <p className="text-texto-2 mt-1 text-[14px]">
              Dá para lançar, listar, cancelar e ver contas, categorias e o resumo do mês. A{" "}
              <a className="text-marca underline underline-offset-2" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
                documentação técnica
              </a>{" "}
              está no formato OpenAPI, que as ferramentas de programação já entendem. São até 120 pedidos por minuto.
            </p>
          </div>
        </div>
      </Secao>
    </>
  );
}
