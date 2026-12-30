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
- **Anexo no lançamento:** ficou de fora no redesign; depois entrou com o Supabase Storage (bucket privado `anexos`). Ver "Módulo financeiro, fase 1" abaixo.
- **Print com IA e extrato em PDF:** continuam fora da interface até existir a chave da IA. Nenhum botão "em breve" aparece. OFX, CSV e Excel funcionam.
- **Exportar Excel** usa `write-excel-file` (gera `.xlsx` no navegador). O CSV usa `;` e vírgula decimal, com BOM, para abrir certo no Excel em português.

## Desenvolvimento

- **`/auth/dev`** entra com um usuário de teste definido em `DEV_LOGIN_EMAIL`/`DEV_LOGIN_SENHA`. Só existe com `NODE_ENV !== "production"` e com as variáveis definidas, e serve para tirar as capturas de tela.
- **O seed fica no modo "só pela fatura",** igual ao exemplo de dezembro.
- **`hora`** é gravada só quando o lançamento é de hoje e digitado na hora. Importados e lançamentos de outros dias não ganham hora inventada.
- **`NEXT_DIST_DIR`** permite rodar `next build` numa pasta separada sem derrubar o servidor de desenvolvimento.
- **Dados de exemplo são inventados.** As capturas de tela saíram do repositório, que é público: mostravam lançamentos que pareciam reais.

# Módulo financeiro, fase 1

Decidido sem perguntar, como pedido. O que muda o comportamento de algo que já existia está marcado com **(mudou)**.

## Acesso e histórico

- **Perfis:** o papel que já existia em `membros` (`admin`, `editor`, `visualizador`) aparece como Administrador, Financeiro e Consulta. Sem tabela nova.
- **(mudou) Comentar exige perfil de edição.** Antes, quem só lia podia comentar. Agora o perfil de consulta não escreve nada.
- **(mudou) Excluir lançamento virou cancelar.** O lançamento fica com situação "cancelado" e guarda a situação anterior (`status_antes`), e "Desfazer" volta a ela. O comando DELETE foi revogado em lançamentos, contas, titulares, centros de custo, empreendimentos, importações, conexões, extratos e sincronizações.
- **Juntar categorias ou pessoas** continua apagando a de origem (os lançamentos vão para a de destino). Anexos podem ser apagados; o histórico registra.
- **Histórico de alterações** (`auditoria`) é gravado por gatilho, guarda só os campos que mudaram (antes e depois) e não aceita alteração nem remoção, nem por função do banco.
- **(mudou) "Adicionar pessoa" na Equipe falhava sempre:** a função `criar_membro` corrigiu isso. O plano gratuito permite 2 pessoas, o "equipe" 10, o "empresa" sem limite.

## Regras de dinheiro

- **Data de referência:** pago usa a data do pagamento; em aberto usa o vencimento (ou a data, se não houver vencimento). Sem nenhuma das duas, fica fora de qualquer período.
- **Realizado** é o que foi pago até hoje. **Previsto** é o que está em aberto, ou pago com data futura (parcela).
- **Conta vencida e não paga entra no fluxo de caixa no dia de hoje**, não no passado: o dinheiro ainda não saiu.
- **Caixa** são as contas correntes e carteiras (ou a conta filtrada). Transferência entre elas não muda o total. Com filtro de categoria, centro de custo ou empreendimento o saldo não aparece: saldo é da conta inteira, e mostrar parte dele enganaria.
- **Titular de um lançamento** é o titular da conta dele. Entradas também podem ter categoria.
- **Painel e relatórios** leem pela mesma função e com os mesmos filtros; um teste confere que as somas do CSV são as do resumo.
- **Fôlego do caixa** (no painel): simula os próximos 60 dias com o que está lançado, em três cenários de atraso dos clientes (0, 15 e 30 dias), e mostra o menor saldo e o dia em que faltaria dinheiro. É só leitura do que já existe; não move dinheiro.

## Extratos, provedor e conciliação

