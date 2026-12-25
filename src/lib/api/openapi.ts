// A documentação da API no formato OpenAPI 3.1, montada a partir do contrato: não há como uma ficar diferente da outra.
import { z } from "zod";
import { Categoria, Conta, Erro, Eu, Filtro, Gravado, Lancamento, NovoLancamento, Pagina, Resumo } from "./contrato";

const NOMES = { Categoria, Conta, Erro, Eu, Gravado, Lancamento, NovoLancamento, PaginaDeLancamentos: Pagina, Resumo };

type Esquema = Record<string, unknown>;

function esquemas(): Record<string, Esquema> {
  const registro = z.registry<{ id: string }>();
  for (const [id, e] of Object.entries(NOMES)) registro.add(e, { id });
  const { schemas } = z.toJSONSchema(registro, { uri: (id) => `#/components/schemas/${id}`, io: "input" });
  return Object.fromEntries(
    Object.entries(schemas).map(([nome, e]) => {
      const { $schema: _s, $id: _i, id: _d, ...resto } = e as Esquema;
      void _s;
      void _i;
      void _d;
      return [nome, resto];
    }),
  );
}

const ref = (nome: keyof typeof NOMES) => ({ $ref: `#/components/schemas/${nome}` });
const json = (schema: Esquema) => ({ content: { "application/json": { schema } } });
const lista = (nome: keyof typeof NOMES) => json({ type: "object", required: ["dados"], properties: { dados: { type: "array", items: ref(nome) } } });
const recusas = (...codigos: number[]) => Object.fromEntries([401, 429, ...codigos].sort().map((c) => [c, { description: RECUSAS[c], ...json(ref("Erro")) }]));
const RECUSAS: Record<number, string> = {
  401: "Chave ausente, inválida, vencida ou desligada.",
  403: "A chave só pode ler.",
  404: "Não existe nesta empresa.",
  409: "Já existe um lançamento igual. Envie permitir_igual para gravar mesmo assim.",
  422: "Algum dado não serve; a mensagem diz qual.",
  429: "Mais de 120 pedidos em um minuto.",
};
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };

export function montarOpenapi(site: string) {
  const filtro = z.toJSONSchema(Filtro, { io: "input" }) as { properties: Record<string, Esquema> };
  return {
    openapi: "3.1.0",
    info: {
      title: "API do Saldo",
      version: "1.0.0",
      description:
        "Lance e consulte o seu dinheiro a partir de outros programas. Cada chave vale para uma empresa e se cria em Ajustes, na aba Integrações. Valores em centavos, datas em AAAA-MM-DD, no fuso de São Paulo. Dentro da v1 só entram campos novos: ignore os que você não conhece.",
    },
    servers: [{ url: `${site}/api/v1` }],
    security: [{ chave: [] }],
    paths: {
      "/eu": {
        get: {
          operationId: "verChave",
          summary: "Confere a chave e a empresa",
          responses: { 200: { description: "Tudo certo", ...json(ref("Eu")) }, ...recusas() },
        },
      },
      "/lancamentos": {
        get: {
          operationId: "listarLancamentos",
          summary: "Lista os lançamentos, do mais novo para o mais antigo",
          parameters: Object.entries(filtro.properties).map(([name, { description, ...schema }]) => ({ name, in: "query", description, schema })),
          responses: { 200: { description: "Uma página", ...json(ref("PaginaDeLancamentos")) }, ...recusas(422) },
        },
        post: {
          operationId: "lancar",
          summary: "Cria um lançamento, por frase ou por campos",
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              description: "Um código seu para este envio. Repetir o pedido com o mesmo código não lança duas vezes.",
              schema: { type: "string", maxLength: 200 },
            },
          ],
          requestBody: { required: true, ...json(ref("NovoLancamento")) },
          responses: {
            201: { description: "Lançado", ...json(ref("Gravado")) },
            200: { description: "Este envio já tinha sido gravado", ...json(ref("Gravado")) },
            ...recusas(403, 409, 422),
          },
        },
      },
      "/lancamentos/{id}": {
        get: {
          operationId: "verLancamento",
          summary: "Um lançamento",
          parameters: [id],
          responses: { 200: { description: "O lançamento", ...json(ref("Lancamento")) }, ...recusas(404) },
        },
      },
      "/lancamentos/{id}/cancelar": {
        post: {
          operationId: "cancelarLancamento",
          summary: "Cancela: sai dos totais e fica no histórico",
          parameters: [id],
          responses: { 200: { description: "Cancelado", ...json(ref("Lancamento")) }, ...recusas(403, 404) },
        },
      },
      "/contas": {
        get: {
          operationId: "listarContas",
          summary: "Contas e saldos de hoje",
          responses: { 200: { description: "As contas", ...lista("Conta") }, ...recusas() },
        },
      },
      "/categorias": {
        get: {
          operationId: "listarCategorias",
          summary: "Categorias em uso",
          responses: { 200: { description: "As categorias", ...lista("Categoria") }, ...recusas() },
        },
      },
      "/resumo": {
        get: {
          operationId: "resumoDoMes",
          summary: "Entradas, gastos, investido e o que sobrou no mês",
          parameters: [
            { name: "mes", in: "query", description: "Padrão: o mês atual.", schema: { type: "string", pattern: "^\\d{4}-\\d{2}$", example: "2026-12" } },
          ],
          responses: { 200: { description: "Os totais, iguais aos da Visão geral", ...json(ref("Resumo")) }, ...recusas(422) },
        },
      },
    },
    components: { schemas: esquemas(), securitySchemes: { chave: { type: "http", scheme: "bearer", description: "A chave começa com saldo_" } } },
  };
}
