"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, MessageCircle, QrCode } from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { linkWhatsApp, mensagemCobranca, mensagemComPix, type Devedor } from "@/lib/financas/cobranca";
import { payloadPix } from "@/lib/financas/pix";
import { useApp } from "./contexto";

/** Cobrança de uma pessoa: QR Code e "Pix copia e cola" com o valor certo, e mensagem pronta no WhatsApp. */
export function CobrarPix({ devedor, onFechar }: { devedor: Devedor | null; onFechar: () => void }) {
  const { dados, toast } = useApp();
  const pix = dados.pix;
  const [svg, setSvg] = useState<{ para: string; svg: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const codigo = devedor && pix ? payloadPix({ ...pix, valorCentavos: devedor.total }) : null;

  useEffect(() => {
    if (!codigo) return;
    let vivo = true;
    // O desenho do QR só é baixado aqui. Sem internet, fica o "copia e cola".
    import("qrcode")
      .then((m) => m.default.toString(codigo, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }))
      .then((s) => vivo && setSvg({ para: codigo, svg: s }))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [codigo]);

  async function copiar() {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      navigator.vibrate?.(10);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast({ mensagem: "Não consegui copiar. Toque e segure o código para copiar.", tipo: "erro" });
    }
  }

  const texto = devedor ? (codigo ? mensagemComPix(devedor, codigo) : mensagemCobranca(devedor)) : "";

  return (
    <Folha
      aberta={!!devedor}
      onFechar={onFechar}
      titulo={devedor ? `Cobrar ${devedor.nome.split(/\s+/)[0]}` : "Cobrar"}
      rodape={
        devedor && (
          <a
            href={linkWhatsApp(texto)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primario h-11 w-full"
            onClick={() => navigator.vibrate?.(10)}
          >
            <MessageCircle className="size-4" aria-hidden /> Enviar no WhatsApp
          </a>
        )
      }
    >
      {devedor && (
        <div className="space-y-4 px-5 pt-1 pb-5 md:px-6">
          <div className="text-center">
            <p className="text-texto-2 text-[13px]">{devedor.nome} te deve</p>
            <p className="valor text-entrada text-[32px] font-semibold">{formatarBRL(devedor.total)}</p>
            {devedor.itens.length > 1 && (
              <ul className="text-texto-3 mt-1 text-[12.5px]">
                {devedor.itens.map((t) => (
                  <li key={t.id}>
                    {t.descricao}: {formatarBRL(t.valorCentavos)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {codigo ? (
            <>
              <div className="mx-auto w-fit rounded-2xl bg-white p-3 shadow-sm">
                {svg?.para === codigo ? (
                  <div className="size-[200px] [&_svg]:size-full" role="img" aria-label="QR Code do Pix" dangerouslySetInnerHTML={{ __html: svg.svg }} />
                ) : (
                  <div className="esqueleto size-[200px] rounded-lg" aria-hidden />
                )}
              </div>
              <p className="text-texto-3 text-center text-[12px]">Pix para {pix!.nome} · a pessoa lê o QR Code ou cola o código no app do banco.</p>
              <button type="button" onClick={copiar} className="btn btn-secundario h-11 w-full">
                {copiado ? <Check className="text-entrada size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copiado ? "Copiado!" : "Copiar Pix copia e cola"}
              </button>
              <p className="text-texto-3 text-[12px]">A mensagem do WhatsApp já vai com o código. Quando o dinheiro cair, toque em “Recebi” no lançamento.</p>
            </>
          ) : (
            <div className="bg-superficie-2 rounded-xl p-4 text-[13.5px]">
              <p className="flex items-center gap-2 font-medium">
                <QrCode className="text-marca size-4" aria-hidden /> Cobre com QR Code do Pix
              </p>
              <p className="text-texto-2 mt-1">Cadastre sua chave Pix uma vez e as cobranças já vão com o valor certinho para a pessoa pagar.</p>
              <Link href="/ajustes#pix" className="btn btn-secundario btn-sm mt-3" onClick={onFechar}>
                Cadastrar chave Pix
              </Link>
            </div>
          )}
        </div>
      )}
    </Folha>
  );
}
