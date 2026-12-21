// Cópia de segurança e restauração do ambiente LOCAL (Supabase no Docker): banco e arquivos anexados.
//
//   npm run backup                          cria backups/AAAA-MM-DD_HHMMSS/
//   npm run restaurar -- backups/<pasta>    volta o banco local e os arquivos para aquela cópia
//
// A cópia leva os dados (empresas, lançamentos, extratos, histórico, usuários e sessões) e os arquivos do Storage.
// A estrutura do banco vem das migrations: a restauração só roda se as migrations aplicadas forem as mesmas da cópia.
// Só mexe nos containers do Docker desta máquina, nunca num banco publicado. A pasta backups/ não vai para o Git.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const projeto = readFileSync(path.join(raiz, "supabase/config.jsonc"), "utf8").match(/"project_id":\s*"([^"]+)"/)?.[1];
if (!projeto) sair("Não achei o project_id em supabase/config.jsonc.");
const BANCO = `supabase_db_${projeto}`;
const ARQUIVOS = `supabase_storage_${projeto}`;
const PASTA_ARQUIVOS = "/mnt/stub";
// Tabelas de controle das ferramentas do Supabase: são recriadas por elas, não fazem parte dos dados.
const FORA = ["auth.schema_migrations", "storage.migrations"];
const ESQUEMAS = ["public", "auth", "storage"];
const CONTAR = ["auth.users", "public.empresas", "public.transacoes", "public.extrato_itens", "public.anexos", "public.auditoria", "storage.objects"];

function sair(msg) {
  console.error(msg);
  process.exit(1);
}
function docker(args, entrada) {
  const r = spawnSync("docker", args, { input: entrada, maxBuffer: 1024 * 1024 * 1024 });
  // CONTEXT e DETAIL do psql repetem a linha de dados que falhou (descrição, documento): não vão para a tela.
  const erro = (r.stderr?.toString() ?? "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*(CONTEXT|DETAIL|LINE \d+):/.test(l))
    .join("\n");
  if (r.status !== 0) sair(`Falhou: docker ${args.slice(0, 3).join(" ")}…\n${erro.slice(0, 2000)}`);
  return r.stdout.toString();
}
const sql = (consulta) => docker(["exec", BANCO, "psql", "-U", "supabase_admin", "-d", "postgres", "-At", "-c", consulta]).trim();
const migrations = () => sql("select coalesce(string_agg(version, ',' order by version), '') from supabase_migrations.schema_migrations").split(",");
const contagens = () => Object.fromEntries(CONTAR.map((t) => [t, Number(sql(`select count(*) from ${t}`))]));

function exigirContainers() {
  const ativos = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" }).split(/\r?\n/);
  for (const c of [BANCO, ARQUIVOS]) if (!ativos.includes(c)) sair(`O container ${c} não está rodando. Abra o Docker e rode: npx supabase start`);
}

function backup() {
  exigirContainers();
  const agora = new Date();
  const nome = agora.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).replace(" ", "_").replaceAll(":", "");
  const pasta = path.join(raiz, "backups", nome);
  mkdirSync(pasta, { recursive: true });

  const dados = docker([
    "exec",
    BANCO,
    "pg_dump",
    "-U",
    "supabase_admin",
    "-d",
    "postgres",
    "--data-only",
    "--no-owner",
    "--no-privileges",
    ...ESQUEMAS.map((e) => `--schema=${e}`),
    ...FORA.map((t) => `--exclude-table=${t}`),
  ]);
  writeFileSync(path.join(pasta, "banco.sql"), dados);
  docker(["cp", `${ARQUIVOS}:${PASTA_ARQUIVOS}`, path.join(pasta, "arquivos")]);
  const info = { criado_em: agora.toISOString(), migrations: migrations(), contagens: contagens() };
  writeFileSync(path.join(pasta, "info.json"), JSON.stringify(info, null, 2));
  console.log(`Cópia criada em backups/${nome}`);
  console.table(info.contagens);
}

function restaurar(alvo) {
  if (!alvo) sair("Diga qual cópia: npm run restaurar -- backups/<pasta>");
  const pasta = path.resolve(raiz, alvo);
  const infoArq = path.join(pasta, "info.json");
  if (!existsSync(infoArq) || !existsSync(path.join(pasta, "banco.sql"))) sair(`${alvo} não parece uma cópia feita por npm run backup.`);
  exigirContainers();
  const info = JSON.parse(readFileSync(infoArq, "utf8"));
  const agora = migrations();
  if (agora.join() !== info.migrations.join()) {
    sair(
      "As migrations do banco local não são as mesmas da cópia, então a estrutura pode não bater.\n" +
        `Cópia: ${info.migrations.at(-1)}  Banco: ${agora.at(-1)}\n` +
        "Volte o código para a versão da cópia (ou aplique as migrations que faltam) e tente de novo.",
    );
  }

  // Tudo numa transação só: se algo falhar, o banco fica como estava. Com session_replication_role = replica,
  // os gatilhos (histórico, regras de conciliação) não rodam de novo sobre dados que já passaram por eles.
  const tabelas = sql(
    `select string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables
     where schemaname in (${ESQUEMAS.map((e) => `'${e}'`).join(", ")}) and schemaname || '.' || tablename not in (${FORA.map((t) => `'${t}'`).join(", ")})`,
  );
  const script = `set session_replication_role = replica;\ntruncate ${tabelas} cascade;\n${readFileSync(path.join(pasta, "banco.sql"), "utf8")}`;
  docker(["exec", "-i", BANCO, "psql", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-1"], script);

  docker(["exec", ARQUIVOS, "sh", "-c", `rm -rf ${PASTA_ARQUIVOS}/* && mkdir -p ${PASTA_ARQUIVOS}`]);
  if (existsSync(path.join(pasta, "arquivos"))) docker(["cp", `${path.join(pasta, "arquivos")}/.`, `${ARQUIVOS}:${PASTA_ARQUIVOS}`]);
  // O Storage local guarda o tipo de cada arquivo em atributos do próprio arquivo, que a cópia perde.
  // O banco tem o tipo: regrava os atributos, senão um PDF abriria como "arquivo desconhecido".
  const objetos = sql(
    `select coalesce(json_agg(json_build_object('caminho', bucket_id || '/' || name || '/' || version,
       'tipo', metadata->>'mimetype', 'cache', metadata->>'cacheControl')), '[]') from storage.objects where version is not null`,
  );
  const python = `import json, os, sys
for o in json.loads(sys.stdin.read()):
    f = "${PASTA_ARQUIVOS}/stub/" + o["caminho"]
    if not os.path.exists(f): continue
    if o["tipo"]: os.setxattr(f, "user.supabase.content-type", o["tipo"].encode())
    if o["cache"]: os.setxattr(f, "user.supabase.cache-control", o["cache"].encode())`;
  docker(["exec", "-i", ARQUIVOS, "python3", "-c", python], objetos);

  const depois = contagens();
  const diferentes = Object.keys(info.contagens).filter((t) => info.contagens[t] !== depois[t]);
  console.table(Object.fromEntries(Object.keys(depois).map((t) => [t, { copia: info.contagens[t], banco: depois[t] }])));
  if (diferentes.length) sair(`Restaurado, mas as contagens não batem em: ${diferentes.join(", ")}`);
  console.log(`Banco local e arquivos voltaram para a cópia de ${new Date(info.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`);
}

const [comando, alvo] = process.argv.slice(2);
if (comando === "restaurar") restaurar(alvo);
else if (!comando) backup();
else sair("Use: npm run backup   ou   npm run restaurar -- backups/<pasta>");
