import { describe, expect, it } from "vitest";
import { baseDoItem } from "../financas/extrato";
import { INICIO_SIMULADO, POR_PAGINA, criarProvedorSimulado } from "./simulado";
import { inicioDaBusca, lerDoProvedor, sincronizarConta } from "./sincronizar";
import { ErroProvedor, type ProvedorBancario } from "./tipos";

const HOJE = "2026-12-15";
const provedor = criarProvedorSimulado(() => HOJE);
const alvo = (externoId: string) => ({ externoId, contaId: "aurora-cc", contaBanco: "final 1001" });
const tudo = { de: INICIO_SIMULADO, ate: HOJE };

describe("provedor simulado", () => {
  it("lista contas só com o final e pagina sem perder nem repetir", async () => {
    const { externoId } = await provedor.conectar("aurora");
    expect((await provedor.contas(externoId)).map((c) => c.final)).toEqual(["1001", "1002"]);
    const primeira = await provedor.transacoes(externoId, "aurora-cc", tudo);
    expect(primeira.itens).toHaveLength(POR_PAGINA);
    expect(primeira.proximo).not.toBeNull();
    const e = await lerDoProvedor(provedor, alvo(externoId), tudo);
    expect(e.itens.length).toBeGreaterThan(POR_PAGINA);
    expect(new Set(e.itens.map((i) => i.externoId)).size).toBe(e.itens.length);
    expect(e.erros).toEqual([]);
  });
  it("devolve o mesmo depois de reconectar, e o saldo é a soma", async () => {
    const [a, b] = [await provedor.conectar("aurora"), await provedor.conectar("aurora")];
    expect(a.externoId).not.toBe(b.externoId);
    const [x, y] = await Promise.all([lerDoProvedor(provedor, alvo(a.externoId), tudo), lerDoProvedor(provedor, alvo(b.externoId), tudo)]);
    expect(x).toEqual(y);
    expect(x.saldo).toEqual({ data: HOJE, centavos: 48_000_00 + x.itens.reduce((s, i) => s + i.valorCentavos, 0) });
  });
  it("tem transações iguais no mesmo dia com códigos diferentes", async () => {
    const { externoId } = await provedor.conectar("aurora");
    const { itens } = await lerDoProvedor(provedor, alvo(externoId), { de: "2026-12-10", ate: "2026-12-10" });
    const tarifas = itens.filter((i) => i.descricao === "TARIFA PIX");
    expect(tarifas).toHaveLength(2);
    expect(baseDoItem(tarifas[0])).toBe(baseDoItem(tarifas[1]));
    expect(tarifas[0].externoId).not.toBe(tarifas[1].externoId);
  });
  it("não inventa transações no futuro nem aceita conta ou conexão desconhecida", async () => {
    const { externoId } = await provedor.conectar("horizonte");
    const r = await provedor.transacoes(externoId, "horizonte-cc", { de: "2026-12-16", ate: "2027-01-31" });
    expect(r).toEqual({ itens: [], proximo: null });
    await expect(provedor.contas("outra")).rejects.toThrow(ErroProvedor);
    await expect(provedor.saldo(externoId, "aurora-cc")).rejects.toThrow(ErroProvedor);
    await expect(provedor.conectar("banco-real")).rejects.toThrow(ErroProvedor);
  });
});

describe("sincronização", () => {
  const chamadas: { nome: string; args: Record<string, unknown> }[] = [];
  const supabase = {
    rpc: (nome: string, args: Record<string, unknown>) => {
      chamadas.push({ nome, args });
      return Promise.resolve({ data: { extrato: "x", importadas: 3, ignoradas: 1, com_erro: 1 }, error: null });
    },
  } as unknown as Parameters<typeof sincronizarConta>[0];
  const conta = { conexaoId: "cx", externoId: "sim-aurora-1", contaExterna: "aurora-cc", contaId: "c1", contaBanco: "final 1001" };

  it("busca 90 dias na primeira vez e depois volta 7", () => {
    expect(inicioDaBusca(null, HOJE)).toBe("2026-09-16");
    expect(inicioDaBusca("2026-12-10", HOJE)).toBe("2026-12-03");
  });
  it("relata a transação inválida e importa as outras, com qualquer provedor", async () => {
    const outro: ProvedorBancario = {
      ...provedor,
      id: "outro",
      transacoes: async () => ({
        itens: [
          { id: "1", data: "2026-12-01", valorCentavos: -100, descricao: "Certa" },
          { id: "2", data: "2026-13-01", valorCentavos: -100, descricao: "Data impossível" },
          { id: "3", data: "2026-12-01", valorCentavos: 10.5, descricao: "Centavo quebrado" },
        ],
        proximo: null,
      }),
    };
    const r = await sincronizarConta(supabase, outro, conta, null, HOJE);
    expect(r).toEqual({ ok: true, resultado: { importadas: 3, ignoradas: 1, comErro: 1, extrato: "x" } });
    const p = chamadas.at(-1)!.args.p as { itens: { externo_id: string }[]; erros: unknown[]; origem: string };
    expect(p.origem).toBe("outro");
    expect(p.itens.map((i) => i.externo_id)).toEqual(["1"]);
    expect(p.erros).toEqual([
      { linha: 2, motivo: "Data inválida ou ausente" },
      { linha: 3, motivo: "Valor inválido ou ausente" },
    ]);
  });
  it("falha do banco vai para o histórico sem vazar detalhes", async () => {
    const r = await sincronizarConta(supabase, provedor, { ...conta, externoId: "sim-instavel-1", contaExterna: "instavel-cc" }, null, HOJE);
    expect(r).toMatchObject({ ok: false, erro: expect.stringContaining("não respondeu") });
    expect(chamadas.at(-1)!.nome).toBe("registrar_falha_sincronizacao");
    const quebrado: ProvedorBancario = { ...provedor, transacoes: () => Promise.reject(new Error("conta 12345-6 senha")) };
    expect(await sincronizarConta(supabase, quebrado, conta, null, HOJE)).toEqual({ ok: false, erro: "Não foi possível falar com o banco." });
    expect(JSON.stringify(chamadas.at(-1))).not.toContain("12345-6");
  });
  it("não fica preso se o provedor repetir a página", async () => {
    const repete: ProvedorBancario = { ...provedor, transacoes: async () => ({ itens: [], proximo: "x" }) };
    await expect(lerDoProvedor(repete, alvo("x"), tudo)).rejects.toThrow("não terminou");
  });
});
