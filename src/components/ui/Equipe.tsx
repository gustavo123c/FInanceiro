"use client";

import { AlertTriangle, ChevronsUp, Equal, ChevronDown, UserRound } from "lucide-react";
import type { Membro, Prioridade, StatusLancamento } from "@/lib/tipos-app";
import { PRIORIDADE, STATUS, corDoAvatar, iniciais } from "@/lib/atividade";

/** Avatar com iniciais e cor estável por pessoa. Sem pessoa: contorno tracejado ("sem responsável"). */
export function Avatar({ membro, tamanho = 22, titulo }: { membro?: Pick<Membro, "id" | "nome"> | null; tamanho?: number; titulo?: string }) {
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.max(9, Math.round(tamanho * 0.4)) };
  if (!membro) {
    return (
      <span
        style={estilo}
        title={titulo ?? "Sem responsável"}
        className="border-borda-forte text-texto-3 grid shrink-0 place-items-center rounded-full border border-dashed"
      >
        <UserRound style={{ width: tamanho * 0.55, height: tamanho * 0.55 }} aria-hidden />
      </span>
    );
  }
  return (
    <span
      style={{ ...estilo, background: corDoAvatar(membro.id) }}
      title={titulo ?? membro.nome}
      className="ring-superficie grid shrink-0 place-items-center rounded-full font-semibold text-white"
    >
      {iniciais(membro.nome)}
    </span>
  );
}

/** Pilha de avatares sobrepostos (+N quando passa do limite). */
export function PilhaAvatares({ membros, max = 4, tamanho = 24 }: { membros: Membro[]; max?: number; tamanho?: number }) {
  const visiveis = membros.slice(0, max);
  const resto = membros.length - visiveis.length;
  return (
    <span className="flex items-center -space-x-1.5" role="img" aria-label={`${membros.length} ${membros.length === 1 ? "pessoa" : "pessoas"} na equipe`}>
      {visiveis.map((m) => (
        <span key={m.id} className="ring-fundo rounded-full ring-2">
          <Avatar membro={m} tamanho={tamanho} />
        </span>
      ))}
      {resto > 0 && (
        <span
          style={{ width: tamanho, height: tamanho }}
          className="bg-superficie-3 text-texto-2 ring-fundo grid place-items-center rounded-full text-[10px] font-semibold ring-2"
        >
          +{resto}
        </span>
      )}
    </span>
  );
}

export function SeloStatus({ status }: { status: StatusLancamento }) {
  const s = STATUS[status];
  return (
    <span className="selo" data-tom={s.tom}>
      <span className="selo-ponto" aria-hidden />
      {s.rotulo}
    </span>
  );
}

/** Ícone de prioridade (forma + cor + rótulo acessível: nunca só cor). */
export function IconePrioridade({ prioridade, comRotulo }: { prioridade: Prioridade; comRotulo?: boolean }) {
  const p = PRIORIDADE[prioridade];
  const Icone = prioridade === "urgente" ? AlertTriangle : prioridade === "alta" ? ChevronsUp : prioridade === "media" ? Equal : ChevronDown;
  const cor = prioridade === "urgente" ? "text-perigo" : prioridade === "alta" ? "text-alerta" : "text-texto-3";
  return (
    <span className={`inline-flex items-center gap-1.5 ${cor}`} title={`Prioridade ${p.rotulo.toLowerCase()}`}>
      <Icone className="size-3.5" aria-hidden />
      {comRotulo ? <span className="text-texto-2 text-[12.5px]">{p.rotulo}</span> : <span className="sr-only">Prioridade {p.rotulo}</span>}
    </span>
  );
}
