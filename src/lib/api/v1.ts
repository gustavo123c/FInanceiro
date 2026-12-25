// O que toda rota da API v1 divide: ler a chave, chamar o banco e responder sempre no mesmo formato.
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { io } from "next/cache";
import { z } from "zod";
import { hojeISO } from "@/lib/financas/datas";
import { cliente } from "@/lib/limite-login";
import { registrarErro } from "@/lib/seguranca";
import { chaveBemEscrita } from "./chave";
import type { Contexto } from "./lancar";
import { PedidoRecusado } from "./lancar";

const CODIGOS: Record<number, string> = {
  400: "pedido_invalido",
  401: "chave_invalida",
  403: "sem_permissao",
  404: "nao_encontrado",
  409: "possivel_repetido",
  413: "grande_demais",
  422: "dados_invalidos",
  429: "muitos_pedidos",
  500: "erro_interno",
};

/** Recusa com o código HTTP certo e uma frase para quem está programando. */
export class Recusa extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const SEM_CACHE = { "Cache-Control": "no-store" };

function responderErro(e: unknown): NextResponse {
  const [status, mensagem] =
    e instanceof Recusa
      ? [e.status, e.message]
      : e instanceof PedidoRecusado
        ? [422, e.message]
        : e instanceof z.ZodError
          ? [422, e.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ")]
          : [500, "Algo deu errado aqui. Tente de novo em instantes."];
  if (status === 500) registrarErro("api v1", e);
  return NextResponse.json(
    { erro: { codigo: CODIGOS[status] ?? "erro", mensagem }, mensagem },
    {
      status,
      headers: { ...SEM_CACHE, ...(status === 401 && { "WWW-Authenticate": "Bearer" }), ...(status === 429 && { "Retry-After": "60" }) },
    },
  );
}

export interface Pedido<P> {
  req: NextRequest;
  params: P;
  hoje: string;
  /** Chama uma função api_* do banco com a chave de quem pediu. */
  banco: <T>(funcao: string, argumentos?: Record<string, unknown>) => Promise<T>;
  contexto: () => Promise<Contexto>;
}

/** Embrulha uma rota: confere a chave, trata os erros e responde sem cache. */
export function rota<P = Record<string, never>>(f: (p: Pedido<P>) => Promise<{ corpo: unknown; status?: number }>) {
  return async (req: NextRequest, { params }: { params: Promise<P> }) => {
    await io(); // sempre na hora: depende da chave e do relógio. Fora do try, porque no build ele recusa de propósito
    try {
      const chave = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
      if (!chave) throw new Recusa(401, "Envie a chave no cabeçalho: Authorization: Bearer saldo_…");
      if (!chaveBemEscrita(chave)) throw new Recusa(401, "Chave inválida, vencida ou desligada.");
      const db = cliente();
      const banco = async <T>(funcao: string, argumentos: Record<string, unknown> = {}): Promise<T> => {
        const { data, error } = await db.rpc(funcao, { p_chave: chave, ...argumentos });
        if (!error) return data as T;
        // As funções da API recusam com PT4xx; o limite do plano e outras regras, com P0001. As duas trazem frase para a pessoa.
        const status = /^PT(4\d\d)$/.exec(error.code ?? "")?.[1];
        if (status) throw new Recusa(Number(status), error.message);
        if (error.code === "P0001") throw new Recusa(422, error.message);
        throw error;
      };
      const hoje = hojeISO();
      const { corpo, status = 200 } = await f({
        req,
        params: await params,
        hoje,
        banco,
        contexto: () => banco<Contexto>("api_contexto", { p_hoje: hoje }),
      });
      return NextResponse.json(corpo, { status, headers: SEM_CACHE });
    } catch (e) {
      return responderErro(e);
    }
  };
}

const MAX_CORPO = 10_000;

export async function lerCorpo<T extends z.ZodType>(req: NextRequest, esquema: T): Promise<z.infer<T>> {
  const texto = await req.text();
  if (texto.length > MAX_CORPO) throw new Recusa(413, "Pedido grande demais.");
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    throw new Recusa(400, "O corpo precisa ser um JSON.");
  }
  return esquema.parse(corpo);
}

export function idDaRota(id: string): string {
  if (!z.uuid().safeParse(id).success) throw new Recusa(404, "Lançamento não encontrado.");
  return id;
}

export function existe<T>(x: T | null): T {
  if (x === null) throw new Recusa(404, "Lançamento não encontrado.");
  return x;
}
