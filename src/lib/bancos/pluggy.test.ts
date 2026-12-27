import { afterEach, describe, expect, it, vi } from "vitest";
import type { TransacaoExtrato } from "../financas/extrato";
import { semOsDeOutraFonte, type ItemNaConta } from "./fontes";
import { bancosDisponiveis, obterProvedor, provedorAtual } from "./indice";
import { criarProvedorPluggy, diaDaPluggy, traduzirConta } from "./pluggy";
import { lerDoProvedor, sincronizarConta } from "./sincronizar";

const ITEM = "11111111-1111-4111-8111-111111111111";
const CORRENTE = "22222222-2222-4222-8222-222222222222";
const CARTAO = "33333333-3333-4333-8333-333333333333";
const HOJE = "2026-12-25";
const periodo = { de: "2026-12-01", ate: HOJE };

const tx = (x: object) => ({
  id: "p1",
  providerId: "b1",
  date: "2026-12-10T15:00:00.000Z",
  description: "Mercado",
  amount: -10.1,
  type: "DEBIT",
  status: "POSTED",
  ...x,
});

/** Uma Pluggy de mentira. Guarda os pedidos e responde o que o teste mandar. */
function pluggy(respostas: { item?: object; transacoes?: Record<string, object>; status?: (caminho: string, n: number) => number } = {}) {
  const pedidos: { url: URL; init: RequestInit }[] = [];
  const buscar = (async (entrada: string, init: RequestInit) => {
    const url = new URL(entrada);
    pedidos.push({ url, init });
    const status = respostas.status?.(url.pathname, pedidos.filter((p) => p.url.pathname === url.pathname).length) ?? 200;
    const corpo =
      url.pathname === "/auth"
        ? { apiKey: `chave-${pedidos.length}` }
        : url.pathname.startsWith("/items/")
          ? (respostas.item ?? { status: "UPDATED", connector: { name: "Banco Exemplo" } })
          : url.pathname === "/accounts"
            ? {
                results: [
                  {
                    id: CORRENTE,
                    type: "BANK",
                    number: "0001/12345-0",
                    name: "Conta Corrente",
                    owner: "Fulano",
                    taxNumber: "111",
                    balance: 1200.55,
                    currencyCode: "BRL",
                    updatedAt: "2026-12-25T01:00:00.000Z",
                  },
                  { id: CARTAO, type: "CREDIT", number: "9876", name: "Cartão Exemplo", balance: 300, currencyCode: "BRL" },
                ],
              }
            : (respostas.transacoes?.[url.searchParams.get("after") ?? ""] ?? { results: [], next: null });
    return new Response(JSON.stringify(status === 200 ? corpo : { message: "conta 12345-0" }), { status });
  }) as unknown as typeof fetch;
  return { pedidos, provedor: criarProvedorPluggy({ clientId: "id", clientSecret: "segredo" }, { buscar }) };
}

