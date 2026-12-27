"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, FileSpreadsheet, Upload } from "lucide-react";
import { enviarExtrato } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { ValorLiquido } from "@/components/ui/Valor";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import {
  detectarColunasExtrato,
  lerExtratoCSV,
  mapaCompleto,
  MAX_ITENS_EXTRATO,
  sinalTrocado,
  type CampoCSV,
  type ExtratoLido,
  type MapaCSV,
} from "@/lib/financas/extrato";
import { ehOFX, lerExtratos } from "@/lib/financas/ofx";
import { lerCSV } from "@/lib/financas/planilha-celulas";
import { lerTexto } from "@/lib/ler-texto";
import { semQueda } from "@/lib/acao-cliente";

type Arquivo =
  | { origem: "ofx"; nome: string; extratos: ExtratoLido[]; escolhido: number }
  | { origem: "csv"; nome: string; linhas: string[][]; linhaCabecalho: number; mapa: MapaCSV; inverter: boolean };

const CAMPOS: { campo: CampoCSV; rotulo: string }[] = [
  { campo: "data", rotulo: "Data" },
  { campo: "descricao", rotulo: "Descrição" },
  { campo: "valor", rotulo: "Valor (com sinal)" },
  { campo: "entrada", rotulo: "Valor que entrou" },
  { campo: "saida", rotulo: "Valor que saiu" },
  { campo: "saldo", rotulo: "Saldo depois" },
  { campo: "natureza", rotulo: "Débito ou crédito (D/C)" },
];
const PREVIA = 20;
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** Lê o extrato no navegador (OFX ou CSV), mostra uma prévia com os erros por linha e envia só os itens. */
export function EnviarExtrato({
  contaId,
  nomeConta,
  contaBancoAnterior,
  hoje,
}: {
  contaId: string;
  nomeConta: string;
  contaBancoAnterior: string | null;
  hoje: string;
}) {
  const { toast } = useApp();
  const refArquivo = useRef<HTMLInputElement>(null);
  const [lendo, iniciarLeitura] = useTransition();
  const [salvando, iniciar] = useTransition();
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [tudo, setTudo] = useState(false);
  const erro = (mensagem: string) => toast({ mensagem, tipo: "erro" });

  const lido = useMemo(
    () => (!arquivo ? null : arquivo.origem === "ofx" ? arquivo.extratos[arquivo.escolhido] : lerExtratoCSV(arquivo.linhas, { ...arquivo, hoje })),
    [arquivo, hoje],
  );
  const entrou = lido?.itens.reduce((s, i) => s + Math.max(0, i.valorCentavos), 0) ?? 0;
  const saiu = lido?.itens.reduce((s, i) => s + Math.min(0, i.valorCentavos), 0) ?? 0;
  const outraConta = arquivo?.origem === "ofx" && contaBancoAnterior && lido?.contaBanco && lido.contaBanco !== contaBancoAnterior;
  const demais = (lido?.itens.length ?? 0) > MAX_ITENS_EXTRATO;

  function escolher(f: File | undefined) {
    if (refArquivo.current) refArquivo.current.value = ""; // permite escolher o mesmo arquivo de novo
    if (!f) return;
    iniciarLeitura(async () => {
      if (f.size > 10 * 1024 * 1024) return erro("O arquivo passa de 10 MB. Baixe um período menor no banco.");
      setTudo(false);
      let texto = "";
      try {
        texto = await lerTexto(f);
      } catch {
        return erro("Não foi possível abrir o arquivo.");
      }
      if (ehOFX(texto)) {
        const extratos = lerExtratos(texto);
        if (!extratos.length) return erro("Não achei lançamentos nesse arquivo. Baixe o extrato de novo no site do banco.");
        return setArquivo({ origem: "ofx", nome: f.name, extratos, escolhido: 0 });
      }
      const linhas = /\.(csv|tsv|txt)$/i.test(f.name) ? lerCSV(texto).filter((l, i, t) => i < t.length - 1 || l.some(Boolean)) : [];
      if (!linhas.some((l) => l.length > 1)) return erro("Esse arquivo não é um extrato em OFX ou CSV.");
      const colunas = detectarColunasExtrato(linhas);
      setArquivo({ origem: "csv", nome: f.name, linhas, ...colunas, inverter: sinalTrocado(linhas, colunas) });
    });
  }

  function importar() {
    if (!arquivo || !lido) return;
    iniciar(async () => {
      const r = await semQueda(() => enviarExtrato({ contaId, origem: arquivo.origem, nomeArquivo: arquivo.nome.slice(-200), ...lido }));
      if (!r.ok) return erro(r.erro);
      setArquivo(null);
      const partes = [
        r.importadas ? plural(r.importadas, "item novo", "itens novos") : "Nada novo",
        r.ignoradas ? `${plural(r.ignoradas, "já estava aqui", "já estavam aqui")}` : "",
        r.comErro ? plural(r.comErro, "linha com erro", "linhas com erro") : "",
      ];
      toast({ mensagem: `Extrato importado. ${partes.filter(Boolean).join(", ")}.` });
    });
  }

  const colunas = arquivo?.origem === "csv" ? Math.max(...arquivo.linhas.slice(0, 30).map((l) => l.length)) : 0;
  const nomeColuna = (k: number) => {
    if (arquivo?.origem !== "csv") return "";
    const exemplo = arquivo.linhas[arquivo.linhaCabecalho >= 0 ? arquivo.linhaCabecalho : 0]?.[k] ?? "";
    return `${k + 1}ª coluna${exemplo ? `: ${exemplo.slice(0, 24)}` : ""}`;
  };
  const mudarCSV = (p: Partial<Extract<Arquivo, { origem: "csv" }>>) => setArquivo((a) => (a?.origem === "csv" ? { ...a, ...p } : a));

  return (
    <>
      <button type="button" className="btn btn-primario btn-sm" disabled={lendo} onClick={() => refArquivo.current?.click()}>
        <Upload className="size-4" aria-hidden /> {lendo ? "Lendo…" : "Importar extrato"}
      </button>
      <input
        ref={refArquivo}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label="Arquivo do extrato"
        accept=".ofx,.qfx,.csv,.tsv,.txt,application/x-ofx,application/vnd.intu.qfx,text/csv"
        onChange={(e) => escolher(e.target.files?.[0])}
      />
      <Folha
        aberta={!!arquivo}
        onFechar={() => setArquivo(null)}
        titulo="Conferir antes de importar"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setArquivo(null)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primario" disabled={salvando || demais || !lido || (!lido.itens.length && !lido.saldo)} onClick={importar}>
              {salvando ? "Importando…" : `Importar ${lido?.itens.length ? plural(lido.itens.length, "item", "itens") : ""}`}
            </button>
          </div>
        }
      >
        {arquivo && (
          <div className="space-y-4 px-5 pb-5 text-[14px] md:px-6">
            <p className="flex items-center gap-2">
              <FileSpreadsheet className="text-marca size-5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                <b className="font-medium">{arquivo.nome}</b> <span className="text-texto-2">para {nomeConta}</span>
              </span>
              <button type="button" className="btn btn-fantasma btn-sm shrink-0" onClick={() => refArquivo.current?.click()}>
                Trocar
              </button>
            </p>

            {outraConta && (
              <p role="alert" className="flex gap-2">
                <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
                Os extratos anteriores de {nomeConta} eram de “{contaBancoAnterior}” e este é de “{lido?.contaBanco}”. Confira se é a conta certa.
              </p>
            )}
            {arquivo.origem === "ofx" && arquivo.extratos.length > 1 && (
              <label className="block">
                <span className="rotulo">O arquivo tem {arquivo.extratos.length} contas. Qual é esta?</span>
                <select className="campo mt-1" value={arquivo.escolhido} onChange={(e) => setArquivo({ ...arquivo, escolhido: Number(e.target.value) })}>
                  {arquivo.extratos.map((x, k) => (
                    <option key={k} value={k}>
                      {x.contaBanco ?? `Conta ${k + 1}`} · {plural(x.itens.length, "item", "itens")}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {arquivo.origem === "csv" && (
              <fieldset className="ring-borda rounded-xl p-3 ring-1">
                <legend className="rotulo px-1">Colunas do arquivo</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="text-texto-2 text-[12.5px]">Cabeçalho</span>
                    <select
                      className="campo mt-1 py-2 text-sm"
                      value={arquivo.linhaCabecalho}
                      onChange={(e) => mudarCSV({ linhaCabecalho: Number(e.target.value) })}
                    >
                      <option value={-1}>O arquivo não tem cabeçalho</option>
                      {arquivo.linhas.slice(0, 25).map((l, k) => (
                        <option key={k} value={k}>
                          Linha {k + 1}: {l.filter(Boolean).join(" · ").slice(0, 50) || "vazia"}
                        </option>
                      ))}
                    </select>
                  </label>
                  {CAMPOS.map(({ campo, rotulo }) => (
                    <label key={campo} className="block">
                      <span className="text-texto-2 text-[12.5px]">{rotulo}</span>
                      <select
                        className="campo mt-1 py-2 text-sm"
                        value={arquivo.mapa[campo] ?? ""}
                        onChange={(e) => mudarCSV({ mapa: { ...arquivo.mapa, [campo]: e.target.value === "" ? undefined : Number(e.target.value) } })}
                      >
                        <option value="">Não tem</option>
                        {Array.from({ length: colunas }, (_, k) => (
                          <option key={k} value={k}>
                            {nomeColuna(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[var(--marca)]"
                    checked={arquivo.inverter}
                    onChange={(e) => mudarCSV({ inverter: e.target.checked })}
                  />
                  Trocar o sinal (neste arquivo, o que saiu está positivo)
                </label>
                {!mapaCompleto(arquivo.mapa) && (
                  <p className="text-alerta mt-1 text-[13px]">Escolha a coluna da data e a do valor (ou as de entrada e saída).</p>
                )}
              </fieldset>
            )}

            {lido && (
              <>
                {demais && (
                  <p role="alert" className="text-perigo">
                    São mais de {MAX_ITENS_EXTRATO.toLocaleString("pt-BR")} itens. Baixe um período menor no banco.
                  </p>
                )}
                {lido.itens.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    {[
                      ["Período", `${formatarData(lido.inicio)} a ${formatarData(lido.fim)}`],
                      ["Entrou", formatarBRL(entrou)],
                      ["Saiu", formatarBRL(-saiu)],
                      ["Saldo no banco", lido.saldo ? formatarBRL(lido.saldo.centavos) : "Não informado"],
                    ].map(([r, v]) => (
                      <div key={r} className="min-w-0">
                        <dt className="text-texto-3 text-[12px]">{r}</dt>
                        {/* O período tem duas datas: quebra no "a" em vez de invadir a coluna do lado. */}
                        <dd className="valor text-[13.5px] font-medium whitespace-normal">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {lido.erros.length > 0 && (
                  <details className="ring-borda rounded-xl ring-1" open={lido.erros.length <= 5}>
                    <summary className="text-alerta cursor-pointer px-3 py-2.5 font-medium">
                      {plural(lido.erros.length, "linha com erro não entra", "linhas com erro não entram")}
                    </summary>
                    <ul className="border-borda max-h-48 overflow-y-auto border-t px-3 py-2 text-[13px]">
                      {lido.erros.slice(0, 200).map((e, k) => (
                        <li key={k} className="flex gap-3 py-0.5">
                          <span className="valor text-texto-3 w-20 shrink-0">Linha {e.linha}</span>
                          <span>{e.motivo}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {lido.itens.length > 0 ? (
                  <div>
                    <h3 className="rotulo mb-1">Prévia</h3>
                    <ul className="divide-borda ring-borda divide-y rounded-xl ring-1">
                      {lido.itens.slice(0, tudo ? undefined : PREVIA).map((i, k) => (
                        <li key={k} className="flex items-baseline gap-3 px-3 py-2 text-[13px]">
                          <span className="text-texto-2 valor shrink-0 text-[12px]">{i.data.split("-").reverse().join("/")}</span>
                          <span className="min-w-0 flex-1 truncate" title={i.descricao}>
                            {i.descricao}
                          </span>
                          <ValorLiquido centavos={i.valorCentavos} className="shrink-0" />
                        </li>
                      ))}
                    </ul>
                    {!tudo && lido.itens.length > PREVIA && (
                      <button type="button" className="text-marca min-h-11 text-[13px] font-medium" onClick={() => setTudo(true)}>
                        Ver os {lido.itens.length}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-texto-2">Nenhum lançamento para importar com essas escolhas.</p>
                )}
                <p className="text-texto-3 text-[12.5px]">Pode importar o mesmo período de novo: o que já está aqui não duplica.</p>
              </>
            )}
          </div>
        )}
      </Folha>
    </>
  );
}
