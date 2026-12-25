import type { Page } from "@playwright/test";

// Tudo inventado: as contas nascem e morrem com o banco local do teste.
const sufixo = Date.now().toString(36);
export const SENHA = `Girassol-${sufixo}-Lua7`;
export const usuario = (nome: string) => `${nome}.${sufixo}`;
export const janela = (page: Page) => page.locator("dialog[open]");

export async function criarConta(page: Page, nome: string) {
  await page.goto("/entrar#criar");
  await page.locator("#novo-usuario").fill(usuario(nome));
  await page.locator("#nova-senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await page.waitForURL("**/boas-vindas");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Fazer meu primeiro lançamento" }).click();
  await page.waitForURL((u) => u.pathname === "/");
}
