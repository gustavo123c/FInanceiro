# API do Saldo (v1)

Para outro programa lançar e consultar o dinheiro de uma empresa: um atalho do iPhone, uma planilha, outro site seu.

- **Endereço:** `https://SEU-SITE/api/v1`
- **Contrato completo:** `/api/v1/openapi.json` (OpenAPI 3.1, gerado do código; dá para importar no Postman ou gerar um cliente)
- **Chave:** Ajustes, aba Integrações. Vale para uma empresa, pode ser só de consulta, vence em 30, 90 ou 365 dias e se desliga na hora.
- **Limite:** 120 pedidos por minuto por chave.

A chave abre os dados sem senha. Guarde-a no servidor ou no aparelho, nunca no código de uma página aberta no navegador.

## Lançar

```sh
curl -X POST "$SITE/api/v1/lancamentos" \
  -H "Authorization: Bearer $CHAVE" \
  -H "Idempotency-Key: pedido-1042" \
  -H "Content-Type: application/json" \
  -d '{"texto": "uber 24,50 ontem"}'
```

O `texto` é lido como na tela: valor, descrição, dia, forma de pagamento e parcelas ("geladeira 1000 em 3x"). Para dizer tudo com
exatidão, mande os campos; eles valem mais que a frase:

```json
{ "valor_centavos": 2450, "descricao": "Uber", "data": "2026-12-24", "categoria": "Transporte", "conta": "Conta corrente" }
```

`Idempotency-Key` é um código seu para o envio. Se a internet cair e você repetir o pedido, nada é lançado duas vezes: a resposta
vem com `"repetido": true`. Sem esse código, um lançamento igual (mesmo dia, valor, descrição e conta) é recusado com `409`, a não
ser que você mande `"permitir_igual": true`.

A resposta traz `mensagem`, uma frase pronta para mostrar ou falar: `"Uber, R$ 24,50, em Transporte, ontem."`. No erro ela vem no
mesmo lugar. O `texto` também pode ser ditado: "uber vinte e quatro e cinquenta", "padaria 12 reais e 90 centavos", "Caio me deve 50". Um texto com duas compras ("gás 110 e água 20")
é recusado: mande uma de cada vez.

## Consultar

| Pedido                                             | O que volta                                                   |
| -------------------------------------------------- | ------------------------------------------------------------- |
| `GET /eu`                                          | A empresa e o que a chave pode fazer                          |
| `GET /lancamentos?de=2026-12-01&ate=2026-12-31`    | Os lançamentos, em páginas (`limite`, `cursor`)               |
| `GET /lancamentos/{id}`                            | Um lançamento                                                 |
| `POST /lancamentos/{id}/cancelar`                  | Tira dos totais; continua no histórico e dá para reabrir      |
| `GET /contas` · `GET /categorias`                  | As contas, com o saldo de hoje, e as categorias               |
| `GET /resumo?mes=2026-12`                          | Entradas, gastos, investido e o que sobrou, como na Visão geral |

Enquanto `tem_mais` for `true`, peça a próxima página com `cursor=` e o `proximo_cursor` recebido.

## Regras

- Dinheiro em centavos inteiros. Datas em `AAAA-MM-DD`, no fuso de São Paulo.
- Erro vem sempre como `{"erro": {"codigo": "...", "mensagem": "..."}}`, com a frase pronta para mostrar.
- Dentro da v1 só entram campos novos. Ignore os que você não conhece.
