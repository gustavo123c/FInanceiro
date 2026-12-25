import { expect, test, type Page } from "@playwright/test";

// Tudo inventado: as contas nascem e morrem com o banco local do teste.
const sufixo = Date.now().toString(36);
const SENHA = `Girassol-${sufixo}-Lua7`;
const usuario = (nome: string) => `${nome}.${sufixo}`;

const aviso = (page: Page, texto: string | RegExp) => page.getByRole("status").filter({ hasText: texto });
const janela = (page: Page) => page.locator("dialog[open]");

async function criarConta(page: Page, nome: string) {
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

async function lancar(page: Page, texto: string) {
  await page.getByLabel("Adicionar lançamento", { exact: true }).click();
  await janela(page).getByLabel("O que foi?").fill(texto);
}

/** A forma de pagamento é uma palavra da frase: abre as opções dela e escolhe. */
const formaDe = (page: Page) => janela(page).getByRole("button", { name: /^Forma de pagamento/ });
async function pagarCom(page: Page, forma: string) {
  await formaDe(page).click();
  await janela(page).getByRole("button", { name: forma, exact: true }).click();
}

test.describe.configure({ mode: "serial" });

test("criar conta, lançar com a forma de pagamento, editar e desfazer", async ({ page }) => {
  await criarConta(page, "ana");

  await lancar(page, "uber 24,50");
  await pagarCom(page, "Pix");
  await janela(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(janela(page)).toHaveCount(0);

  await page.goto("/transacoes");
  const linha = page.getByRole("button", { name: /Uber/ }).first();
  await expect(linha).toBeVisible();
  await expect(page.locator("main")).toContainText("24,50");

  // A forma de pagamento foi salva e volta marcada.
  await linha.click();
  await expect(formaDe(page)).toContainText("no Pix");
  await pagarCom(page, "Crédito");
  await janela(page)
    .getByRole("button", { name: /^Salvar/ })
    .click();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /Uber/ }).first().click();
  await expect(formaDe(page)).toContainText("no Pix");

  // Cancelar tira da lista; desfazer traz de volta.
  await janela(page).getByRole("button", { name: "Cancelar lançamento" }).click();
  await expect(aviso(page, /cancelad/i)).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: /Uber/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.locator("main").getByRole("button", { name: /Uber/ }).first()).toBeVisible();
});

test("conta a pagar: criar, pagar e desfazer o pagamento", async ({ page }) => {
  await criarConta(page, "bia");
  await page.goto("/vencimentos");
  await page.getByRole("button", { name: "Nova conta a pagar" }).click();
  await janela(page).getByLabel("Valor").fill("12000");
  await janela(page).getByLabel("Descrição").fill("Aluguel da sala");
  await janela(page)
    .getByRole("button", { name: /^Salvar/ })
    .click();
  await expect(janela(page)).toHaveCount(0);

  const pagar = page.getByRole("button", { name: "Marcar Aluguel da sala como paga" });
  await pagar.click();
  await janela(page).getByRole("button", { name: "Confirmar" }).click();
  await expect(aviso(page, "Aluguel da sala marcada como paga")).toBeVisible();
  await expect(pagar).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(pagar).toBeVisible();
});

test("planilha: importa, desfaz e respeita o limite do plano", async ({ page }) => {
  await criarConta(page, "caio");
  const hoje = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const planilha = (n: number) => ({
    name: `gastos-${n}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(["Data;Descrição;Valor", ...Array.from({ length: n }, (_, i) => `${hoje};Compra ${i + 1};${10 + i},90`)].join("\n")),
  });
  const importar = async (n: number) => {
    await page.goto("/adicionar/planilha");
    const salvar = page.getByRole("button", { name: `Salvar ${n}` });
    // O arquivo escolhido antes de a página terminar de ligar se perde: tenta de novo.
    await expect(async () => {
      await page.locator("input[type=file]").setInputFiles([]);
      await page.locator("input[type=file]").setInputFiles(planilha(n));
      await expect(salvar).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 25_000 });
    await salvar.click();
  };

  await importar(120);
  await expect(page.getByText("120 lançamentos importados")).toBeVisible();
  await page.getByRole("button", { name: "Desfazer importação" }).click();
  await expect(page.locator("input[type=file]")).toBeAttached();
  await page.goto("/transacoes");
  await expect(page.locator("main")).not.toContainText("Compra 1");

  // Plano grátis: 300 por mês. A recusa explica o motivo e deixa voltar à revisão.
  await importar(400);
  await expect(page.getByText(/permite 300 lançamentos novos por mês/)).toBeVisible();
  await page.getByRole("button", { name: "Voltar à revisão" }).click();
  await expect(page.getByRole("button", { name: "Salvar 400" })).toBeVisible();
});

test("sair, entrar de novo e não ver os dados de outra pessoa", async ({ page }) => {
  const entrar = async (nome: string, senha: string) => {
    await page.goto("/entrar");
    await page.locator('input[name="usuario"]').fill(usuario(nome));
    await page.locator('input[name="senha"]').fill(senha);
    await page.locator("form.acesso-form button.acesso-botao").click();
  };
  await entrar("ana", "senha-errada-123");
  await expect(page.getByRole("alert").filter({ hasText: /senha/i })).toBeVisible();
  await entrar("ana", SENHA);
  await page.waitForURL((u) => u.pathname === "/");
  await page.goto("/transacoes");
  await expect(page.locator("main").getByRole("button", { name: /Uber/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "Menu da conta" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await page.waitForURL((u) => ["/", "/entrar"].includes(u.pathname));
  await page.goto("/transacoes");
  await page.waitForURL("**/entrar**");

  await entrar("bia", SENHA);
  await page.waitForURL((u) => u.pathname === "/");
  await page.goto("/transacoes");
  await expect(page.locator("main").getByRole("button", { name: /Uber/ })).toHaveCount(0);
});
