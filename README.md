# Saldo

Gestão financeira para empresas: lançamentos, contas a pagar e a receber, extratos bancários, conciliação, documentos,
painel executivo e relatórios. Funciona no computador e no navegador do celular.

Feito com Next.js 16 (App Router, React 19, TypeScript), Tailwind 4 e Supabase (PostgreSQL, Auth, Storage e RLS).
Valores em centavos inteiros, telas em português, datas em dd/mm/aaaa e fuso America/Sao_Paulo.

## Instalar e rodar localmente

Precisa de **Node 22 ou mais novo** e do **Docker Desktop** aberto. O Supabase roda no Docker, pela CLI (`npx supabase`).

```sh
npm ci
npx supabase start     # sobe banco, Auth e Storage locais e aplica as migrations de supabase/migrations
npm run seed           # cria a empresa de demonstração, com dados inventados
npm run dev:local      # http://localhost:3002
```

`dev:local` pega o endereço e as chaves do Supabase **local** sozinho (`supabase status`) e se recusa a rodar se o
endereço não for desta máquina. Não precisa de `.env` para desenvolver. Mesmo que exista um `.env.local` apontando para
outro banco, `dev:local`, `build:local`, `seed` e `permissoes` usam só o banco local.

Para rodar com outro Supabase, copie `.env.example` para `.env.local`, preencha e use `npm run dev`. O arquivo de exemplo
não tem valores reais, e nenhum segredo fica no código.

### Tudo no Docker

Para usar o site sem servidor de desenvolvimento, com banco e site em containers:

```sh
# banco local só com o que o site usa (sem painel de administração, métricas e e-mail de teste)
npx supabase start -x studio,logflare,vector,realtime,edge-runtime,mailpit,postgres-meta
npm run seed           # só na primeira vez: recria a empresa de demonstração
npm run docker         # monta a imagem e sobe o site em http://localhost:3000
npm run docker:parar   # para o site; depois, npx supabase stop para o banco (os dados ficam)
```

`npm run docker` usa sempre o Supabase **local**. O `docker compose` sozinho para com erro se não houver endereço e
chave no `.env`, em vez de usar o projeto publicado. O site só abre nesta máquina (127.0.0.1), porque os usuários de
demonstração têm senha conhecida. Depois de mudar o código, rode `npm run docker` de novo. O build pede memória: com
2 GB no Docker ele pode levar vários minutos.

Dentro do container o banco tem outro endereço (`SUPABASE_URL_INTERNO`), e o navegador continua usando o público.

### Usuários da demonstração

Todos com a senha `saldo-demo-2026` (para mudar, defina `SEED_SENHA` antes do seed). Pessoas, empresas, documentos e
valores são inventados.

| Usuário   | Perfil         | O que pode                                                                  |
| --------- | -------------- | --------------------------------------------------------------------------- |
| `marina`  | Administrador  | Tudo, inclusive equipe, perfis e dados da empresa                            |
| `rafael`  | Financeiro     | Lançar, editar, cancelar, importar extratos, conciliar, anexar e cadastrar   |
| `beatriz` | Financeiro     | O mesmo que o Rafael                                                         |
| `tiago`   | Consulta       | Só ler: painel, relatórios, listas, documentos (abrir e baixar)             |
| `camila`  | Consulta       | O mesmo que o Tiago                                                          |
| `teste` | Administrador | O mesmo que a Marina, para experimentar à vontade |

Rodar `npm run seed` de novo apaga e recria só a empresa e os usuários da demonstração.

### API para outros programas

Lançar e consultar por fora do site, com uma chave criada em Ajustes, Integrações. Veja [docs/API.md](docs/API.md).

### Banco e migrations

Toda mudança de banco é uma migration em `supabase/migrations`, aplicada **só no ambiente local**:

```sh
npx supabase migration up   # aplica as migrations que faltam, sem apagar dados
npx supabase db reset       # recria o banco local do zero (apaga os dados locais) e depois: npm run seed
```

## Testar

```sh
npm test                 # testes automáticos (vitest): regras de cálculo e as regras do banco (RLS) num Postgres em memória
npm run test:caminho     # um navegador cria conta, lança, paga, desfaz e importa (precisa do banco local e do build:local)
npm run lint             # eslint
npm run typecheck        # tipos
npm run format:check     # prettier
npm run build:local      # build de produção apontando para o Supabase local
npm run permissoes       # com o Supabase local rodando e o seed feito: entra como cada perfil e chama a API direto
```