- **Uma porta de entrada:** OFX, CSV e provedor viram o mesmo formato e entram por `importar_extrato`. A chave do item é data, valor e descrição, numerados dentro do dia, por conta.
- **O FITID do OFX não é usado como chave.** Bancos repetem e reaproveitam o FITID entre arquivos, e com ele reimportar podia duplicar. Duas transações iguais no mesmo dia continuam duas pela numeração.
- **Provedor simulado:** na primeira sincronização busca 90 dias; depois, a partir do fim do último extrato daquela origem, com 7 dias de folga. Os códigos das transações não dependem da conexão, então reconectar não duplica. Bancos fictícios: Aurora (2 contas), Horizonte e "Instável" (sempre falha, para ver o erro no histórico).
- **(mudou) Conciliar marca o lançamento como conferido.** Separar (o "Desfazer") devolve a situação, a data e a marcação de conferido que ele tinha antes (migration `20261221000003`). Os já conciliados passaram a conferidos.
- **Nada é conciliado sozinho.** A tela sugere por valor igual, data próxima e descrição parecida; a pessoa confirma ou recusa. "Não é este" vale para toda a equipe.
- **Histórico de sincronizações:** a tabela de erros planejada (`sincronizacao_erros`) virou uma coluna JSON (`sincronizacoes.erros`), com linha e motivo, sem dados do extrato.

## Documentos

- **Armazenamento:** o Supabase Storage que o projeto já usava (bucket privado `anexos`). Trocar o destino depois exige mexer só em `src/app/acoes-anexos.ts` e na rota `/api/anexos/[id]`.
- **Um documento liga a um registro** (lançamento, conta, titular, cliente/fornecedor ou empreendimento) e segue a permissão dele. Tipos novos: extrato e relatório; `.ofx` é aceito.

## Ambiente local e cópias

- **`scripts/local.mjs`** força o Supabase local em `dev:local`, `build:local`, `seed` e `permissoes` e se recusa a rodar contra outro endereço. O site local usa a porta 3002 para não brigar com o de sempre.
- **Cópia de segurança** (`npm run backup` / `npm run restaurar`) leva só dados e arquivos; a estrutura vem das migrations. A restauração regrava o tipo dos arquivos, que o Storage local guarda em atributos do arquivo e a cópia perderia.
- **Tudo no Docker** (`npm run docker`): o site em container usa o Supabase local por `SUPABASE_URL_INTERNO`, e o navegador continua com o endereço público, que é o que vale nos links assinados e no cookie de sessão. O compose para com erro se faltar endereço ou chave, porque o código cairia no projeto publicado. A porta abre só em 127.0.0.1.
- **`upgrade-insecure-requests`** sai da política de segurança só quando o Supabase é `http` (local): com ele o navegador pedia os anexos em `https` e não os abria. Em produção nada muda.

# Segurança (auditoria das 14 falhas)

- **Tentativas de login:** contam antes de conferir a senha, por aparelho (8 em 15 minutos) e por conta (20, somando todos os aparelhos). Alguém mal-intencionado pode, com isso, travar uma conta por 15 minutos; é melhor do que deixar adivinhar a senha. Sem `CRON_SECRET`, ou se o banco falhar, o contador fica na memória do servidor: nunca fica sem limite.
- **O que o site não alcança:** quem usa a chave pública direto na API de login do Supabase só encontra os limites do próprio Supabase (painel, Authentication, Rate Limits). A defesa real ali é senha forte e duas etapas.
- **Trocar a senha** pede a atual e desconecta os outros aparelhos. Quem entrou por link ou Google, sem senha, troca só nos 15 minutos depois de entrar.
- **Senha óbvia** é recusada pelo banco também (`privado.senha_obvia`). Contas antigas continuam entrando com a senha que têm.
- **Limite do plano:** 300 lançamentos criados por mês no Gratuito, inclusive por planilha, com contador por empresa. Cancelar não devolve. Para liberar uma empresa, mude `plano_id` dela no banco.
- **Outros limites:** 5 empresas por administrador; IA com 40 usos por pessoa e 500 no site por dia; R$ 100 milhões por lançamento.
- **Anexos:** depois do envio, o servidor lê o começo do arquivo e recusa o que não combina com a extensão. `.xls` em texto passa, porque vários bancos exportam assim.
- **Notificações:** o servidor só envia para os serviços do Chrome, Firefox, Safari e Edge.
- **Autor do registro:** o banco grava sempre quem está logado (gatilho `autor_verdadeiro`), e o autor não muda em edições. Tabela nova com `usuario_id` precisa do gatilho: um teste cobra.

