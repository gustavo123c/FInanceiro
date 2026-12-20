"use client";

import { useRef, useState, useTransition } from "react";
import { AlertTriangle, Upload } from "lucide-react";
import { enviarExtrato } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { lerExtratos, type ExtratoOFX } from "@/lib/financas/ofx";
import { lerTexto } from "@/lib/ler-texto";

/** Lê o OFX no navegador e envia só os itens. Pergunta antes se o arquivo parece ser de outra conta. */
export function EnviarExtrato({ contaId, nomeConta, contaBancoAnterior }: { contaId: string; nomeConta: string; contaBancoAnterior: string | null }) {
  const { toast } = useApp();
  const refArquivo = useRef<HTMLInputElement>(null);
  const [ocupado, iniciar] = useTransition();
  const [duvida, setDuvida] = useState<{ nome: string; extratos: ExtratoOFX[] } | null>(null);
  const erro = (mensagem: string) => toast({ mensagem, tipo: "erro" });

  async function enviar(nome: string, e: ExtratoOFX) {
    if (e.itens.length > 5000) return erro("Esse extrato tem mais de 5.000 itens. Baixe um período menor no banco.");
    const r = await enviarExtrato({ contaId, nomeArquivo: nome.slice(-200), ...e });
    if (!r.ok) return erro(r.erro);
    setDuvida(null);
    const novos = r.novos === 1 ? "1 item novo" : `${r.novos} itens novos`;
    toast({
      mensagem: r.novos ? `Extrato lido: ${novos}${r.repetidos ? `, ${r.repetidos} já estavam aqui` : ""}` : "Extrato lido. Nada novo desde o último envio",
    });
  }

  function escolher(arquivo: File | undefined) {
    if (refArquivo.current) refArquivo.current.value = ""; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    iniciar(async () => {
      if (arquivo.size > 10 * 1024 * 1024) return erro("O arquivo passa de 10 MB. Baixe um período menor no banco.");
      let extratos: ExtratoOFX[] = [];
      try {
        extratos = lerExtratos(await lerTexto(arquivo));
      } catch {
        // cai no aviso abaixo
      }
      if (!extratos.length) return erro("Não achei um extrato nesse arquivo. No site do banco, baixe o extrato no formato OFX.");
      const outraConta = contaBancoAnterior && extratos[0].contaBanco && extratos[0].contaBanco !== contaBancoAnterior;
      if (extratos.length > 1 || outraConta) return setDuvida({ nome: arquivo.name, extratos });
      await enviar(arquivo.name, extratos[0]);
    });
  }

  return (
    <>
      <button type="button" className="btn btn-primario btn-sm" disabled={ocupado} onClick={() => refArquivo.current?.click()}>
        <Upload className="size-4" aria-hidden /> {ocupado ? "Lendo…" : "Enviar extrato (OFX)"}
      </button>
      <input
        ref={refArquivo}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label="Arquivo do extrato"
        accept=".ofx,.qfx,application/x-ofx,application/vnd.intu.qfx"
        onChange={(e) => escolher(e.target.files?.[0])}
      />
      <Folha aberta={!!duvida} onFechar={() => setDuvida(null)} titulo="De qual conta é?">
        {duvida && (
          <div className="space-y-3 px-5 pb-5 md:px-6">
            <p className="flex gap-2 text-[14px]">
              <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
              {duvida.extratos.length > 1
                ? `O arquivo tem ${duvida.extratos.length} contas. Escolha a que corresponde a ${nomeConta}.`
                : `Os extratos anteriores de ${nomeConta} eram de “${contaBancoAnterior}”. Este é de outra conta. Se for engano, feche e abra a conta certa.`}
            </p>
            <ul className="space-y-2">
              {duvida.extratos.map((e, k) => (
                <li key={k}>
                  <button
                    type="button"
                    className="ring-borda hover:bg-superficie-2 w-full rounded-xl p-3 text-left ring-1"
                    disabled={ocupado}
                    onClick={() => iniciar(() => enviar(duvida.nome, e))}
                  >
                    <span className="block text-[14px] font-medium">Usar {e.contaBanco ?? "conta sem número"}</span>
                    <span className="text-texto-2 block text-[12.5px]">
                      {formatarData(e.inicio)} a {formatarData(e.fim)} · {e.itens.length} {e.itens.length === 1 ? "item" : "itens"}
                      {e.saldo ? ` · saldo ${formatarBRL(e.saldo.centavos)}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Folha>
    </>
  );
}
