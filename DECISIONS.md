# Decisões do redesign "premium"

O pedido era decidir sem perguntar. Abaixo, o que foi decidido e por quê. Dados, autenticação, regras de cálculo (`src/lib/financas/calculos.ts`) e a lógica do cartão **não mudaram**.

## Base visual

- **Tema escuro como padrão visual, claro com os mesmos papéis.** O tema segue o sistema ("Automático") e pode ser fixado em Ajustes › Aparência. Fica salvo no navegador (`localStorage`) e é aplicado por um script no `<head>` antes da pintura, para não piscar.
- **Tokens em variáveis CSS** (`--fundo`, `--superficie`, `--texto`, `--marca`, `--entrada`, `--alerta`, `--perigo`, `--invest`, `--serie-gasto`…) mapeados no `@theme` do Tailwind. As classes próprias (`.btn`, `.card`, `.chip`…) ficam em `@layer components`, assim utilitários como `hidden md:flex` sempre vencem.
- **Escala de tipo 12/13/14/16/20/24/32/44, raios 8/14/20, movimento 150–250 ms com `cubic-bezier(0.2,0,0,1)`.** `prefers-reduced-motion` zera animações e a contagem do saldo.
- **Cores com função:**
  - gastos na cor do texto com "−";
  - entradas em verde com "+";
  - laranja (alerta) e vermelho (perigo) só para avisos, erros e ações destrutivas.
- **Um contêiner só** (`.container-app`: 1200 px; 24 px de margem no computador, 16 px no celular) para header e páginas.
- **Números** sempre com `tabular-nums` e sem quebra (`.valor`).

## Navegação

- **Mês global na URL** (`?mes=2026-12`). O mês atual não aparece na URL. Links do menu preservam o mês. O seletor tem ‹ › e um popover com os 12 meses.
- **Celular:** header com logo, mês, busca e avatar, mais uma barra inferior com 4 abas e um "+" central.
- **"Adicionar" virou janela** (modal no computador, bottom sheet no celular), aberta pelo botão, pelo "+" ou pela tecla **N**. As antigas páginas `/adicionar` e `/adicionar/digitar` foram removidas. A importação continua em `/adicionar/planilha`.
- **Edição** num painel lateral (bottom sheet no celular), global: abre a partir do Início, de Transações ou da busca.
- **Desfazer:**
  - criar, editar, duplicar, excluir e mudar categoria em massa mostram um aviso de 8 s com "Desfazer";
  - excluir devolve as linhas apagadas para o navegador, e o desfazer as reinsere com o mesmo id;
  - na edição, o desfazer regrava os valores anteriores.
- **Atalhos:** N (adicionar), / (buscar), Ctrl/⌘ K (busca e comandos), ←/→ (mês), Shift+H (esconder valores), ? (lista de atalhos), Esc (fechar). São ignorados enquanto se digita num campo ou com janela aberta.
- **⌘K** busca transações em todas as datas e leva a Transações já filtrada. Também executa comandos.

## Telas

- **Início, 5/7 colunas:**
  - esquerda: saldo com centavos menores e contagem, comparação com o mês anterior, três métricas neutras, barra de composição, ritmo do mês, top 5 categorias (clicáveis), pessoas e próximos pagamentos;
  - direita: 10 últimos lançamentos com subtotal por dia.
- **Saldo do Início considera só lançamentos com data no mês.** O investimento do seed não tem data, por isso o card "lançamento sem data" continua: ele abre a edição para escolher a data. Com a data definida, o saldo bate os R$ 579,24 esperados.
- **Transações:**
  - busca instantânea (descrição, categoria, pessoa, nota e valor);
  - filtros em chips (tipo, categoria, pessoa, conta, valor) e resumo do filtro;
  - seleção com Shift para intervalo e ações em massa (categoria, exportar, excluir);
  - deslizar no celular: esquerda exclui, direita edita.
- **Listas longas:** em vez de virtualização, a lista mostra 200 itens e um botão "Mostrar mais". Agrupar por dia com virtualização exigiria uma biblioteca nova, e 200 linhas rendem bem.
- **"Aplicar a outras N transações?"** Ao trocar a categoria de um gasto, o site conta os outros com a mesma descrição. Com "Aplicar", muda todos e grava a regra, e as próximas já chegam certas.
- **Resumo:**
  - KPIs com variação contra o período anterior de mesmo tamanho, mais a taxa de economia;
  - barras mensais (6 meses, ou 12 no "Ano") de entradas e gastos com linha de saldo, num eixo só em R$;
  - categorias com ▲▼, calendário de calor, pessoas e até 3 insights;
  - períodos Este mês, 3 meses, 6 meses, Ano e Personalizado (`?periodo=`).
- **Gráficos em SVG próprio,** sem biblioteca:
  - títulos em forma de pergunta, base no zero e valores curtos no eixo ("R$ 1,2 mil");
  - dica (tooltip) no hover e "ver como tabela" em cada gráfico;
  - legenda quando há 2 ou mais séries;
  - calor com uma cor só (intensidade).
- **Paleta das categorias:** 8 tons de mesma luminância, com ordem pensada para daltonismo, e mais 4 tons extras. Antes, cada categoria tinha uma cor do Tailwind. A migração `20261208000003_produto.sql` atualizou as categorias existentes.
- **Ajustes** é uma página com seções e índice lateral:
  - Conta;
  - Cartão, com os dois modos e os dias de fechamento e vencimento;
  - Categorias: criar, renomear, cor, ícone, juntar, arquivar e restaurar;
  - Contas e cartões;
  - Pessoas: renomear e juntar;
  - Recorrências, com sugestões detectadas automaticamente e "Lançar agora";
  - Metas: limite por categoria, guardar ou investir por mês, com progresso;
  - Aparência: tema, densidade e privacidade;
  - Dados: exportar CSV ou Excel, importar CSV, Excel ou OFX;
  - Zona de perigo: digitar EXCLUIR.
- **Arquivar categoria** mantém os lançamentos antigos com ela, mas a tira da escolha. **Juntar** move lançamentos, regras, recorrências e metas e apaga a de origem.

## O que ficou de fora (de propósito)

- **PWA, offline e "instalar app":** você pediu um **site**, não um app. Sem service worker e sem manifest de instalação.
- **Anexo no lançamento:** não há armazenamento de arquivos configurado (Supabase Storage). Ligar isso envolve política de privacidade dos arquivos (LGPD). O campo "Nota" cobre o caso mais comum.
- **Print com IA e extrato em PDF:** continuam fora da interface até existir a chave da IA. Nenhum botão "em breve" aparece. OFX, CSV e Excel funcionam.
- **Exportar Excel** usa `write-excel-file` (gera `.xlsx` no navegador). O CSV usa `;` e vírgula decimal, com BOM, para abrir certo no Excel em português.

## Desenvolvimento

- **`/auth/dev`** entra com um usuário de teste definido em `DEV_LOGIN_EMAIL`/`DEV_LOGIN_SENHA`. Só existe com `NODE_ENV !== "production"` e com as variáveis definidas, e serve para tirar as capturas de tela.
- **O seed fica no modo "só pela fatura",** igual ao exemplo de dezembro.
- **`hora`** é gravada só quando o lançamento é de hoje e digitado na hora. Importados e lançamentos de outros dias não ganham hora inventada.
- **`NEXT_DIST_DIR`** permite rodar `next build` numa pasta separada sem derrubar o servidor de desenvolvimento.
- **Capturas** antes e depois em `docs/screenshots/antes` e `docs/screenshots/depois` (1440 px e 390 px).