# Confiabilidade (auditoria de 23/12/2026)

- **Dinheiro em uma operação só:** lançar conta fixa, receber em parte e desfazer são funções do banco (`20261223000002`), com a linha travada. A tela manda a data ou o valor que mostrou; se já mudou, o banco recusa. É o que barra o clique duplo.
- **Dia 31:** a conta fixa guarda o dia cadastrado. Em fevereiro cai no último dia e em março volta a ser 31.
- **Envio único:** cada "Salvar" leva um código (`transacoes.envio_id`), e o banco aceita cada código uma vez por empresa. Repetir depois de uma queda não duplica.
- **Fila offline:** nada sai da fila sozinho a não ser o que foi salvo. Recusados ficam no alto da tela com o motivo, para tentar de novo ou descartar; o que é de outra empresa espera ela ser aberta.
- **Erro não é lista vazia:** as leituras passam por `semErro` (`src/lib/dados/sessao.ts`), e a tela mostra "Tentar de novo" (`error.tsx`). Login fora do ar não desconecta ninguém.
- **Ações no navegador** passam por `semQueda` (`src/lib/acao-cliente.ts`): sem internet aparece um aviso, e a tela e o texto digitado continuam. O aviso manda conferir se salvou, porque a resposta pode ter se perdido depois de gravar.
- **Bancos** some do site publicado enquanto só houver o provedor simulado: dados inventados não podem se misturar aos reais.
- **Moeda:** a escolha saiu de Ajustes, porque o site inteiro só formata e calcula em real.

# Reformulação (25/12/2026)

## Arquitetura

- **Leituras em `src/lib/dados/`**, um arquivo por assunto (sessão, transações, documentos, contas, conciliação, cadastros, casco). `index.ts` reexporta tudo. As ações viraram `acoes-lancamentos`, `acoes-baixa` e `acoes-sessao`.
- **Uma ida ao banco para a moldura do site:** `dados_do_site()` junta o que antes eram várias consultas em toda página. Roda com a permissão de quem pede, então as regras de acesso continuam valendo.
- **Visão geral:** `src/lib/inicio-dados.ts` calcula, `page.tsx` só desenha. O horizonte e a lista do que fazer são funções puras com teste (`horizonte.ts`, `tarefas.ts`).
- **Telas num lugar só:** `src/components/app/telas.ts` alimenta a barra lateral, o "Mais" do celular e a busca. Tela nova entra ali.
- **Banco:** toda chave estrangeira tem índice, e as políticas de escrita foram separadas da de leitura, para cada leitura avaliar uma regra só (`20261225000001`).

## Conta e avisos

- **Códigos de recuperação** das duas etapas: 8, de uso único, guardados só embaralhados. Usar um desliga as duas etapas e apaga os outros. 8 erros travam por 1 hora.
- **Excluir a conta** pede a senha (ou uma entrada recente, para quem entrou sem senha).
- **`/api/saude`** responde 503 quando o banco não atende. O GitHub confere a cada 3 horas (`vigia.yml`) e avisa por e-mail quando falha.
- **Erros do servidor** vão para o registro da hospedagem com a rota e o código da tela de erro, sem o endereço completo.

## Sistema de design

- **Linhas, não caixas.** Bloco é um título e um fio em cima; repetição é lista com fio entre os itens. Caixa só para o que se preenche ou se toca.
- **Tema Terra: marrons e uma terracota.** Verde é entrada, vermelho é problema, amarelo é atenção. Cor de categoria só no ícone e na barra dela.
- **Uma letra só (Geist).** Números com algarismos de largura igual. Mono fica para códigos e chaves.
- **Movimento só quando algo muda:** número que rola, caminho do Rio que acende, item que sai. Até 300 ms. A exceção é a água do Rio, na Visão geral, que corre devagar para mostrar o sentido do dinheiro (para com as animações desligadas). Tela, lista e gráfico aparecem prontos. Nada inclinado nem girando.
- **Ordem da Visão geral:** quanto sobrou, quanto dá para gastar, o que fazer, o que vem pela frente, para onde foi. Cada número aparece uma vez.
- **"E se eu comprar?"** usa a mesma previsão do gráfico e não grava nada. A tela diz de que saldo parte e qual média diária usou.
- **Celular:** alvo de toque de 44 px, e toda tela alcançável em dois toques (barra de baixo ou "Mais").

