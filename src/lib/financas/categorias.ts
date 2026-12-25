import { normalizar } from "./texto";

export interface CategoriaPadrao {
  nome: string;
  cor: string;
  icone: string; // nome do ícone lucide
  palavras: string[]; // palavras-chave (já normalizadas) para sugestão
}

export const CATEGORIA_PESSOAS = "Transferência para pessoas";
export const CATEGORIA_CARTAO = "Cartão de crédito";
export const CATEGORIA_OUTROS = "Outros";

export const CATEGORIAS_PADRAO: CategoriaPadrao[] = [
  {
    nome: "Alimentação",
    cor: "#d28e05",
    icone: "utensils",
    palavras: [
      "pao",
      "paes",
      "bolo",
      "coxinha",
      "salgado",
      "marmita",
      "quentinha",
      "doce",
      "sorvete",
      "churrasco",
      "carne",
      "frango",
      "peixe",
      "fruta",
      "verdura",
      "legume",
      "refrigerante",
      "suco",
      "agua de coco",
      "pastel",
      "esfiha",
      "cachorro quente",
      "cafezinho",
      "janta",
      "refeicao",
      "cesta basica",
      "leite",
      "ovo",
      "arroz",
      "feijao",
      "queijo",
      "chocolate",
      "tapioca",
      "delivery",
      "vale refeicao",
      "vale alimentacao",
      "comida japonesa",
      "espetinho",
      "comida",
      "ifood",
      "rappi",
      "almoco",
      "jantar",
      "lanche",
      "restaurante",
      "mercado",
      "supermercado",
      "padaria",
      "cafe",
      "pizza",
      "hamburguer",
      "acougue",
      "feira",
      "pizzaria",
      "lanchonete",
      "hamburgueria",
      "confeitaria",
      "sorveteria",
      "cafeteria",
      "churrascaria",
      "sushi",
      "acai",
      "sacolao",
      "hortifruti",
      "mercearia",
      "uber eats",
      "99food",
      "99 food",
      "ze delivery",
      "carrefour",
      "pao de acucar",
      "assai",
      "atacadao",
      "sams club",
      "zaffari",
      "oba hortifruti",
      "minuto pao",
      "mcdonalds",
      "mc donalds",
      "burger king",
      "bk brasil",
      "subway",
      "starbucks",
      "outback",
      "habibs",
      "giraffas",
      "cacau show",
    ],
  },
  {
    nome: "Transporte",
    cor: "#338ced",
    icone: "car",
    palavras: [
      "lava jato",
      "lava rapido",
      "oficina",
      "mecanico",
      "pneu",
      "seguro do carro",
      "seguro da moto",
      "seguro auto",
      "troca de oleo",
      "revisao do carro",
      "multa",
      "carro",
      "moto",
      "corrida",
      "van escolar",
      "uber",
      "99",
      "99pop",
      "taxi",
      "onibus",
      "metro",
      "trem",
      "brt",
      "passagem",
      "bilhete unico",
      "estacionamento",
      "pedagio",
      "cabify",
      "indrive",
      "99app",
      "99 app",
      "99 tecnologia",
      "sem parar",
      "conectcar",
      "estapar",
      "blablacar",
      "buser",
      "passagens",
      "estacionamentos",
      "localiza",
      "movida",
      "latam",
      "gol linhas",
      "azul linhas",
      "ipva",
      "licenciamento",
      "oficina mecanica",
      "auto center",
    ],
  },
  {
    nome: "Combustível",
    cor: "#e76624",
    icone: "fuel",
    palavras: ["gasolina", "combustivel", "etanol", "alcool", "diesel", "posto", "shell", "ipiranga", "petrobras", "auto posto", "shell box", "abastece ai"],
  },
  {
    nome: "Lazer",
    cor: "#d6409f",
    icone: "party-popper",
    palavras: [
      "viagem",
      "passeio",
      "praia",
      "jogo",
      "futebol",
      "vinho",
      "museu",
      "clube",
      "bar",
      "cerveja",
      "chopp",
      "balada",
      "cinema",
      "show",
      "ingresso",
      "festa",
      "boteco",
      "role",
      "cinemark",
      "cinepolis",
      "kinoplex",
      "teatro",
      "parque",
      "steam",
      "playstation",
      "xbox",
      "nintendo",
      "airbnb",
      "booking",
      "hotel",
      "pousada",
      "decolar",
      "sympla",
      "ingressos",
    ],
  },
  {
    nome: "Assinaturas",
    cor: "#9887ef",
    icone: "repeat",
    palavras: [
      "spotify",
      "netflix",
      "disney",
      "prime",
      "amazon prime",
      "hbo",
      "hbo max",
      "youtube",
      "deezer",
      "icloud",
      "google one",
      "chatgpt",
      "claude",
      "globoplay",
      "academia",
      "apple com bill",
      "smartfit",
      "smart fit",
      "bluefit",
      "gympass",
      "wellhub",
      "totalpass",
      "openai",
      "adobe",
      "microsoft 365",
      "google storage",
      "paramount",
      "crunchyroll",
      "canva",
      "prime video",
    ],
  },
  {
    nome: "Moradia",
    cor: "#12a5bd",
    icone: "home",
    palavras: [
      "diarista",
      "faxina",
      "faxineira",
      "conserto",
      "reforma",
      "encanador",
      "eletricista",
      "pedreiro",
      "chaveiro",
      "material de limpeza",
      "botijao",
      "recarga",
      "conta do celular",
      "plano do celular",
      "lavanderia",
      "manutencao",
      "aluguel",
      "condominio",
      "luz",
      "energia",
      "enel",
      "agua",
      "sabesp",
      "internet",
      "gas",
      "iptu",
      "vivo",
      "claro",
      "tim",
      "cpfl",
      "cemig",
      "copel",
      "light servicos",
      "equatorial",
      "neoenergia",
      "copasa",
      "sanepar",
      "cedae",
      "comgas",
      "condominial",
      "claro flex",
      "vivo fibra",
      "net servicos",
      "oi fibra",
      "leroy merlin",
      "telhanorte",
      "casa do construtor",
      "aluguel quintoandar",
      "quintoandar",
    ],
  },
  {
    nome: "Saúde",
    cor: "#0aac23",
    icone: "heart-pulse",
    palavras: [
      "vacina",
      "terapia",
      "oculos",
      "medicamento",
      "medica",
      "nutricionista",
      "pediatra",
      "ortodontista",
      "lente de contato",
      "farmacia",
      "remedio",
      "drogaria",
      "drogasil",
      "medico",
      "consulta",
      "exame",
      "dentista",
      "plano de saude",
      "hospital",
      "pague menos",
      "droga raia",
      "raia drogasil",
      "panvel",
      "ultrafarma",
      "laboratorio",
      "fleury",
      "unimed",
      "hapvida",
      "amil",
      "odontologia",
      "clinica",
      "psicologa",
      "psicologo",
      "fisioterapia",
      "posto de saude",
      "exames",
    ],
  },
  {
    nome: "Educação",
    cor: "#5b9cf0",
    icone: "graduation-cap",
    palavras: [
      "aula",
      "ingles",
      "apostila",
      "uniforme",
      "caderno",
      "matricula",
      "cursinho",
      "creche",
      "pos graduacao",
      "curso",
      "faculdade",
      "escola",
      "livro",
      "mensalidade",
      "udemy",
      "alura",
      "material escolar",
      "colegio",
      "universidade",
      "livraria",
      "kalunga",
      "papelaria",
      "hotmart",
      "duolingo",
      "cursos",
    ],
  },
  {
    nome: "Compras",
    cor: "#eb6263",
    icone: "shopping-bag",
    palavras: [
      "tenis",
      "sapato",
      "camiseta",
      "camisa",
      "calca",
      "vestido",
      "bolsa",
      "casaco",
      "perfume",
      "brinquedo",
      "movel",
      "moveis",
      "sofa",
      "geladeira",
      "fogao",
      "televisao",
      "notebook",
      "fone",
      "capinha",
      "chinelo",
      "bermuda",
      "jaqueta",
      "relogio",
      "mochila",
      "shopee",
      "mercado livre",
      "amazon",
      "shein",
      "magalu",
      "roupa",
      "loja",
      "presente",
      "aliexpress",
      "mercadolivre",
      "renner",
      "riachuelo",
      "c a modas",
      "cea modas",
      "zara",
      "centauro",
      "decathlon",
      "casas bahia",
      "magazine luiza",
      "americanas",
      "temu",
      "netshoes",
      "kabum",
      "roupas",
      "sapatos",
      "calcados",
      "modas",
      "lojas",
    ],
  },
  { nome: CATEGORIA_CARTAO, cor: "#8b93a1", icone: "credit-card", palavras: ["fatura", "fatura cartao", "cartao de credito", "pagamento fatura", "cartao"] },
  { nome: CATEGORIA_PESSOAS, cor: "#b39cf5", icone: "users", palavras: [] },
  { nome: CATEGORIA_OUTROS, cor: "#6b717c", icone: "circle-ellipsis", palavras: [] },
];

