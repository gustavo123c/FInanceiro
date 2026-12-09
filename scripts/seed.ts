// Dados fictícios de uma empresa para desenvolvimento e demonstração.
// Uso: npm run seed   (lê .env.local: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e SUPABASE_SERVICE_ROLE_KEY)
//
// SEGURANÇA: só roda contra um Supabase LOCAL (127.0.0.1/localhost). Para outro endereço é preciso
// SEED_PERMITIR_REMOTO=1 de propósito — nunca rode isto no banco de produção.
import { createClient } from "@supabase/supabase-js";
import { chaveDuplicata, normalizar } from "../src/lib/financas/texto";
import { emailDoUsuario } from "../src/lib/login";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SENHA = process.env.SEED_SENHA ?? "saldo-demo-2026";
if (!url || !chave || !publica)
  throw new Error("Defina NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e SUPABASE_SERVICE_ROLE_KEY no .env.local");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url) && process.env.SEED_PERMITIR_REMOTO !== "1") {
  throw new Error(`Seed recusado: ${url} não é local. Ele apaga e recria usuários de demonstração.`);
}

const admin = createClient(url, chave, { auth: { persistSession: false } });

type Papel = "admin" | "editor" | "visualizador";
const EQUIPE: { usuario: string; nome: string; papel: Papel; cargo: string }[] = [
  { usuario: "marina", nome: "Marina Couto", papel: "admin", cargo: "Diretora financeira" },
  { usuario: "rafael", nome: "Rafael Nunes", papel: "editor", cargo: "Controller" },
  { usuario: "beatriz", nome: "Beatriz Alves", papel: "editor", cargo: "Analista financeira" },
  { usuario: "tiago", nome: "Tiago Moreira", papel: "visualizador", cargo: "Diretor de operações" },
  { usuario: "camila", nome: "Camila Rocha", papel: "visualizador", cargo: "Contadora (externa)" },
];

const CATEGORIAS = [
  ["Folha de pagamento", "users", "#338ced"],
  ["Fornecedores e materiais", "shopping-bag", "#e76624"],
  ["Impostos e taxas", "circle-ellipsis", "#00a888"],
  ["Aluguel e condomínio", "home", "#d28e05"],
  ["Software e SaaS", "repeat", "#9887ef"],
  ["Marketing", "party-popper", "#e24d8b"],
  ["Viagens e deslocamento", "car", "#0aac23"],
  ["Serviços profissionais", "graduation-cap", "#eb6263"],
] as const;

const CENTROS = [
  ["CC-100", "Comercial"],
  ["CC-200", "Operações"],
  ["CC-300", "Administrativo"],
  ["OB-01", "Obra Residencial Vila Nova"],
  ["OB-02", "Obra Galpão Jundiaí"],
] as const;

