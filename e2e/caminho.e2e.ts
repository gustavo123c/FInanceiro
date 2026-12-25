import { expect, test, type Page } from "@playwright/test";
import { criarConta, janela, SENHA, usuario } from "./apoio";

const aviso = (page: Page, texto: string | RegExp) => page.getByRole("status").filter({ hasText: texto });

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

test("um campo só: busca, lança e pergunta", async ({ page }) => {
  await criarConta(page, "gil");
  const campo = janela(page).getByRole("combobox", { name: "Buscar, lançar ou perguntar" });

  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await campo.fill("padaria 18,90 ontem");
  await expect(janela(page).getByRole("option").first()).toContainText("Lançar gasto");
  await campo.press("Enter");
  // A busca ainda está saindo quando a outra janela entra: por isso cada uma é achada pelo conteúdo.
  await expect(page.getByLabel("O que foi?")).toHaveValue("padaria 18,90 ontem");
  await expect(janela(page)).toHaveCount(1);
  await janela(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(janela(page)).toHaveCount(0);

  // Duas compras na mesma frase viram dois lançamentos.
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await campo.fill("gás 110 e água 20 ontem");
  await expect(janela(page).getByRole("option").first()).toContainText("Lançar os 2");
  await campo.press("Enter");
  await expect(janela(page).getByRole("region", { name: "Lançamentos lidos do texto" }).getByRole("listitem")).toHaveCount(2);
  await janela(page).getByRole("button", { name: "Salvar os 2" }).click();
  await expect(aviso(page, "2 lançamentos salvos")).toBeVisible();

  // Conta que ainda vai vencer fica em aberto, e não como paga.
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await campo.fill("internet 99 vence amanhã");
  await expect(janela(page).getByRole("option").first()).toContainText("vence amanhã");
  await campo.press("Enter");
  await expect(page.getByLabel("O que foi?")).toHaveValue("internet 99 vence amanhã");
  await janela(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(aviso(page, "salvo em aberto, vence amanhã")).toBeVisible();

  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await campo.fill("quanto gastei com padaria?");
  await expect(janela(page).getByRole("option").first()).toContainText("Perguntar");
  await campo.press("Enter");
  await expect(janela(page)).toHaveCount(1);
  await expect(janela(page)).toContainText("18,90");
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

  const pagar = page.getByRole("button", { name: "Paguei: Aluguel da sala" });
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

test("API: criar a chave, lançar de fora, ver no site e desligar", async ({ page, request }) => {
  await criarConta(page, "davi");
  await page.goto("/ajustes#chaves");
  await page.getByLabel("Onde você vai usar").fill("Atalho do teste");
  await page.locator("#chaves").getByLabel("Sua senha atual").fill("senha-errada-123");
  await page.getByRole("button", { name: "Criar chave" }).click();
  await expect(page.getByText("A senha atual não confere.")).toBeVisible();
  await page.locator("#chaves").getByLabel("Sua senha atual").fill(SENHA);
  await page.getByRole("button", { name: "Criar chave" }).click();
  const chave = (await page.getByText(/^saldo_[0-9A-Za-z]{46}$/).textContent())!;
  await page.getByRole("button", { name: "Já guardei" }).click();

  const headers = { Authorization: `Bearer ${chave}` };
  const lancarDeFora = (data: object, codigo: string) => request.post("/api/v1/lancamentos", { headers: { ...headers, "Idempotency-Key": codigo }, data });

  const criado = await lancarDeFora({ texto: "padaria 18,90" }, "pedido-1");
  expect(criado.status()).toBe(201);
  const resposta = await criado.json();
  const [lancamento] = resposta.dados;
  expect(resposta.mensagem).toMatch(/^Padaria, R\$ 18,90, .*hoje\.$/);
  expect(lancamento).toMatchObject({ valor_centavos: 1890, tipo: "saida", situacao: "pago" });
  const repetido = await lancarDeFora({ texto: "padaria 18,90" }, "pedido-1");
  expect([repetido.status(), (await repetido.json()).repetido]).toEqual([200, true]);
  expect((await lancarDeFora({ texto: "padaria 18,90" }, "pedido-2")).status()).toBe(409);
  const semValor = await lancarDeFora({ texto: "sem valor" }, "pedido-3");
  expect([semValor.status(), (await semValor.json()).mensagem]).toEqual([422, expect.stringContaining("Não achei o valor")]);
  expect((await request.get("/api/v1/lancamentos")).status()).toBe(401);

  const resumo = await (await request.get("/api/v1/resumo", { headers })).json();
  expect(resumo).toMatchObject({ gastos_centavos: 1890, sobrou_centavos: -1890 });
  await page.goto("/transacoes");
  await expect(
    page
      .locator("main")
      .getByRole("button", { name: /Padaria/ })
      .first(),
  ).toBeVisible();

  expect((await request.post(`/api/v1/lancamentos/${lancamento.id}/cancelar`, { headers })).status()).toBe(200);
  const lista = await (await request.get("/api/v1/lancamentos", { headers })).json();
  expect(lista).toEqual({ dados: [], tem_mais: false, proximo_cursor: null });

  page.on("dialog", (d) => void d.accept());
  await page.goto("/ajustes#chaves");
  await page.getByRole("button", { name: "Desligar", exact: true }).click();
  await expect(aviso(page, "Chave desligada")).toBeVisible();
  expect((await request.get("/api/v1/eu", { headers })).status()).toBe(401);
});