## Segunda passada (25/12/2026)

- **Tabela no celular vira lista:** nome e valor na primeira linha, o resto embaixo. Nada rola de lado, menos as faixas de abas e filtros, e nelas a aba atual começa à vista (`TrilhoAbas`).
- **Dados da tela junto com o perfil:** `exigirComDados` pede os dois ao mesmo tempo; as regras de acesso do banco continuam decidindo o que volta. Com banco simulado a 20 ms, as idas por tela caíram de cerca de 20 para 6, e a resposta da maioria das telas ficou de 20% a 35% mais rápida.
- **Relógio só depois de `await io()`** nas páginas: antes disso o Next recusa `new Date()`.
- **Forma de pagamento** é opcional. Escolher uma conta de cartão já marca Crédito.
- **Planilha em lotes de 500, até 20 mil linhas.** O navegador cria o código da importação e o de cada lote; o do lote fica no `envio_id` da primeira linha, então repetir um envio depois de uma queda não duplica. O limite do plano continua valendo.
- **Teste do caminho completo** (`e2e/`, Playwright): roda no GitHub contra um Supabase que só existe durante o teste. Nunca aponte para o banco publicado: ele cria contas.

## Terceira passada (25/12/2026)

- **A data mora na margem.** Em toda lista com data (lançamentos, o que fazer agora, contas), o dia fica na coluna da esquerda, como num
  diário, e acompanha a rolagem. Sem títulos de dia, cabem quase duas vezes mais lançamentos na tela. O texto da linha diz o prazo ("Venceu há 4 dias").
- **Lançar é uma frase** cujas palavras sublinhadas são as escolhas ("Gastei no Pix hoje, em Transporte").
- **Filtros no celular são um botão só.** A janela aplica na hora e o botão conta quantos lançamentos restam; os filtros em uso ficam à
  vista e saem com um toque. No computador continuam como chips.
- **"Pode gastar por dia" abre a própria conta** e desconta as contas em aberto até o fim do mês, além das fixas. Dinheiro atrasado de quem
  deve não conta como certo, nem aqui nem na previsão.
- **Regras fora das telas:** `src/lib/lancamentos` (montar um lançamento), `src/lib/financas/lista.ts` (filtrar, somar, agrupar). O site e a API usam as mesmas.
- **API v1** (`docs/API.md`): a chave só existe no banco como resumo sha256, e toda leitura ou gravação passa por funções `api_*` que filtram
  pela empresa dela. Não há chave de administrador no site. O autor é quem criou a chave; se a pessoa sai da empresa, a chave para.
- **Um campo só.** A busca também lança ("uber 24,50 ontem") e pergunta ("quanto gastei?"): `intencaoDaBusca` decide, e nada é salvo
  sem passar pela janela de lançar. Número solto continua sendo busca.
- **O seletor de mês só aparece onde muda algo** (`mudaComOMes`).
- **Tela vazia explica**, com o próximo passo; gráfico zerado não aparece.
- **Mês em andamento contra o mesmo ponto do anterior.** 5 dias de dezembro se comparam com 5 de novembro (`intervaloAnterior` com `hoje`).
  A tela diz uma vez só com o que está comparando.
- **Juntar categorias ou pessoas** é uma função só no banco (tudo ou nada) e leva também regras, metas e documentos.
- **Acessibilidade conferida com o axe** (WCAG 2.2 AA) nas telas de dentro, no claro e no escuro, sem pendências em 25/12/2026.
- **Janelas fora do primeiro carregamento** (`Janelas.tsx`): são baixadas quando o aparelho fica livre, ou na hora, se a pessoa pedir antes.

## Contas a vencer escritas em frase

