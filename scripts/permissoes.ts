// Confere as permissões de cada perfil chamando a API do banco direto, sem passar pelas telas do site.
// Uso: npm run permissoes   (depois de npm run seed; só roda contra o Supabase LOCAL)
//
// Entra como cada pessoa da demonstração e tenta ler e escrever. O perfil de consulta não pode mudar nada;
// ninguém apaga lançamento nem mexe no histórico. As tentativas que deveriam passar não mudam dados:
// gravam o mesmo valor que já estava. O que sai na tela são só nomes de testes, nunca dados.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { emailDoUsuario } from "../src/lib/login";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SENHA = process.env.SEED_SENHA ?? "saldo-demo-2026";
if (!url || !publica) throw new Error("Rode com: npm run permissoes");
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) throw new Error(`Recusado: ${url} não é local.`);

type Esperado = "pode" | "não pode";
type Teste = { nome: string; esperado: Record<string, Esperado>; rodar: (s: SupabaseClient, ctx: Contexto) => Promise<boolean> };
type Contexto = { empresa: string; usuario: string; transacao: { id: string; conferido: boolean }; conta: { id: string; nome: string } };

const PERFIS = { marina: "Administrador", rafael: "Financeiro", tiago: "Consulta", camila: "Consulta" } as const;
const todos = (e: Esperado) => Object.fromEntries(Object.keys(PERFIS).map((p) => [p, e])) as Record<string, Esperado>;
const soLeitura: Record<string, Esperado> = { marina: "pode", rafael: "pode", tiago: "não pode", camila: "não pode" };
const uuidFalso = "00000000-0000-4000-8000-000000000000";

/** Mudou alguma linha? Um bloqueio por RLS devolve zero linhas; um bloqueio por permissão devolve erro. */
const mudou = (r: { error: unknown; data: unknown[] | null }) => !r.error && (r.data?.length ?? 0) > 0;

const TESTES: Teste[] = [
  { nome: "ler lançamentos", esperado: todos("pode"), rodar: async (s) => mudou(await s.from("transacoes").select("id").limit(1)) },
  {
    nome: "ler relatórios (saldos das contas)",
    esperado: todos("pode"),
    rodar: async (s) => mudou(await s.rpc("saldos_das_contas", { p_hoje: "2026-12-31" })),
  },
  {
    nome: "editar lançamento",
    esperado: soLeitura,
    rodar: async (s, c) => mudou(await s.from("transacoes").update({ conferido: c.transacao.conferido }).eq("id", c.transacao.id).select("id")),
  },
  {
    nome: "cancelar lançamento",
    // Só tenta onde não pode: para quem pode, cancelar mudaria dados de verdade.
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) => mudou(await s.from("transacoes").update({ status: "cancelado" }).eq("id", c.transacao.id).select("id")),
  },
  {
    nome: "criar lançamento",
    esperado: soLeitura,
    rodar: async (s, c) => {
      const r = await s
        .from("transacoes")
        .insert({
          empresa_id: c.empresa,
          usuario_id: c.usuario,
          tipo: "saida",
          valor_centavos: 1,
          descricao: "teste de permissão",
          descricao_normalizada: "teste de permissao",
          chave_dedup: `permissao-${crypto.randomUUID()}`,
          data: "2026-12-01",
          conta_id: c.conta.id,
        })
        .select("id");
      // Se passou (quem pode), desfaz cancelando: registro financeiro não se apaga.
      if (mudou(r)) await s.from("transacoes").update({ status: "cancelado" }).eq("id", r.data![0].id);
      return mudou(r);
    },
  },
  {
    nome: "apagar lançamento de vez",
    esperado: todos("não pode"),
    rodar: async (s, c) => mudou(await s.from("transacoes").delete().eq("id", c.transacao.id).select("id")),
  },
  {
    nome: "editar conta bancária",
    esperado: soLeitura,
    rodar: async (s, c) => mudou(await s.from("contas").update({ nome: c.conta.nome }).eq("id", c.conta.id).select("id")),
  },
  {
    nome: "cadastrar categoria",
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) =>
      mudou(await s.from("categorias").insert({ empresa_id: c.empresa, usuario_id: c.usuario, nome: "Teste", nome_normalizado: "teste" }).select("id")),
  },
  {
    nome: "cadastrar cliente ou fornecedor",
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) =>
      mudou(await s.from("pessoas").insert({ empresa_id: c.empresa, usuario_id: c.usuario, nome: "Teste", nome_normalizado: "teste" }).select("id")),
  },
  {
    nome: "conciliar extrato",
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) => !(await s.rpc("conciliar", { p_pares: [{ item: uuidFalso, transacao: c.transacao.id }] })).error,
  },
  {
    nome: "importar extrato",
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) =>
      !(
        await s.rpc("importar_extrato", {
          p: {
            conta_id: c.conta.id,
            origem: "csv",
            nome_arquivo: "x.csv",
            inicio: "2026-12-01",
            fim: "2026-12-01",
            iniciada_em: new Date().toISOString(),
            itens: [],
          },
        })
      ).error,
  },
  {
    nome: "enviar documento",
    esperado: { tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) =>
      !(await s.storage.from("anexos").upload(`${c.empresa}/${crypto.randomUUID()}.pdf`, new Blob(["%PDF-1.4"]), { contentType: "application/pdf" })).error,
  },
  {
    nome: "mudar o próprio perfil para administrador",
    esperado: { rafael: "não pode", tiago: "não pode", camila: "não pode" },
    rodar: async (s, c) => mudou(await s.from("membros").update({ papel: "admin" }).eq("usuario_id", c.usuario).select("usuario_id")),
  },
  {
    nome: "mexer no histórico de alterações",
    esperado: todos("não pode"),
    rodar: async (s) => mudou(await s.from("auditoria").update({ antes: null }).neq("id", 0).select("id")),
  },
  {
    nome: "apagar o histórico de alterações",
    esperado: todos("não pode"),
    rodar: async (s) => mudou(await s.from("auditoria").delete().neq("id", 0).select("id")),
  },
];

async function main() {
  let falhas = 0;
  for (const [usuario, perfil] of Object.entries(PERFIS)) {
    const s = createClient(url!, publica!, { auth: { persistSession: false } });
    const { data: login, error } = await s.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: SENHA });
    if (error) throw new Error(`Não entrou como ${usuario}. Rode npm run seed antes.`);
    const { data: membro } = await s.from("membros").select("empresa_id").eq("usuario_id", login.user.id).limit(1).single();
    const { data: t } = await s.from("transacoes").select("id, conferido").neq("status", "cancelado").limit(1).single();
    const { data: conta } = await s.from("contas").select("id, nome").limit(1).single();
    const ctx: Contexto = { empresa: membro!.empresa_id, usuario: login.user.id, transacao: t!, conta: conta! };
    console.log(`\n${usuario} (${perfil})`);
    for (const teste of TESTES) {
      const esperado = teste.esperado[usuario];
      if (!esperado) continue;
      const passou = await teste.rodar(s, ctx);
      const ok = passou === (esperado === "pode");
      if (!ok) falhas++;
      console.log(`  ${ok ? "ok  " : "FALHA"} ${esperado.padEnd(8)} ${teste.nome}${ok ? "" : ` (resultado: ${passou ? "conseguiu" : "não conseguiu"})`}`);
    }
    await s.auth.signOut();
  }
  console.log(falhas ? `\n${falhas} permissão(ões) erradas.` : "\nTodas as permissões conferem.");
  process.exit(falhas ? 1 : 0);
}

main();