/** Não vêm prontas no site: só servem para quem criou uma categoria assim ("Beleza", "Pets"…). */
export const CATEGORIAS_COMUNS: Pick<CategoriaPadrao, "nome" | "palavras">[] = [
  {
    nome: "Beleza",
    palavras: [
      "cabelo",
      "corte de cabelo",
      "cabeleireiro",
      "cabeleireira",
      "barbeiro",
      "barbearia",
      "barba",
      "manicure",
      "pedicure",
      "unha",
      "salao",
      "sobrancelha",
      "depilacao",
      "maquiagem",
      "estetica",
    ],
  },
  {
    nome: "Pets",
    palavras: ["racao", "racao do cachorro", "veterinario", "veterinaria", "pet", "pet shop", "petshop", "petz", "cobasi", "cachorro", "gato", "banho e tosa"],
  },
  {
    nome: "Impostos e taxas",
    palavras: ["imposto", "imposto de renda", "darf", "das mei", "tarifa", "tarifa bancaria", "taxa", "juros", "iof", "anuidade", "cartorio", "inss"],
  },
  { nome: "Doações", palavras: ["doacao", "dizimo", "oferta", "igreja", "vaquinha"] },
];

/** Nomes alternativos que devem cair na mesma categoria (padronização). */
const SINONIMOS: Record<string, string> = {
  cartao: CATEGORIA_CARTAO,
  "cartao credito": CATEGORIA_CARTAO,
  "cartao de credito": CATEGORIA_CARTAO,
  fatura: CATEGORIA_CARTAO,
  bar: "Lazer",
  "lazer bar": "Lazer",
  lazer: "Lazer",
  uber: "Transporte",
  transporte: "Transporte",
  gasolina: "Combustível",
  combustivel: "Combustível",
  comida: "Alimentação",
  alimentacao: "Alimentação",
  mercado: "Alimentação",
  assinatura: "Assinaturas",
  assinaturas: "Assinaturas",
  transferencia: CATEGORIA_PESSOAS,
  transferencias: CATEGORIA_PESSOAS,
  "transferencia para pessoas": CATEGORIA_PESSOAS,
  pessoas: CATEGORIA_PESSOAS,
  pix: CATEGORIA_PESSOAS,
  casa: "Moradia",
  saude: "Saúde",
  educacao: "Educação",
  cuidados: "Beleza",
  "cuidados pessoais": "Beleza",
  "cuidado pessoal": "Beleza",
  "beleza e cuidados": "Beleza",
  estetica: "Beleza",
  salao: "Beleza",
  pet: "Pets",
  animais: "Pets",
  "animais de estimacao": "Pets",
  cachorro: "Pets",
  impostos: "Impostos e taxas",
  taxas: "Impostos e taxas",
  tarifas: "Impostos e taxas",
  "taxas e impostos": "Impostos e taxas",
  doacao: "Doações",
  dizimo: "Doações",
  igreja: "Doações",
};