- "luz 180 vence dia 28", "pagar internet 99 sexta" e "gás 110 amanhã" ficam em aberto (situação pendente, com vencimento). Sem uma dessas palavras, o dia dito continua sendo o que já passou.
- "transferi 200 para poupança" vira transferência só quando a conta existe no site. Sem ela, guardar é investimento e tirar de lá é entrada, nunca gasto.
- "Beleza", "Pets", "Impostos e taxas" e "Doações" são reconhecidas, mas só aparecem para quem criou uma categoria assim. O site não cria categoria nova sozinho.
- No "Pergunte", gasto e entrada são só o que já foi pago; o que está em aberto aparece à parte ("Fora R$ 350,00 de contas ainda não pagas"). As metas seguem a Visão geral: o mês inteiro.

## Ligação com o banco (Pluggy)

- **Só para uma empresa.** O acesso gratuito da Pluggy é pessoal: lê as contas de quem o criou, sem saber quem está pedindo. Por isso o servidor compara a empresa com `PLUGGY_EMPRESA` em toda ação, também numa conexão gravada direto pela API do banco de dados. Sem essa variável, fica desligado.
- **Código da conexão colado à mão:** o acesso pessoal não lista as conexões da pessoa.
- **Códigos das transações:** o da Pluggy pode mudar quando a fatura fecha. Vale o do próprio banco (`providerId`); sem ele, data, valor e descrição.
- **Cartão:** a compra da fatura aberta entra na hora se tiver o código do banco; se não, só quando a fatura fecha. Por isso cada busca volta 60 dias. O saldo não é mostrado, porque o que vem é o limite usado, com parcelas futuras.
- **Autorização vencida:** a Pluggy devolve listas vazias, sem erro. O site confere a situação da conexão antes, para não dizer "nada novo".
- **Busca automática ao abrir o site** (no máximo a cada 8 horas), com o acesso da própria pessoa. Uma tarefa agendada precisaria de uma função que gravasse sem ninguém conectado.
- **Arquivo e sincronização na mesma conta:** os textos são diferentes, então o que já veio pelo outro caminho é reconhecido por dia e valor, um para um.

## Gastos do banco que viram lançamento sozinhos

- **Ligado por conexão** (`lancar_desde`), do dia em que a pessoa liga em diante, e só para o que chega naquela busca. O que já estava na Conciliação, foi separado ou cancelado não é lançado de novo.
- **Só gastos sem nada parecido.** Mesmo valor a até 20 dias de um lançamento, de uma conta em aberto ou de uma conta fixa, em qualquer conta: espera a pessoa. Também esperam entradas, faturas, investimentos e transferências para o próprio nome. Melhor pedir uma conferência a mais do que contar um gasto duas vezes.
- **Categoria pelo nome da loja, sem IA:** nada do extrato sai do site para isso. Do texto do banco vale só o nome de quem recebeu; o que a pessoa já corrigiu vem primeiro. Sem pista, fica sem categoria.
- **Ligar um cartão troca para "Por compra"** quem contava só a fatura: com as compras chegando uma a uma, contar as duas coisas dobraria o gasto. A tela avisa antes, e dá para voltar em Ajustes. Na conta do cartão, "Pagamento recebido" é sugerido como transferência, não como entrada.
- **Compra do cartão anotada noutra conta** é sugerida como par na conciliação do cartão. Ao confirmar, o lançamento passa para o cartão (o total do mês não muda); separar devolve a conta. Se o outro banco também tem um gasto igual por perto, a sugestão nunca é dada como certa.

## Tamanho dos arquivos

- **Um assunto por arquivo.** Passou de umas 300 linhas, vale perguntar se há dois assuntos ali. Se houver um só, fica grande mesmo (`categorias-lista.ts` é uma lista de palavras).
- **Tela que mostra não calcula:** a conta fica numa função à parte (`resumo-dados.ts`, `contas/separar.ts`, `app/novo/ler.ts`), e a tela só junta os blocos.
- **Estilos:** `globals.css` só importa as partes de `app/estilos/`. A ordem dos imports importa: mudar a ordem muda o visual.
- **Testes do banco ficam num arquivo só** (`rls.test.ts`): cada parte usa o que a anterior gravou, e separar exigiria montar o banco várias vezes.

## Começo do mês

