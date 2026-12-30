"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { irPara } from "@/components/efeitos/deslizar";
import { useFora } from "@/components/app/useFora";
import { Menu } from "@/components/ui/Menu";

const PARTES = [
  ["#extrato", "Extrato", "Do banco ao total por categoria"],
  ["#mes", "Previsão", "O dia em que o dinheiro acaba"],
  ["#negocio", "Para o negócio", "Contas, relatórios e equipe"],
  ["#dados", "Seus dados", "Quem vê e onde ficam"],
  ["#perguntas", "Perguntas", "Preço, senha e celular"],
];

export function MenuInicio() {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));
  return (
    <div ref={ref} className="ini-conhecer">
      <button type="button" aria-expanded={aberto} aria-haspopup="menu" onClick={() => setAberto(!aberto)}>
        Conhecer <ChevronDown className="size-4" aria-hidden />
      </button>
      <Menu aberto={aberto} role="menu" aria-label="Conhecer o Saldo" className="ini-menu">
        {PARTES.map(([href, nome, texto]) => (
          <a
            key={href}
            href={href}
            role="menuitem"
            className="menu-item"
            onClick={(e) => {
              e.preventDefault();
              setAberto(false);
              irPara(href.slice(1));
            }}
          >
            <span>
              <b>{nome}</b>
              <small>{texto}</small>
            </span>
          </a>
        ))}
      </Menu>
    </div>
  );
}
