import "server-only";
import * as webpush from "web-push";
import { servicoDePush } from "@/lib/seguranca";

export interface InscricaoPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface MensagemPush {
  titulo: string;
  corpo: string;
  url?: string;
  tag?: string;
}

let configurado = false;

/** Notificações precisam das chaves VAPID (geradas uma vez, nas variáveis de ambiente). */
export function pushDisponivel(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  if (!configurado) {
    webpush.setVapidDetails(process.env.NEXT_PUBLIC_SITE_URL || "https://meus-gastos-jade-three.vercel.app", pub, priv);
    configurado = true;
  }
  return true;
}

/** Envia; devolve "expirada" quando o navegador já cancelou a inscrição (apagar do banco). */
export async function enviarPush(i: InscricaoPush, m: MensagemPush): Promise<"ok" | "expirada" | "falhou"> {
  if (!pushDisponivel()) return "falhou";
  if (!servicoDePush(i.endpoint)) return "expirada"; // inscrição antiga para outro endereço: apaga
  try {
    await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, JSON.stringify(m), {
      TTL: 60 * 60 * 12,
      urgency: "normal",
    });
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "expirada" : "falhou";
  }
}