/**
 * Padroniza um nome de categoria vindo da IA, de um extrato ou do usuário,
 * para o nome canônico entre as categorias existentes. Ex.: "Cartão" → "Cartão de crédito".
 */
export function padronizarCategoria(nome: string | null | undefined, existentes: string[]): string | null {
  if (!nome) return null;
  const n = normalizar(nome);
  const porNome = existentes.find((c) => normalizar(c) === n);
  if (porNome) return porNome;
  const sinonimo = SINONIMOS[n];
  if (sinonimo) {
    const existe = existentes.find((c) => normalizar(c) === normalizar(sinonimo));
    if (existe) return existe;
  }
  return null;
}

/**
 * A sugestão ("Moradia") entre as categorias que a pessoa tem. Quem trocou o nome para "Casa" continua recebendo a sugestão.
 * Com duas possíveis ("Comida" e "Mercado"), não escolhe.
 */
export function categoriaDaLista(sugerida: string | null, existentes: string[]): string | null {
  const direta = padronizarCategoria(sugerida, existentes);
  if (direta || !sugerida) return direta;
  const parecidas = existentes.filter((c) => SINONIMOS[normalizar(c)] === sugerida);
  return parecidas.length === 1 ? parecidas[0] : null;
}

export interface RegraCategorizacao {
  padrao: string; // descrição normalizada
  categoria: string;
}

