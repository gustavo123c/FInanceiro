import axe, { type AxeResults } from "axe-core";
import { expect, test, type Page } from "@playwright/test";
import { criarConta, janela } from "./apoio";

const REGRAS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const PUBLICAS = ["/", "/entrar", "/privacidade"];
const DE_DENTRO = [
  "/",
  "/transacoes",
  "/resumo",
  "/vencimentos",
  "/contas",
  "/conciliacao",
  "/cartao",
  "/calendario",
  "/cofrinhos",
  "/plano",
  "/painel",
  "/relatorios",
  "/cadastros",
  "/documentos",
  "/atividade",
  "/adicionar/planilha",
  "/ajustes",
  "/ajustes#seguranca",
  "/ajustes#chaves",
];

/** Cada defeito vira uma linha legível: tela, regra e onde está. */
async function defeitos(page: Page, onde: string): Promise<string[]> {
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.locator(".esqueleto")).toHaveCount(0);
  // No meio de uma transição a cor medida não é a cor da tela.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
  await page.evaluate(axe.source);
  const r = (await page.evaluate(
    (regras) => (window as unknown as { axe: typeof axe }).axe.run(document, { runOnly: regras }),
    REGRAS,
  )) as unknown as AxeResults;
  return r.violations.flatMap((v) => v.nodes.map((n) => `${onde}: ${v.id} em ${n.target.join(" ")} ${n.any[0]?.message ?? ""}`));
}

test("acessibilidade das telas no claro e no escuro (WCAG 2.2 AA)", async ({ page }) => {
  test.setTimeout(150_000);
  const achados: string[] = [];
  const conferir = async (telas: string[], tema: "light" | "dark", grupo: string) => {
    await page.emulateMedia({ colorScheme: tema });
    for (const tela of telas) {
      await page.goto("about:blank"); // só mudar o #trecho não recarregaria a tela
      expect((await page.goto(tela))?.status(), `${tela} existe`).toBe(200);
      achados.push(...(await defeitos(page, `${grupo} ${tela} (${tema})`)));
    }
  };

  await conferir(PUBLICAS, "light", "pública");
  await conferir(PUBLICAS, "dark", "pública");

  await criarConta(page, "eva");
  await page.getByLabel("Adicionar lançamento", { exact: true }).click();
  await janela(page).getByLabel("O que foi?").fill("mercado 82,40");
  achados.push(...(await defeitos(page, "janela de lançar")));
  await janela(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(janela(page)).toHaveCount(0);

  await conferir(DE_DENTRO, "light", "dentro");
  await conferir(DE_DENTRO, "dark", "dentro");
  expect(achados).toEqual([]);
});