describe("Pluggy", () => {
  it("diz quando o banco foi lido, se a Pluggy informar", async () => {
    const lido = "2026-12-24T02:13:06.435Z";
    expect(await pluggy({ item: { status: "UPDATED", lastUpdatedAt: lido } }).provedor.lidoEm!(ITEM)).toBe(lido);
    expect(await pluggy().provedor.lidoEm!(ITEM)).toBeNull();
  });

  it("conecta pelo código, sem aceitar outra coisa no lugar dele", async () => {
    const { provedor, pedidos } = pluggy();
    expect(await provedor.conectar(` ${ITEM.toUpperCase()} `)).toEqual({ externoId: ITEM, instituicao: "Banco Exemplo" });
    const antes = pedidos.length;
    await expect(provedor.conectar("../auth?x=1")).rejects.toThrow("não parece");
    expect(pedidos).toHaveLength(antes);
  });

  it("o cartão que vem só com a categoria é chamado de cartão", () => {
    const nome = (type: string, name: string | null) => traduzirConta({ id: CARTAO, type, name }).nome;
    expect([nome("CREDIT", "gold"), nome("CREDIT", null), nome("CREDIT", "CARTAO BLACK"), nome("CREDIT", "Gift Card"), nome("BANK", null)]).toEqual([
      "Cartão gold",
      "Cartão",
      "CARTAO BLACK",
      "Gift Card",
      "Conta",
    ]);
  });

  it("das contas, só passa nome, tipo e final", async () => {
    expect(await pluggy().provedor.contas(ITEM)).toEqual([
      { id: CORRENTE, nome: "Conta Corrente", tipo: "corrente", final: "3450" },
      { id: CARTAO, nome: "Cartão Exemplo", tipo: "cartao", final: "9876" },
    ]);
  });

  it("lê o saldo no dia do Brasil e não inventa saldo de cartão", async () => {
    const { provedor } = pluggy();
    expect(await provedor.saldo(ITEM, CORRENTE)).toEqual({ centavos: 1200_55, data: "2026-12-24" });
    expect(await provedor.saldo(ITEM, CARTAO)).toBeNull();
    await expect(provedor.saldo(ITEM, ITEM)).rejects.toThrow("não encontrou essa conta");
  });

  it("dia: meia-noite UTC é a própria data; com hora, vale o fuso daqui", () => {
    expect(diaDaPluggy("2026-12-10T00:00:00.000Z")).toBe("2026-12-10");
    expect(diaDaPluggy("2026-12-10T03:00:00.000Z")).toBe("2026-12-10");
    expect(diaDaPluggy("2026-12-10T01:30:00.000Z")).toBe("2026-12-09");
    expect(diaDaPluggy("2026-12-10")).toBe("2026-12-10");
    expect(diaDaPluggy("ontem")).toBe("");
  });

  it("lê todas as páginas, com o sinal certo na conta e no cartão, e reaproveita a chave", async () => {
    const { provedor, pedidos } = pluggy({
      transacoes: {
        "": {
          results: [tx({}), tx({ id: "p2", providerId: "b2", amount: 1500, type: "CREDIT", description: "Pix" })],
          next: `?accountId=${CARTAO}&after=abc%3D%3D`,
        },
        "abc==": { results: [tx({ id: "p3", providerId: "b3", amount: 19.99 })], next: null },
      },
    });
    const r = await lerDoProvedor(provedor, { externoId: ITEM, contaId: CORRENTE, contaBanco: "x" }, periodo);
    expect(r.itens.map((i) => i.valorCentavos)).toEqual([-10_10, 1500_00, -19_99]);
    expect(pedidos.filter((p) => p.url.pathname === "/auth")).toHaveLength(1);
    const lidas = pedidos.filter((p) => p.url.pathname === "/v2/transactions");
    // O endereço da próxima página é montado aqui: do que veio, só o cursor é aproveitado.
    expect(lidas.map((p) => p.url.searchParams.get("accountId"))).toEqual([CORRENTE, CORRENTE]);
    expect(lidas.every((p) => new Headers(p.init.headers).get("X-API-KEY"))).toBe(true);
  });

  it("deixa de fora agendamentos e o que está fora do período; no cartão, traz a fatura aberta", async () => {
    const results = [
      tx({ id: "1", providerId: "a", status: "PENDING" }),
      tx({ id: "2", providerId: null, status: "PENDING" }),
      tx({ id: "3", providerId: "c", date: "2026-12-26T12:00:00.000Z" }),
      tx({ id: "4", providerId: "d" }),
      tx({ id: "5", providerId: null }),
    ];
    const { provedor } = pluggy({ transacoes: { "": { results } } });
    const ids = async (conta: string) => (await provedor.transacoes(ITEM, conta, periodo)).itens.map((i) => i.id);
    expect(await ids(CORRENTE)).toEqual(["d", "5"]);
    expect(await ids(CARTAO)).toEqual(["a", "d", "5"]);
  });

  it("sem o código do próprio banco, reconhece pela data, valor e descrição; parcelas têm códigos diferentes", async () => {
    const results = [
      tx({ providerId: null }),
      tx({ creditCardMetadata: { installmentNumber: 1 } }),
      tx({ creditCardMetadata: { installmentNumber: 2 }, date: "2026-12-11T15:00:00.000Z" }),
    ];
    const r = await lerDoProvedor(pluggy({ transacoes: { "": { results } } }).provedor, { externoId: ITEM, contaId: CARTAO, contaBanco: "x" }, periodo);
    expect(r.itens.map((i) => i.externoId)).toEqual([undefined, "b1#1", "b1#2"]);
  });

  it("autorização vencida é erro, e não 'nada novo'", async () => {
    for (const item of [{ status: "LOGIN_ERROR" }, { status: "OUTDATED", error: { code: "USER_AUTHORIZATION_EXPIRED" } }]) {
      await expect(pluggy({ item }).provedor.transacoes(ITEM, CORRENTE, periodo)).rejects.toThrow("nova autorização");
    }
  });

  it("chave vencida: pede outra uma vez só", async () => {
    const { provedor, pedidos } = pluggy({ status: (c, n) => (c === "/accounts" && n === 1 ? 401 : 200) });
    expect(await provedor.saldo(ITEM, CORRENTE)).not.toBeNull();
    expect(pedidos.filter((p) => p.url.pathname === "/auth")).toHaveLength(2);
    const nunca = pluggy({ status: (c) => (c === "/accounts" ? 401 : 200) });
    await expect(nunca.provedor.saldo(ITEM, CORRENTE)).rejects.toThrow("não encontrou");
    expect(nunca.pedidos.filter((p) => p.url.pathname === "/accounts")).toHaveLength(2);
  });

  it("explica cada falha sem repetir o que a Pluggy respondeu", async () => {
    const falha = (caminho: string, status: number) =>
      pluggy({ status: (c) => (c === caminho ? status : 200) })
        .provedor.saldo(ITEM, CORRENTE)
        .then(
          () => "",
          (e: Error) => e.message,
        );
    expect(await falha("/auth", 401)).toContain("recusou os códigos");
    expect(await falha("/accounts", 404)).toContain("não encontrou");
    expect(await falha("/accounts", 429)).toContain("Espere um minuto");
    expect(await falha("/accounts", 500)).toContain("não respondeu");
    for (const s of [404, 429, 500]) expect(await falha("/accounts", s)).not.toContain("12345");
  });

  it("volta 60 dias a cada vez, porque a compra no cartão só fecha com a fatura", async () => {
    const { provedor, pedidos } = pluggy({ transacoes: { "": { results: [tx({})] } } });
    const supabase = { rpc: async () => ({ data: { extrato: "x", importadas: 1, ignoradas: 0, com_erro: 0 }, error: null }) } as unknown as Parameters<
      typeof sincronizarConta
    >[0];
    const alvo = { conexaoId: "c", externoId: ITEM, contaExterna: CORRENTE, contaId: "k", contaBanco: "x" };
    const pedido: string[] = [];
    const r = await sincronizarConta(supabase, provedor, alvo, HOJE, HOJE, async (de, ate) => {
      pedido.push(de, ate);
      return [{ data: "2026-12-10", valorCentavos: -10_10, descricao: "COMPRA MERCADO", deOutraFonte: true }];
    });
    expect(pedido).toEqual(["2026-10-26", HOJE]);
    expect(pedidos.find((p) => p.url.pathname === "/v2/transactions")!.url.searchParams.get("dateFrom")).toBe("2026-10-25");
    expect(r).toEqual({ ok: true, resultado: { importadas: 1, ignoradas: 1, comErro: 0, extrato: "x" } });
  });
});

