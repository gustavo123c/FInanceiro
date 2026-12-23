import { Suspense } from "react";
import { BellRing, Camera, Lock, Mic, Wallet } from "lucide-react";
import { PainelAcesso } from "./PainelAcesso";
import { Vitrine } from "./Vitrine";

const ERROS: Record<string, string> = {
  empresa: "Sua conta não está ligada a nenhuma empresa. Peça a um administrador para adicionar você.",
  link: "Esse link expirou ou já foi usado.",
  google: "Não foi possível entrar com o Google agora.",
};

async function Avisos({ searchParams }: { searchParams: PageProps<"/entrar">["searchParams"] }) {
  const sp = await searchParams;
  const erro = typeof sp.erro === "string" ? ERROS[sp.erro] : null;
  const excluida = sp.excluida === "1";
  const saiuDeTodos = sp.saiu === "todos";
  return (
    <>
      {excluida && (
        <p role="status" className="bg-superficie-2 rounded-xl p-3 text-sm">
          Sua conta e seus dados foram excluídos do site. As cópias de segurança automáticas que ainda os guardam são apagadas em até 8 semanas.
        </p>
      )}
      {saiuDeTodos && (
        <p role="status" className="bg-superficie-2 rounded-xl p-3 text-sm">
          Pronto: sua conta foi desconectada de todos os aparelhos. Se não reconhece algum acesso, troque a senha.
        </p>
      )}
      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-xl p-3 text-sm">
          {erro}
        </p>
      )}
    </>
  );
}

const CORES = ["var(--marca)", "var(--invest)", "var(--entrada)"];
// Posições fixas (iguais no servidor e no navegador).
const PARTICULAS = Array.from({ length: 22 }, (_, i) => ({
  "--x": `${(i * 37 + 11) % 100}%`,
  "--s": `${2 + (i % 3)}px`,
  "--d": `${13 + ((i * 7) % 11)}s`,
  "--t": `-${(i * 13) % 22}s`,
  "--c": CORES[i % 3],
}));

function Fundo() {
  return (
    <div aria-hidden className="login-fundo">
      <span className="login-aurora a1" />
      <span className="login-aurora a2" />
      <span className="login-aurora a3" />
      <div className="login-grade" />
      {PARTICULAS.map((p, i) => (
        <span key={i} className="login-particula" style={p as React.CSSProperties} />
      ))}
    </div>
  );
}

const RECURSOS = [
  { icone: Camera, texto: "Print do Pix vira lançamento" },
  { icone: Mic, texto: "Fale ou digite o gasto" },
  { icone: BellRing, texto: "Aviso antes de estourar" },
];

const EXEMPLOS = ["🚗 uber 24,50", "🛒 mercado 187,40", "💸 pix da Ana 50", "☕ café 8,50", "⛽ gasolina 150", "🍕 ifood 54,90", "📱 celular 3× 400"];

export default function Entrar({ searchParams }: PageProps<"/entrar">) {
  const google = process.env.NEXT_PUBLIC_GOOGLE_ATIVO === "1";
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <Fundo />
      <div className="relative mx-auto grid min-h-dvh max-w-6xl items-center gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-10">
        <section className="min-w-0 space-y-6 lg:space-y-8">
          <div className="login-surge flex items-center gap-3">
            <span className="login-logo bg-marca text-superficie grid size-11 place-items-center rounded-2xl">
              <Wallet className="size-6" />
            </span>
            <span className="text-xl font-bold tracking-tight">Saldo</span>
          </div>

          <div className="space-y-4">
            <h1
              className="login-surge text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-6xl"
              style={{ "--atraso": "80ms" } as React.CSSProperties}
            >
              Seus gastos,
              <br />
              <span className="texto-gradiente">sem planilha.</span>
            </h1>
            <p className="login-surge text-texto-2 max-w-md sm:text-lg" style={{ "--atraso": "160ms" } as React.CSSProperties}>
              Mande o print do Pix, o extrato ou digite “uber 24,50”. O site organiza o resto.
            </p>
          </div>

          <ul className="login-surge hidden flex-wrap gap-2 lg:flex" style={{ "--atraso": "240ms" } as React.CSSProperties}>
            {RECURSOS.map(({ icone: Icone, texto }) => (
              <li
                key={texto}
                className="border-borda-forte bg-superficie/60 text-texto-2 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm backdrop-blur"
              >
                <Icone className="text-marca size-4" /> {texto}
              </li>
            ))}
          </ul>

          <div className="login-letreiro login-surge lg:hidden" style={{ "--atraso": "240ms" } as React.CSSProperties} aria-hidden>
            <div className="login-letreiro-trilho">
              {[...EXEMPLOS, ...EXEMPLOS].map((e, i) => (
                <span
                  key={i}
                  className={`border-borda-forte bg-superficie/60 shrink-0 rounded-full border px-3 py-1.5 font-mono text-xs backdrop-blur ${i >= EXEMPLOS.length ? "login-letreiro-dup" : ""}`}
                >
                  {e}
                </span>
              ))}
            </div>
          </div>

          <div className="hidden lg:block">
            <Vitrine />
          </div>
        </section>

        <section className="mx-auto w-full max-w-md space-y-4">
          <Suspense>
            <Avisos searchParams={searchParams} />
          </Suspense>
          <PainelAcesso google={google} />
          <p className="text-texto-3 flex items-center justify-center gap-1.5 text-xs">
            <Lock className="size-3.5" /> Seus dados ficam só com você.
          </p>
        </section>
      </div>
    </main>
  );
}
