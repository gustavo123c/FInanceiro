// Confere, no Supabase LOCAL, as proteções que dependem do Auth e do Storage de verdade (os testes em memória não alcançam).
// Uso: node scripts/local.mjs tsx scripts/protecoes.ts   (com o Supabase local rodando e o seed feito)
import { createClient } from "@supabase/supabase-js";
import { conteudoConfere } from "../src/lib/anexos";
import { emailDoUsuario } from "../src/lib/login";
import { comoTrocarSenha } from "../src/lib/senha";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SENHA = process.env.SEED_SENHA ?? "saldo-demo-2026";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) throw new Error("Só roda no Supabase local.");
const novo = () => createClient(url, chave, { auth: { persistSession: false } });

let falhas = 0;
const conferir = (nome: string, ok: boolean, detalhe = "") => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${detalhe ? ` (${detalhe})` : ""}`);
};

async function main() {
  const c = novo();
  const { error } = await c.auth.signInWithPassword({ email: emailDoUsuario("marina"), password: SENHA });
  if (error) throw error;

  const { data: claims } = await c.auth.getClaims();
  conferir("sessão por senha pede a senha atual na troca", comoTrocarSenha(claims?.claims?.amr) === "pedir-atual", JSON.stringify(claims?.claims?.amr));
  const errada = await novo().auth.signInWithPassword({ email: emailDoUsuario("marina"), password: "senha-errada-1" });
  conferir("senha atual errada é reconhecida", errada.error?.code === "invalid_credentials", errada.error?.code);
  // A conferência usa outra sessão e encerra só ela.
  const outra = novo();
  await outra.auth.signInWithPassword({ email: emailDoUsuario("marina"), password: SENHA });
  await outra.auth.signOut({ scope: "local" });
  conferir("encerrar a sessão de conferência não derruba a principal", !(await c.auth.getUser()).error);

  const { data: empresa } = await c.rpc("empresa_atual");
  const enviar = async (conteudo: Uint8Array<ArrayBuffer>, extensao: string, tipo: string) => {
    const caminho = `${empresa}/${crypto.randomUUID()}.${extensao}`;
    const up = await c.storage.from("anexos").upload(caminho, new Blob([conteudo], { type: tipo }), { contentType: tipo });
    if (up.error) throw up.error;
    const { data: link } = await c.storage.from("anexos").createSignedUrl(caminho, 60);
    const r = await fetch(link!.signedUrl, { headers: { Range: "bytes=0-4095" } });
    const bytes = new Uint8Array(await r.arrayBuffer());
    await c.storage.from("anexos").remove([caminho]);
    return { status: r.status, tamanho: bytes.length, confere: conteudoConfere(bytes.subarray(0, 4096), extensao) };
  };
  const pdf = new Uint8Array(200_000).fill(32);
  pdf.set(new TextEncoder().encode("%PDF-1.7\n"));
  const bom = await enviar(pdf, "pdf", "application/pdf");
  conferir("PDF de verdade passa, lendo só o começo", bom.confere && bom.status === 206 && bom.tamanho === 4096, JSON.stringify(bom));
  const falso = await enviar(new TextEncoder().encode("<html><script>alert(1)</script></html>"), "pdf", "application/pdf");
  conferir("página disfarçada de PDF é recusada", !falso.confere);

  const ia = await c.rpc("usar_ia");
  conferir("reserva de uso da IA responde", !ia.error && typeof ia.data === "boolean", ia.error?.message);
  const push = await c.rpc("registrar_inscricao_push", { p_endpoint: "https://mal.exemplo/x", p_p256dh: "x".repeat(20), p_auth: "xxxxx", p_aparelho: "teste" });
  conferir("endereço de notificação de fora é recusado", !!push.error?.message.includes("endereco_invalido"));
  const membro = await c.from("membros").update({ usuario_id: crypto.randomUUID() }).eq("empresa_id", empresa).eq("usuario_id", crypto.randomUUID());
  conferir("trocar quem é o membro é recusado", membro.error?.code === "42501", membro.error?.code);
  const fraca = await novo().rpc("criar_conta", { p_segredo: "", p_usuario: "ataque.teste", p_senha: "12345678", p_nome: "x" });
  conferir("cadastro direto com senha óbvia é recusado", !!fraca.error?.message.includes("senha_fraca"));
  const repetido = await novo().rpc("criar_conta", { p_segredo: "", p_usuario: "marina", p_senha: "banana-azul-77", p_nome: "x" });
  conferir("usuário repetido responde null e fica contado", !repetido.error && repetido.data === null, repetido.error?.message);

  console.log(falhas ? `${falhas} falha(s)` : "Tudo certo.");
  process.exit(falhas ? 1 : 0);
}
void main();