- Mês corrente vazio não esconde a Visão geral quando há conta a pagar ou movimentação do banco para conferir. No alto, ela diz como fechou o último mês.
- Sem saldo de conta e sem nada que entrou ou vai entrar, a previsão some: partiria do zero e diria que o dinheiro já acabou.
- Até o dia 6, "deve fechar com" usa a média diária dos últimos 90 dias (`gasto-habitual.ts`), a mesma dos "Próximos 30 dias". O ritmo de poucos dias engana, e as duas contas não podem se contradizer.
- Lançamento salvo com data de outro mês diz a data no aviso, porque some da lista que está na tela.

## Planejar: cartão, calendário, cofrinhos e plano

- **Fatura:** a compra feita no dia do fechamento cai na fatura seguinte. Sem o dia informado, vale o mês do calendário, e a tela não fala em "fatura". Conta como cartão o gasto com a forma "crédito" ou lançado numa conta de cartão.
- **Cofrinho não tem saldo próprio:** o que está guardado é a soma dos lançamentos ligados a ele (`transacoes.cofrinho_id`): investimento põe, entrada tira. Assim ele nunca diverge do resto do site. Arquiva, não apaga.
- **Cofrinho citado na frase** ("guardei 50 pra viagem") só é ligado quando um único nome serve.
- **Calendário:** a sobra é a do mês, como na Visão geral. Conta vencida pesa hoje; valor a receber atrasado não conta.
- **Plano:** média dos últimos 90 dias, só com uma semana ou mais de lançamentos. Moradia, saúde, educação e contas fixas ficam fora do corte. É conta sobre os gastos da pessoa, e não recomendação.
- **Limite na hora de lançar** avisa ao chegar a 80% e ao passar, e fica quieto no meio.

## Novidades ligadas ao resto do site (27/12/2026)

- **Forma de pagamento em massa:** `mudarFormaEmMassa` atende a barra de Lançamentos e a lista "Marcar compras que foram no crédito" da tela Cartão. Só muda a forma: valor, data e saldo ficam iguais.
- **Limites pelo plano:** "Usar como limite do mês" cria ou troca o limite das categorias mostradas, arredondando para baixo de R$ 5 em R$ 5. A pessoa aperta; nada é criado sozinho.
- **Cofrinhos na Visão geral:** só no mês atual e só quando existe algum aberto. Se a leitura falhar, o resto da tela continua.
- **Pergunte:** cofrinhos e fatura são lidos só quando a pergunta fala deles (`assistente-planos.ts`).

## Fios, Pote e Bolhas (27/12/2026)

Escolhidos entre nove ideias mostradas antes de mudar o site.

- **Fios (Cartão):** cada compra parcelada segue pelos meses; quem acaba depois fica por cima. Mostra até seis meses e quatro ou cinco compras; o resto vira "Outras parcelas" e "Depois de…", sem perder valor (`fios.ts`).
- **Pote (Cofrinhos):** grande quando há um só, pequeno ao lado do texto quando há vários. O desenho não diz nada que o texto não diga.
- **Bolhas (Calendário):** a área é o dinheiro que se mexeu. Abaixo de 15% do maior dia, a cor fica clara, para salário e contas se destacarem. O aro rosa é saldo negativo. A sobra do dia aparece ao tocar.

## 28/12/2026: menos na tela ("documento alinhado")

- **Um número por tela.** `Destaque` (ou o Rio, na Visão geral) é o único número grande. O nome da tela é pequeno: só localiza.
- **O resto numa linha.** `Dobra` mostra o nome do assunto e a resposta curta à direita ("Limites e metas · Tudo dentro") e abre ao tocar. É um `<details>` comum: funciona sem JavaScript, sai aberto na impressão, e nos Ajustes o endereço com `#id` abre o assunto certo.
- **Explicações em `ComoFunciona`.** Nada sumiu, mas quem confia no número não precisa ler como ele foi feito.
- **Período e filtros num botão (`Recolher`)**, com o que está valendo escrito nele. Em Lançamentos, os dez filtros ficam na janela "Filtrar" também no computador, e só os que estão em uso aparecem na tela.
- **Espaço no lugar de linhas.** Saíram a linha forte de cada bloco, os contornos dos botões e o quadradinho colorido de cada lançamento. Linha fina só entre dias e em tabela.
- **Uma cor de destaque.** A terracota marca a ação principal, a seleção e os desenhos (as categorias são tons dela). Verde é só dinheiro que entra, e rosa é só problema. As cores das categorias continuam nos cadastros e nos filtros.
- **Fonte Instrument Sans** no lugar da Geist, com peso médio nos títulos.
- **Menu do computador:** as três telas do dia a dia à vista e as outras recolhidas por assunto; o grupo da tela aberta abre sozinho.
- **Barra de cima do computador** só com mês, Buscar, Pergunte e Novo. O nome da tela já está nela e no menu; compartilhar fica em Empresa → Equipe e acesso. Menu e página têm o mesmo fundo, sem linha entre eles.
- Seguiu as regras da taste-skill (um foco por tela, sem cartão dentro de cartão, ação junto do que ela muda). Rio, Fios, Pote e Bolhas ficaram: foram escolha de quem usa.