/** "2 cafés" e "camisetas" valem como "café" e "camiseta". */
const singular = (t: string) => t.replace(/([a-z]{4,})s\b/g, "$1");
function contemPalavra(texto: string, palavra: string): boolean {
  return ` ${singular(texto)} `.includes(` ${singular(palavra)} `);
}

/**
 * Sugere a categoria de uma descrição. Ordem:
 * 1) regras aprendidas do usuário (ele já corrigiu essa descrição antes);
 * 2) palavras-chave das categorias padrão.
 */
/** Nomes largos demais para reconhecer sozinhos: "casa de carnes" não é da casa. */
const NOMES_LARGOS = /^(casa|outros?|outras?|geral|gerais|diversos?|pessoal|pessoais|loja|gastos?|contas?|dia a dia)$/;

/** Quem criou "Academia" e escreve "academia 90" espera a categoria dela. O que o site aprendeu com a pessoa vale mais. */
export function comNomesDasCategorias(regras: RegraCategorizacao[], nomes: string[]): RegraCategorizacao[] {
  const prontas = new Set(CATEGORIAS_PADRAO.map((c) => normalizar(c.nome)));
  return [
    ...regras,
    ...nomes
      .map((nome) => ({ padrao: normalizar(nome), categoria: nome }))
      .filter((r) => r.padrao.length > 2 && !prontas.has(r.padrao) && !NOMES_LARGOS.test(r.padrao)),
  ];
}

export function sugerirCategoria(descricao: string, regras: RegraCategorizacao[] = []): string | null {
  const d = normalizar(descricao);
  if (!d) return null;
  const regraExata = regras.find((r) => r.padrao === d);
  if (regraExata) return regraExata.categoria;
  const regraContida = regras.filter((r) => r.padrao && contemPalavra(d, r.padrao)).sort((a, b) => b.padrao.length - a.padrao.length)[0];
  if (regraContida) return regraContida.categoria;

  // "MERCADO PAGO *LOJA": quem recebeu vem depois; o meio de pagamento não é um mercado.
  const semMeio = d
    .replace(/\bmercado ?pago\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let melhor: { nome: string; tam: number } | null = null;
  for (const c of [...CATEGORIAS_PADRAO, ...CATEGORIAS_COMUNS]) {
    for (const p of c.palavras) {
      if (contemPalavra(semMeio, p) && (!melhor || p.length > melhor.tam)) melhor = { nome: c.nome, tam: p.length };
    }
  }
  return melhor?.nome ?? null;
}

export function ehPagamentoDeFatura(descricao: string): boolean {
  const d = normalizar(descricao);
  return /\bfatura\b/.test(d) || /pagamento (do )?cartao/.test(d);
}
