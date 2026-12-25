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

function contemPalavra(texto: string, palavra: string): boolean {
  return ` ${texto} `.includes(` ${palavra} `);
}

/**
 * Sugere a categoria de uma descrição. Ordem:
 * 1) regras aprendidas do usuário (ele já corrigiu essa descrição antes);
 * 2) palavras-chave das categorias padrão.
 */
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
  for (const c of CATEGORIAS_PADRAO) {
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