## 28/12/2026: camada de movimento

- **Só `transform` e `opacity`.** Cor, borda e tamanho mudam na hora. O fundo que acende sob o mouse é uma camada própria que muda de opacidade. Exceção: a página inicial pública ainda usa `clip-path` em duas cenas.
- **Uma curva** (`--sai`, `cubic-bezier(0.22, 1, 0.36, 1)`) e **150 a 220 ms** no que responde à pessoa. Só o que chega uma vez passa disso: o número da tela (480 ms), as barras (420 ms) e o Rio (520 ms).
- **Chegada em cascata** (10 px, 50 ms entre um e outro) só nos quatro primeiros blocos. Quando os blocos são colunas, `data-chegar` na grade leva a cascata para elas.
- **Abrir um detalhe não anima altura:** o espaço muda de uma vez, o conteúdo surge e o que está abaixo desliza até o novo lugar (`DetalhesSuaves` e `anotarVizinhos`). A linha cancelada com o dedo usa o mesmo.
- **Abas:** um indicador só, que desliza e estica até a escolhida (`useIndicadorDeslizante`; em página do servidor, `TrilhoAbas` com `marca`).
- **O Rio** se descobre da nascente até a foz e tem uma luz que passa pela água, no lugar dos tracinhos.
- **Movimento reduzido:** nada anda, e janelas e avisos só esmaecem. No computador, quem está assim por causa do sistema recebe um aviso, uma única vez, com o botão para ligar.

## 30/12/2026: dez efeitos no site

Pedidos um a um por quem usa. Ficam em `components/efeitos`, e tudo o que segue o mouse passa por um só componente (`Ponteiro`).

- **Botão magnético** (`data-ima`): até 9 px, usando `translate`, que não briga com o `transform` do hover. Vale mais que o limite de 2 px do hover, que continua para os outros botões.
- **Holofote:** na página inicial a luz fica atrás do texto e revela linhas de livro-caixa. Por dentro é mais fraca e fica por cima, porque as linhas da lista têm fundo próprio.
- **Cartão inclinado** (`data-inclina="graus"`): só no extrato da página inicial e no Pote, e só com o mouse em cima. Parado, tudo fica reto: o bloco inclinado da Visão geral foi recusado antes.
- **Cursor:** o do sistema continua; um anel acompanha, cresce no que é clicável e some onde se escreve e dentro de janelas. `data-cursor` escreve a ação ao lado.
- **Aparecer ao rolar** (`ao-rolar`): preso à rolagem com `animation-timeline: view()`. Sem suporte, o bloco já está visível. O preenchimento é `backwards`: com `both`, os menus de dentro ficariam atrás do bloco seguinte.
- **Rolagem suave feita à mão** (`deslizar.ts`): o Chrome ignora `scroll-behavior: smooth` quando o Windows está com as animações desligadas, mesmo com elas ligadas no Saldo.
- **Voltar ao topo:** aparece depois de uma tela e fica no meio, porque os valores ficam à direita. O aro é redesenhado a cada rolagem (não é `transform`), num desenho de 48 px.
- **Menus** (`ui/Menu`): as opções chegam em sequência, e o menu só sai da tela depois de fechar.
- Nada disso existe com as animações desligadas; no toque não há ímã, luz, inclinação nem anel.
