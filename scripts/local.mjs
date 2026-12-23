// Roda um comando do projeto contra o Supabase LOCAL (Docker), nunca contra o banco publicado.
// Uso: node scripts/local.mjs next dev -p 3002   |   node scripts/local.mjs tsx scripts/seed.ts
//      node scripts/local.mjs docker up -d --build   (docker compose com o site apontando para o Supabase local)
//
// Os valores do ambiente local vêm do próprio `supabase status` e valem mais que os do .env.local.
// Se o endereço não for desta máquina, nada roda.
import { execSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const [programa, ...args] = process.argv.slice(2);
const PROGRAMAS = {
  next: () => [process.execPath, require.resolve("next/dist/bin/next")],
  tsx: () => [process.execPath, path.join(path.dirname(require.resolve("tsx/package.json")), "dist/cli.mjs")],
  docker: () => ["docker", "compose"],
};
if (!PROGRAMAS[programa]) {
  console.error(`Use: node scripts/local.mjs <${Object.keys(PROGRAMAS).join("|")}> ...`);
  process.exit(1);
}

let local;
try {
  local = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
} catch {
  console.error("O Supabase local não está rodando. Abra o Docker e rode: npx supabase start");
  process.exit(1);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(local.API_URL ?? "")) {
  console.error("Recusado: o Supabase encontrado não é local.");
  process.exit(1);
}

const porta = args[args.indexOf("-p") + 1];
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: local.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY ?? local.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
  // De dentro de um container, esta máquina se chama host.docker.internal.
  SUPABASE_URL_INTERNO: programa === "docker" ? local.API_URL.replace(/127\.0\.0\.1|localhost/, "host.docker.internal") : "",
  NEXT_PUBLIC_SITE_URL: `http://localhost:${args.includes("-p") ? porta : 3000}`,
  NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || ".next-local",
  // Entrada rápida em /auth/dev com um usuário de demonstração (só fora de produção).
  DEV_LOGIN_EMAIL: "marina@meusgastos.local",
  DEV_LOGIN_SENHA: process.env.SEED_SENHA || "saldo-demo-2026",
  BANCOS_SIMULADOS: "1",
  // Vazios de propósito: o ambiente local não usa nenhum serviço de fora, mesmo que o .env.local tenha as chaves.
  ANTHROPIC_API_KEY: "",
  CRON_SECRET: "",
  NEXT_PUBLIC_GOOGLE_ATIVO: "",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  VERCEL_OIDC_TOKEN: "",
};
const [comando, ...inicio] = PROGRAMAS[programa]();
const filho = spawn(comando, [...inicio, ...args], { env, stdio: "inherit" });
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => filho.kill(sinal));
filho.on("exit", (codigo) => process.exit(codigo ?? 1));
