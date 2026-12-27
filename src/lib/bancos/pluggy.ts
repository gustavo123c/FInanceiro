// Pluggy (Open Finance): lê saldo e transações das conexões que a pessoa autorizou no Pluggy Passport. Só leitura.
// Referência: https://docs.pluggy.ai/en/docs/guides/meu-pluggy-personal-use
import { z } from "zod";
import { FUSO, somarDias } from "../financas/datas";
import { ErroProvedor, type ContaBancaria, type ProvedorBancario, type TransacaoDoBanco } from "./tipos";

const ENDERECO = "https://api.pluggy.ai";
/** A chave vale 2 horas; troca um pouco antes. */
const VIDA_DA_CHAVE = 110 * 60_000;
const ESPERA = 15_000;
/** A compra no cartão só fecha com a fatura, e o banco pode mexer nela até lá. O que já veio é ignorado. */
const FOLGA = 60;

const SEM_RESPOSTA = "A Pluggy não respondeu. Tente de novo mais tarde.";
const CODIGOS_RECUSADOS =
  "A Pluggy recusou os códigos de acesso. Eles vencem em 180 dias: gere novos em Acesso à API, no Pluggy Passport, e troque no servidor.";
const NAO_ACHOU = "A Pluggy não encontrou essa conexão. Confira o código e se ela está marcada em Acesso à API, no Pluggy Passport.";
const PRECISA_RENOVAR = "O banco pediu uma nova autorização. Renove a conexão no Pluggy Passport e sincronize de novo.";

const Item = z.object({
  status: z.string().nullish(),
  executionStatus: z.string().nullish(),
  lastUpdatedAt: z.string().nullish(),
  error: z.object({ code: z.string().nullish() }).nullish(),
  connector: z.object({ name: z.string().nullish() }).nullish(),
});
const Conta = z.object({
  id: z.uuid(),
  type: z.string(),
  number: z.string().nullish(),
  name: z.string().nullish(),
  marketingName: z.string().nullish(),
  balance: z.number().nullish(),
  currencyCode: z.string().nullish(),
  updatedAt: z.string().nullish(),
});
const Transacao = z.object({
  id: z.string(),
  providerId: z.string().nullish(),
  date: z.string().nullish(),
  description: z.string().nullish(),
  descriptionRaw: z.string().nullish(),
  amount: z.number().nullish(),
  amountInAccountCurrency: z.number().nullish(),
  type: z.string().nullish(),
  status: z.string().nullish(),
  creditCardMetadata: z.object({ installmentNumber: z.number().nullish() }).nullish(),
});
type ContaPluggy = z.infer<typeof Conta>;

const diaAqui = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });

/** Meia-noite em UTC é um dia sem hora: vale o que está escrito. Com hora, vale o dia no Brasil. */
export function diaDaPluggy(texto: string | null | undefined): string {
  if (!texto) return "";
  if (/^\d{4}-\d{2}-\d{2}($|T00:00(:00(\.0+)?)?Z?$)/.test(texto)) return texto.slice(0, 10);
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? "" : diaAqui.format(d);
}

const centavos = (v: number) => Math.round(Math.abs(v) * 100);

export function traduzirTransacao(t: z.infer<typeof Transacao>): TransacaoDoBanco {
  const valor = t.amountInAccountCurrency ?? t.amount;
  // O sinal do valor muda entre conta e cartão; o tipo não: DEBIT é dinheiro que saiu.
  const sinal = t.type === "CREDIT" ? 1 : t.type === "DEBIT" ? -1 : null;
  const parcela = t.creditCardMetadata?.installmentNumber;
  return {
    id: t.providerId ? `${t.providerId}${parcela ? `#${parcela}` : ""}` : t.id,
    // Sem o código do próprio banco, o da Pluggy pode mudar entre uma consulta e outra.
    ...(!t.providerId && { idMuda: true }),
    data: diaDaPluggy(t.date),
    valorCentavos: valor == null || sinal === null ? null : sinal * centavos(valor),
    descricao: t.description || t.descriptionRaw || null,
  };
}

export function traduzirConta(c: ContaPluggy): ContaBancaria {
  const cartao = c.type === "CREDIT";
  const nome = (c.marketingName || c.name || "").trim();
  return {
    id: c.id,
    // Alguns bancos mandam só "gold" ou "platinum": sozinho, ninguém reconhece como o seu cartão.
    nome: (cartao && !/cart[aã]o|card/i.test(nome) ? `Cartão ${nome}`.trim() : nome || "Conta").slice(0, 60),
    tipo: cartao ? "cartao" : "corrente",
    final: (c.number ?? "").replace(/\D/g, "").slice(-4),
  };
}

