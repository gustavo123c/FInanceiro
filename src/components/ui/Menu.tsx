"use client";

import { useState } from "react";

/** Menu suspenso: abre a partir do botão, com as opções em sequência, e continua na tela só o tempo de fechar. */
export function Menu({ aberto, className = "", children, ...resto }: { aberto: boolean } & React.ComponentProps<"div">) {
  const [vivo, setVivo] = useState(aberto);
  if (aberto && !vivo) setVivo(true);
  if (!vivo) return null;
  return (
    <div
      {...resto}
      className={`menu ${className}`}
      data-saindo={aberto ? undefined : ""}
      inert={!aberto}
      onAnimationEnd={(e) => {
        if (!aberto && e.target === e.currentTarget) setVivo(false);
      }}
    >
      {children}
    </div>
  );
}