describe("arquivo e sincronização na mesma conta", () => {
  const item = (descricao: string, externoId?: string, valorCentavos = -10_00): TransacaoExtrato => ({
    data: "2026-12-10",
    valorCentavos,
    descricao,
    ...(externoId && { externoId }),
  });
  const deArquivo = (descricao: string, externoId?: string): ItemNaConta => ({ ...item(descricao, externoId), deOutraFonte: true });
  const nossa = (descricao: string, externoId?: string): ItemNaConta => ({ ...item(descricao, externoId), deOutraFonte: false });

  it("não repete o que veio do arquivo, um para um", () => {
    const [a, b] = [item("Mercado", "1"), item("Padaria", "2")];
    expect(semOsDeOutraFonte([a, b], [deArquivo("COMPRA MERCADO")])).toHaveLength(1);
    // A descrição igual ganha, seja qual for a ordem.
    expect(semOsDeOutraFonte([a, b], [deArquivo("PADARIA")])).toEqual([a]);
    expect(semOsDeOutraFonte([a, b], [deArquivo("x"), deArquivo("y"), deArquivo("z")])).toEqual([]);
    expect(semOsDeOutraFonte([a, item("Outro valor", "3", -11_00)], [deArquivo("x")]).map((i) => i.externoId)).toEqual(["3"]);
    expect(semOsDeOutraFonte([a, b], [])).toEqual([a, b]);
  });
  it("sincronizar de novo não troca quem é quem", () => {
    const [a, b] = [item("Mercado", "1"), item("Padaria", "2")];
    // Na primeira vez A casou com o arquivo e B entrou. Na segunda, em outra ordem, nada novo pode entrar.
    const passou = semOsDeOutraFonte([b, a], [deArquivo("COMPRA"), nossa("Padaria", "2")]);
    expect(passou).toEqual([b]); // segue, e o banco de dados o ignora pelo código
    // Um item do arquivo que já recebeu o código também não prende outro.
    expect(semOsDeOutraFonte([a, b], [deArquivo("COMPRA", "1")])).toEqual([a, b]);
    expect(semOsDeOutraFonte([item("Mercado")], [deArquivo("COMPRA"), nossa("Mercado")])).toHaveLength(1);
  });
});

describe("quem pode usar a Pluggy", () => {
  afterEach(() => vi.unstubAllEnvs());
  const DONA = "c0000000-0000-4000-8000-000000000001";
  const ligar = (extra: Record<string, string> = {}) => {
    for (const [k, v] of Object.entries({
      NODE_ENV: "production",
      BANCOS_SIMULADOS: "",
      PLUGGY_CLIENT_ID: "a",
      PLUGGY_CLIENT_SECRET: "b",
      PLUGGY_EMPRESA: DONA,
      ...extra,
    }))
      vi.stubEnv(k, v);
  };
  it("só a empresa configurada, também por uma conexão gravada por fora", () => {
    ligar();
    expect(provedorAtual(DONA)?.id).toBe("pluggy");
    expect(bancosDisponiveis("c0000000-0000-4000-8000-000000000002")).toBe(false);
    expect(() => obterProvedor("pluggy", "c0000000-0000-4000-8000-000000000002")).toThrow("não está mais disponível");
  });
  it("falta uma variável: desligada para todos", () => {
    for (const falta of ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_EMPRESA"]) {
      ligar({ [falta]: "" });
      expect(bancosDisponiveis(DONA)).toBe(false);
      expect(bancosDisponiveis("")).toBe(false);
    }
  });
});