Os testes cobrem, entre outros:

- saldo das contas, fluxo de caixa (realizado e previsto), resumo do painel e o mesmo total nos relatórios e no CSV
  (`src/lib/financas/gerencial.test.ts`);
- leitura de OFX e CSV, com mapeamento de colunas e erro por linha (`src/lib/financas/*.test.ts`);
- reimportar sem duplicar, sem fundir duas transações iguais do mesmo dia, e o provedor simulado
  (`supabase/tests/rls.test.ts`, `src/lib/bancos/bancos.test.ts`);
- conciliação: só liga valor igual na mesma conta, desfazer devolve a situação e a marcação de conferido de antes;
- permissões de cada perfil no banco, histórico que ninguém altera, outra empresa que não vê nada.

`npm run permissoes` confere as mesmas permissões pela API, como faria alguém chamando o banco sem passar pelas telas.
Ele não muda dados: as escritas que deveriam passar gravam o mesmo valor que já estava. Os dois lançamentos de teste que
cria ficam cancelados, porque lançamento não se apaga.

O CI (`.github/workflows/ci.yml`) roda formatação, lint, tipos, testes, build, `npm audit` e o caminho completo no navegador a cada envio.

## Cópia de segurança e restauração (ambiente local)

```sh
npm run backup                                   # cria backups/AAAA-MM-DD_HHMMSS/
npm run restaurar -- backups/2026-12-20_210036   # volta o banco local e os arquivos para essa cópia
```

A cópia leva os dados (empresas, lançamentos, extratos, histórico, usuários e sessões) e os arquivos anexados, e fica em
`backups/`, que não vai para o Git (ela contém os hashes de senha dos usuários locais).
A estrutura do banco vem das migrations: a restauração só roda se as migrations aplicadas forem as mesmas da cópia.
Ela troca tudo numa transação só (se falhar, o banco fica como estava), devolve os arquivos ao Storage com o tipo de
cada um e, no fim, compara as contagens com as da cópia.

A restauração foi testada: cópia feita, dados alterados (empresa renomeada, lançamentos e histórico novos, arquivo
anexado apagado), restauração, e as contagens, o nome e o arquivo voltaram. O site continuou funcionando, com a mesma
sessão, e o PDF anexado abriu como PDF.

## O que tem no módulo financeiro

| Tela                     | Endereço        | O que faz                                                                                   |
| ------------------------ | --------------- | ------------------------------------------------------------------------------------------- |
| Painel executivo         | `/painel`       | Saldo em caixa, receitas, despesas, resultado, vencidas e a vencer, fluxo de caixa e fôlego  |
| Relatórios               | `/relatorios`   | Fluxo de caixa, a pagar, a receber, lançamentos, por categoria, centro de custo e empreendimento; CSV |
| A pagar e a receber      | `/vencimentos`  | Contas com vencimento, situação (aberta, paga/recebida, vencida, cancelada), baixa e parcelas |
| Conciliação              | `/conciliacao`  | Pendências de todas as contas, com sugestões para confirmar ou recusar                      |
| Bancos                   | `/bancos`       | Conectar, consultar, sincronizar e desconectar bancos (Pluggy ou simulado), histórico de sincronizações |
| Contas                   | `/contas/[id]`  | Importar extrato OFX ou CSV com prévia, conciliar, desfazer, saldo do site e do banco        |
| Documentos               | `/documentos`   | Todos os arquivos, com busca e filtros; também dentro de cada lançamento e cadastro          |
| Cadastros                | `/cadastros`    | Empresas e titulares (PF e PJ), clientes e fornecedores, atalhos para contas, categorias, centros de custo e empreendimentos |
| Histórico de alterações  | `/atividade`    | Quem mudou, quando, qual registro, o antes e o depois. Ninguém edita                         |

O painel e os relatórios usam a mesma função (`carregarGerencial` em `src/lib/gerencial-dados.ts`) e os mesmos filtros
(período, titular, conta, categoria, centro de custo e empreendimento), por isso os números batem para os mesmos filtros.

## Permissões

Conferidas em três lugares:

1. **Banco (RLS)**: cada tabela só mostra dados da empresa atual. Escrever exige o perfil Administrador ou Financeiro
   (`pode_editar()`); equipe e perfis, só Administrador. Ninguém apaga lançamentos, contas, titulares, centros de custo,
   empreendimentos, extratos nem sincronizações (o comando DELETE foi revogado nessas tabelas): lançamentos são
   cancelados e cadastros, arquivados. Categorias e clientes/fornecedores ainda somem quando são juntados com outro,
   porque os lançamentos passam para o destino. O histórico (`auditoria`) é preenchido por gatilhos e não aceita
   alteração nem por uma função do site.
2. **Servidor**: as ações do site validam as entradas (zod) e conferem o perfil antes de gravar, sempre com a sessão
   de quem pediu, então o RLS vale também ali.
3. **Telas**: o perfil de consulta não vê botões de edição.

## Extratos e provedores bancários

Arquivos OFX e CSV, provedores e a sincronização viram o mesmo formato e entram por uma única função do banco
(`importar_extrato`). A chave de cada item é por conta: data, valor e descrição, numerados dentro do dia. Importar o
mesmo extrato de novo não duplica, e duas compras iguais no mesmo dia continuam sendo duas. Cada importação ou
sincronização fica registrada com início, fim, origem e quantidades importada, ignorada e com erro.

A interface de provedor está em `src/lib/bancos/tipos.ts` (`ProvedorBancario`: listar instituições e contas, saldos,
transações paginadas, desconectar). Há dois provedores, registrados em `src/lib/bancos/indice.ts`:

- **Pluggy** (`src/lib/bancos/pluggy.ts`): Open Finance, só leitura, com o acesso pessoal gratuito do Pluggy Passport.
  Precisa de `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_EMPRESA` no servidor. Vale **só para a empresa de
  `PLUGGY_EMPRESA`**; para as outras, a tela Bancos não existe. O Client Secret vence em 180 dias. O site busca novidades
  ao abrir, no máximo a cada 8 horas.
- **Simulado** (`src/lib/bancos/simulado.ts`): dados inventados e o aviso "Ambiente simulado". Fica escondido em
  produção; `BANCOS_SIMULADOS=1` o mostra na demonstração em Docker.

Se a mesma conta recebe arquivos e a sincronização, `src/lib/bancos/fontes.ts` compara por dia e valor para nada entrar
duas vezes.

## Documentos

Usam o Supabase Storage do projeto (bucket privado `anexos`), com tipo e tamanho validados (PDF, imagens, XML, Word,
Excel, OFX e CSV; até 20 MB cada e 500 MB por empresa). Um documento pode estar ligado a um lançamento, conta,
titular, cliente ou fornecedor e empreendimento, e segue as permissões do registro ligado. Os arquivos abrem por um
endereço do site que confere o acesso e gera um link do Storage válido por 1 minuto.

## Publicação

Esta fase foi publicada em 21/12/2026. As migrations `20261221000001_modulo_financeiro.sql`,
`20261221000002_equipe.sql` e `20261221000003_conciliado_conferido.sql` foram aplicadas no banco de produção antes do
envio do código (o código novo depende delas). Antes disso, cópias de todas as tabelas foram guardadas no próprio banco,
nos schemas fechados `backup_20261221` e `backup_20261221_b`, que a API não enxerga. Podem ser apagados quando não forem
mais necessários.

Em 22/12/2026 foi publicada a migration `20261222000001_protecoes.sql`, com as correções da auditoria de segurança (veja
"Segurança" em `DECISIONS.md`). Em toda hospedagem do site, defina o mesmo `CRON_SECRET`; a chave de serviço do Supabase
não é usada pelo site e não deve estar nas variáveis da hospedagem.

Em 23/12/2026 foi publicada a `20261223000001_autor_verdadeiro.sql`: o autor de cada registro é sempre quem está logado.
No mesmo dia, a `20261223000002_operacoes_seguras.sql` (contas fixas, recebimentos e envio único). Em outro ambiente, ela
precisa estar no banco antes do código que a usa.

## Fora desta fase

Open Finance real (Pluggy, XP, BTG e consentimento bancário), Google Drive, WhatsApp, aplicativo iOS, pagamentos ou
qualquer movimentação de dinheiro, patrimônio, SPEs/SCPs, contabilidade, impostos e IA nova. Nenhum botão para esses
itens aparece nas telas. O assistente "Pergunte" já existia antes desta fase e não mudou: sem `ANTHROPIC_API_KEY`
(como no ambiente local) ele responde só com as regras do próprio site, sem serviço de fora.