export function criarProvedorPluggy(
  acesso: { clientId: string; clientSecret: string },
  { buscar = fetch, endereco = ENDERECO }: { buscar?: typeof fetch; endereco?: string } = {},
): ProvedorBancario {
  let chave: { valor: Promise<string>; ate: number } | null = null;

  async function pedir(caminho: string, opcoes: RequestInit): Promise<Response> {
    try {
      return await buscar(`${endereco}${caminho}`, { ...opcoes, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(ESPERA) });
    } catch {
      throw new ErroProvedor(SEM_RESPOSTA);
    }
  }

  async function novaChave(): Promise<string> {
    const r = await pedir("/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: acesso.clientId, clientSecret: acesso.clientSecret }),
    });
    if (r.status >= 400 && r.status < 500 && r.status !== 429) throw new ErroProvedor(CODIGOS_RECUSADOS);
    const lida = r.ok ? z.object({ apiKey: z.string().min(1) }).safeParse(await r.json().catch(() => null)) : null;
    if (!lida?.success) throw new ErroProvedor(SEM_RESPOSTA);
    return lida.data.apiKey;
  }

  function chaveValida(): Promise<string> {
    if (!chave || chave.ate < Date.now()) {
      const nova = { valor: novaChave(), ate: Date.now() + VIDA_DA_CHAVE };
      chave = nova;
      nova.valor.catch(() => {
        if (chave === nova) chave = null;
      });
    }
    return chave.valor;
  }

  async function ler<T>(caminho: string, formato: z.ZodType<T>, seProibido?: T): Promise<T> {
    let r = await pedir(caminho, { headers: { "X-API-KEY": await chaveValida() } });
    if (r.status === 401 || r.status === 403) {
      chave = null; // pode ter vencido antes da hora: tenta uma vez com outra
      r = await pedir(caminho, { headers: { "X-API-KEY": await chaveValida() } });
    }
    if (r.status === 403 && seProibido) return seProibido;
    if (r.status === 429) throw new ErroProvedor("Foram consultas demais em pouco tempo. Espere um minuto e tente de novo.");
    if (r.status >= 400 && r.status < 500) throw new ErroProvedor(NAO_ACHOU);
    if (!r.ok) throw new ErroProvedor(SEM_RESPOSTA);
    const lido = formato.safeParse(await r.json().catch(() => null));
    if (!lido.success) throw new ErroProvedor("A Pluggy respondeu de um jeito que o Saldo não entende.");
    return lido.data;
  }

  const codigo = (id: string) => {
    const lido = z.uuid().safeParse(id.trim());
    if (!lido.success) throw new ErroProvedor("Esse código não parece o de uma conexão. Copie de novo no Pluggy Passport.");
    return lido.data.toLowerCase();
  };

  /** Com a autorização vencida a Pluggy devolve listas vazias, sem erro. Sem esta conferência, pareceria "nada novo". */
  async function conferirItem(externoId: string) {
    const item = await ler(`/items/${codigo(externoId)}`, Item, {}); // sem permissão para ver a conexão, seguem as contas
    if (item.status === "LOGIN_ERROR" || item.status === "WAITING_USER_INPUT" || item.error?.code === "USER_AUTHORIZATION_EXPIRED") {
      throw new ErroProvedor(PRECISA_RENOVAR);
    }
    return item;
  }

  const listarContas = async (externoId: string) =>
    (await ler(`/accounts?itemId=${codigo(externoId)}`, z.object({ results: z.array(Conta) }))).results.filter((c) => (c.currencyCode ?? "BRL") === "BRL");

  async function acharConta(externoId: string, contaId: string) {
    const conta = (await listarContas(externoId)).find((c) => c.id === contaId);
    if (!conta) throw new ErroProvedor("O banco não encontrou essa conta.");
    return conta;
  }

  return {
    id: "pluggy",
    nome: "Pluggy",
    simulado: false,
    porCodigo: true,
    folga: FOLGA,
    ritmo: "cerca de uma vez por dia",
    async lidoEm(externoId) {
      const quando = (await conferirItem(externoId)).lastUpdatedAt;
      return quando && !Number.isNaN(Date.parse(quando)) ? quando : null;
    },
    async instituicoes() {
      return [];
    },
    async conectar(codigoDaConexao) {
      const externoId = codigo(codigoDaConexao);
      const [item, contas] = await Promise.all([conferirItem(externoId), listarContas(externoId)]);
      if (!contas.length) throw new ErroProvedor("Essa conexão ainda não tem contas. Espere o Pluggy Passport terminar de ler o banco e tente de novo.");
      return { externoId, instituicao: (item.connector?.name ?? "").trim().slice(0, 80) || "Banco" };
    },
    async contas(externoId) {
      const [, contas] = await Promise.all([conferirItem(externoId), listarContas(externoId)]);
      return contas.map(traduzirConta);
    },
    async saldo(externoId, contaId) {
      const c = await acharConta(externoId, contaId);
      // No cartão vem o limite usado, com parcelas futuras: não é o saldo da conta.
      if (c.type === "CREDIT" || c.balance == null) return null;
      return { centavos: Math.sign(c.balance) * centavos(c.balance), data: diaDaPluggy(c.updatedAt) || diaAqui.format(new Date()) };
    },
    async transacoes(externoId, contaId, { de, ate, cursor }) {
      // A conta precisa ser desta conexão, e a conexão precisa estar valendo.
      const [conta] = await Promise.all([acharConta(externoId, contaId), conferirItem(externoId)]);
      // As datas da Pluggy são em UTC: pede um dia a mais de cada lado e corta pelo dia daqui.
      const busca = new URLSearchParams({ accountId: conta.id, dateFrom: somarDias(de, -1), dateTo: somarDias(ate, 2) });
      if (cursor) busca.set("after", cursor);
      const pagina = await ler(`/v2/transactions?${busca}`, z.object({ results: z.array(Transacao), next: z.string().nullish() }));
      const cartao = conta.type === "CREDIT";
      const itens = pagina.results
        // Pendente em conta é agendamento. No cartão é compra da fatura aberta: só entra se der para reconhecê-la depois.
        .filter((t) => t.status !== "PENDING" || (cartao && !!t.providerId))
        .map(traduzirTransacao)
        .filter((t) => !t.data || (t.data >= de && t.data <= ate));
      return { itens, proximo: pagina.next ? new URLSearchParams(pagina.next.replace(/^[^?]*\?/, "")).get("after") : null };
    },
    async desconectar() {
      // A conexão é da pessoa, no Pluggy Passport: o Saldo só deixa de ler.
    },
  };
}