// Gerador determinístico: a demonstração é sempre igual.
let semente = 42;
const aleatorio = () => (semente = (semente * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const escolher = <T>(l: readonly T[]) => l[Math.floor(aleatorio() * l.length)];
const dia = (base: Date, delta: number) => {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

async function recriarUsuarios() {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const emails = new Set(EQUIPE.map((e) => emailDoUsuario(e.usuario)));
  const antigos = (data?.users ?? []).filter((u) => u.email && emails.has(u.email));
  // Apaga a empresa de demonstração anterior (os dados vão em cascata) e os usuários.
  const marina = antigos.find((u) => u.email === emailDoUsuario("marina"));
  if (marina) {
    const { data: m } = await admin.from("membros").select("empresa_id").eq("usuario_id", marina.id);
    for (const x of m ?? []) await admin.from("empresas").delete().eq("id", x.empresa_id);
  }
  for (const u of antigos) await admin.auth.admin.deleteUser(u.id);
}

async function main() {
  await recriarUsuarios();

  // 1) Admin cria a conta: o banco já cria a empresa dele com as categorias padrão.
  const { data: dm, error: em } = await admin.auth.admin.createUser({
    email: emailDoUsuario("marina"),
    password: SENHA,
    email_confirm: true,
    user_metadata: { nome: "Marina Couto" },
  });
  if (em) throw em;
  const marina = dm.user.id;
  const { data: perfil } = await admin.from("usuarios").select("empresa_atual_id").eq("id", marina).single();
  const empresa = perfil!.empresa_atual_id as string;
  await admin.from("empresas").update({ nome: "Atlas Engenharia Ltda", documento: "12.345.678/0001-90", plano_id: "equipe" }).eq("id", empresa);
  await admin.from("usuarios").update({ onboarding_ok: true, modo_cartao: "por_compra" }).eq("id", marina);
  await admin.from("membros").update({ cargo: "Diretora financeira" }).eq("empresa_id", empresa).eq("usuario_id", marina);

  // 2) Demais pessoas entram direto na empresa, com papel e cargo.
  const ids: Record<string, string> = { marina };
  for (const p of EQUIPE.slice(1)) {
    const { data, error } = await admin.auth.admin.createUser({
      email: emailDoUsuario(p.usuario),
      password: SENHA,
      email_confirm: true,
      user_metadata: { nome: p.nome },
      app_metadata: { empresa_id: empresa, papel: p.papel, cargo: p.cargo },
    });
    if (error) throw error;
    ids[p.usuario] = data.user.id;
  }

  // 3) Estrutura: categorias da empresa, centros de custo, contas e fornecedores/clientes.
  await admin
    .from("categorias")
    .update({ arquivada: true })
    .eq("empresa_id", empresa)
    .in("nome_normalizado", ["lazer", "moradia", "saude", "educacao", "combustivel", "alimentacao", "transferencia para pessoas"]);
  const { data: cats, error: ec } = await admin
    .from("categorias")
    .insert(
      CATEGORIAS.map(([nome, icone, cor], i) => ({ empresa_id: empresa, usuario_id: marina, nome, nome_normalizado: normalizar(nome), icone, cor, ordem: i })),
    )
    .select("id, nome");
  if (ec) throw ec;
  const cat = new Map(cats!.map((c) => [c.nome, c.id]));
  const { data: centros } = await admin
    .from("centros_custo")
    .insert(CENTROS.map(([codigo, nome]) => ({ empresa_id: empresa, usuario_id: marina, codigo, nome })))
    .select("id, codigo");
  const cc = new Map(centros!.map((c) => [c.codigo, c.id]));
  const { data: contaPrincipal } = await admin.from("contas").select("id").eq("empresa_id", empresa).single();
  await admin.from("contas").update({ nome: "Conta PJ principal" }).eq("id", contaPrincipal!.id);
  await admin.from("contas").insert({ empresa_id: empresa, usuario_id: marina, nome: "Cartão corporativo", tipo: "cartao", dia_vencimento: 15 });
  const NOMES = [
    "Cimentos Vale Azul",
    "Locadora Prime Máquinas",
    "Lima & Associados Contabilidade",
    "Grupo Solaris",
    "Incorporadora Ventura",
    "Elétrica Paulista",
  ];
  const { data: pessoas } = await admin
    .from("pessoas")
    .insert(NOMES.map((nome) => ({ empresa_id: empresa, usuario_id: marina, nome, nome_normalizado: normalizar(nome) })))
    .select("id, nome");
  const pessoa = new Map(pessoas!.map((p) => [p.nome, p.id]));

  // 4) Lançamentos: 3 meses fechados (pagos) + o mês atual com fila de aprovação e contas a pagar.
  const hoje = new Date();
  const editores = [ids.rafael, ids.beatriz, ids.marina];
  type L = {
    tipo: "entrada" | "saida";
    valor: number;
    data: string;
    descricao: string;
    categoria?: string;
    pessoa?: string;
    centro?: string;
    status?: "pendente" | "em_revisao" | "aprovado" | "pago";
    prioridade?: "baixa" | "media" | "alta" | "urgente";
    vencimento?: string;
    responsavel?: string;
  };
  const lancamentos: L[] = [];
  for (let m = 3; m >= 0; m--) {
    const inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - m, 1));
    const passado = m > 0;
    const d = (n: number) => dia(inicio, n);
    const ate = passado ? 28 : Math.max(1, hoje.getUTCDate() - 1);
    const fixos: L[] = [
      {
        tipo: "saida",
        valor: 18640000 + Math.round(aleatorio() * 900000),
        data: d(4),
        descricao: "Folha de pagamento",
        categoria: "Folha de pagamento",
        centro: "CC-300",
      },
      { tipo: "saida", valor: 1280000, data: d(9), descricao: "Aluguel escritório Faria Lima", categoria: "Aluguel e condomínio", centro: "CC-300" },
      {
        tipo: "saida",
        valor: 389700 + Math.round(aleatorio() * 20000),
        data: d(10),
        descricao: "Simples Nacional (DAS)",
        categoria: "Impostos e taxas",
        centro: "CC-300",
      },
      { tipo: "saida", valor: 214900, data: d(12), descricao: "Licenças Autodesk e Microsoft 365", categoria: "Software e SaaS", centro: "CC-200" },
      {
        tipo: "saida",
        valor: 450000,
        data: d(15),
        descricao: "Honorários contábeis",
        categoria: "Serviços profissionais",
        pessoa: "Lima & Associados Contabilidade",
        centro: "CC-300",
      },
      {
        tipo: "entrada",
        valor: 42500000 + Math.round(aleatorio() * 3000000),
        data: d(5),
        descricao: "Medição mensal — Residencial Vila Nova",
        pessoa: "Incorporadora Ventura",
        centro: "OB-01",
      },
      { tipo: "entrada", valor: 18750000, data: d(20), descricao: "Parcela contrato Galpão Jundiaí", pessoa: "Grupo Solaris", centro: "OB-02" },
    ];
    for (const f of fixos) if (Number(f.data.slice(8)) <= ate) lancamentos.push({ ...f, status: "pago" });
    const variaveis = passado ? 18 : Math.round(ate * 0.9);
    for (let i = 0; i < variaveis; i++) {
      const tipoCompra = escolher([
        ["Concreto usinado 30 m³", "Fornecedores e materiais", "Cimentos Vale Azul", "OB-01", 2200000],
        ["Locação de retroescavadeira", "Fornecedores e materiais", "Locadora Prime Máquinas", "OB-02", 980000],
        ["Material elétrico", "Fornecedores e materiais", "Elétrica Paulista", "OB-01", 640000],
        ["Passagens e hospedagem — visita técnica", "Viagens e deslocamento", undefined, "CC-200", 310000],
        ["Campanha LinkedIn Ads", "Marketing", undefined, "CC-100", 250000],
        ["Combustível frota", "Viagens e deslocamento", undefined, "CC-200", 120000],
      ] as const);
      lancamentos.push({
        tipo: "saida",
        valor: Math.round(tipoCompra[4] * (0.6 + aleatorio() * 0.8)),
        data: d(1 + Math.floor(aleatorio() * ate)),
        descricao: tipoCompra[0],
        categoria: tipoCompra[1],
        pessoa: tipoCompra[2],
        centro: tipoCompra[3],
        status: "pago",
        responsavel: escolher(editores),
      });
    }
  }
  // Fila de trabalho do mês atual: contas a pagar e receber em aberto.
  const hojeISO = dia(hoje, 0);
  lancamentos.push(
    {
      tipo: "saida",
      valor: 3480000,
      data: hojeISO,
      descricao: "NF 10482 — aço CA-50 (12 t)",
      categoria: "Fornecedores e materiais",
      pessoa: "Cimentos Vale Azul",
      centro: "OB-01",
      status: "em_revisao",
      prioridade: "alta",
      vencimento: dia(hoje, 3),
      responsavel: ids.rafael,
    },
    {
      tipo: "saida",
      valor: 1275000,
      data: dia(hoje, -1),
      descricao: "Locação de guindaste — dezembro",
      categoria: "Fornecedores e materiais",
      pessoa: "Locadora Prime Máquinas",
      centro: "OB-02",
      status: "pendente",
      prioridade: "urgente",
      vencimento: dia(hoje, -2),
      responsavel: ids.beatriz,
    },
    {
      tipo: "saida",
      valor: 389000,
      data: dia(hoje, -2),
      descricao: "Reembolso de viagem — equipe de campo",
      categoria: "Viagens e deslocamento",
      centro: "CC-200",
      status: "pendente",
      prioridade: "media",
      vencimento: dia(hoje, 6),
      responsavel: ids.beatriz,
    },
    {
      tipo: "saida",
      valor: 1590000,
      data: dia(hoje, -3),
      descricao: "13º salário — 2ª parcela",
      categoria: "Folha de pagamento",
      centro: "CC-300",
      status: "aprovado",
      prioridade: "alta",
      vencimento: dia(hoje, 11),
      responsavel: ids.marina,
    },
    {
      tipo: "saida",
      valor: 96000,
      data: dia(hoje, -4),
      descricao: "Renovação domínio e certificado SSL",
      categoria: "Software e SaaS",
      centro: "CC-300",
      status: "em_revisao",
      prioridade: "baixa",
      vencimento: dia(hoje, 14),
      responsavel: ids.rafael,
    },
    {
      tipo: "saida",
      valor: 712000,
      data: dia(hoje, -1),
      descricao: "ISS retido — notas de novembro",
      categoria: "Impostos e taxas",
      centro: "CC-300",
      status: "aprovado",
      prioridade: "alta",
      vencimento: dia(hoje, 1),
      responsavel: ids.rafael,
    },
    {
      tipo: "entrada",
      valor: 9600000,
      data: dia(hoje, -5),
      descricao: "Aditivo contratual — Galpão Jundiaí",
      pessoa: "Grupo Solaris",
      centro: "OB-02",
      status: "aprovado",
      prioridade: "media",
      vencimento: dia(hoje, 8),
      responsavel: ids.marina,
    },
    {
      tipo: "entrada",
      valor: 4120000,
      data: dia(hoje, -6),
      descricao: "Medição extra — fundações Vila Nova",
      pessoa: "Incorporadora Ventura",
      centro: "OB-01",
      status: "pendente",
      prioridade: "media",
      vencimento: dia(hoje, 20),
      responsavel: ids.beatriz,
    },
  );

  const { data: contas } = await admin.from("contas").select("id, tipo").eq("empresa_id", empresa);
  const contaPJ = contas!.find((c) => c.tipo === "corrente")!.id;
  const linhas = lancamentos.map((l) => ({
    empresa_id: empresa,
    usuario_id: l.responsavel ?? marina,
    tipo: l.tipo,
    valor_centavos: l.valor,
    data: l.data,
    descricao: l.descricao,
    descricao_normalizada: normalizar(l.descricao),
    conta_id: contaPJ,
    categoria_id: l.tipo === "saida" && l.categoria ? cat.get(l.categoria) : null,
    pessoa_id: l.pessoa ? pessoa.get(l.pessoa) : null,
    centro_custo_id: l.centro ? cc.get(l.centro) : null,
    status: l.status ?? "pago",
    prioridade: l.prioridade ?? "media",
    vencimento: l.vencimento ?? null,
    responsavel_id: l.responsavel ?? null,
    origem: "manual",
    chave_dedup: chaveDuplicata({ data: l.data, valorCentavos: l.valor, descricao: l.descricao, contaId: contaPJ }),
  }));
  const { data: inseridas, error: et } = await admin.from("transacoes").insert(linhas).select("id, descricao");
  if (et) throw et;
  const porDescricao = new Map(inseridas!.map((t) => [t.descricao, t.id]));

  // 5) Conversa e histórico reais: pessoas da equipe entram e agem (o banco registra autor e mudanças).
  const como = async (usuario: string) => {
    const c = createClient(url!, publica!, { auth: { persistSession: false } });
    const { error } = await c.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: SENHA });
    if (error) throw error;
    return c;
  };
  const aco = porDescricao.get("NF 10482 — aço CA-50 (12 t)")!;
  const guindaste = porDescricao.get("Locação de guindaste — dezembro")!;
  const beatriz = await como("beatriz");
  await beatriz.from("transacoes").update({ status: "em_revisao", responsavel_id: ids.rafael }).eq("id", aco);
  await beatriz
    .from("comentarios")
    .insert({ transacao_id: aco, texto: "Conferi a NF com o pedido de compra 2231. Quantidade bate; falta o laudo de qualidade do lote." });
  const rafael = await como("rafael");
  await rafael.from("comentarios").insert({ transacao_id: aco, texto: "Pedi o laudo ao fornecedor. Se chegar até amanhã, aprovo para pagar no vencimento." });
  await rafael.from("transacoes").update({ prioridade: "alta" }).eq("id", aco);
  const camila = await como("camila");
  await camila
    .from("comentarios")
    .insert({ transacao_id: guindaste, texto: "Lembrando: locação de equipamento com operador tem retenção de INSS (11%). Conferir antes de pagar." });
  await beatriz.from("transacoes").update({ prioridade: "urgente" }).eq("id", guindaste);

  console.log(`Empresa “Atlas Engenharia Ltda” criada com ${linhas.length} lançamentos e ${EQUIPE.length} pessoas.`);
  console.log(
    `Entre com: ${EQUIPE.map((e) => `${e.usuario} (${e.papel})`).join(", ")} — senha: ${SENHA === "saldo-demo-2026" ? "saldo-demo-2026" : "(SEED_SENHA)"}`,
  );
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
