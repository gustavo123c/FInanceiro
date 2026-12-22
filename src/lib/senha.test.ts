import { describe, expect, it } from "vitest";
import { comoTrocarSenha, forcaSenha } from "./senha";

describe("forcaSenha", () => {
  it("classifica do curto ao forte", () => {
    expect(forcaSenha("")).toEqual({ nivel: 0, rotulo: "" });
    expect(forcaSenha("abc").nivel).toBe(1);
    expect(forcaSenha("12345678").rotulo).toBe("Fácil de adivinhar");
    expect(forcaSenha("fulano2026", "fulano").rotulo).toBe("Fácil de adivinhar");
    expect(forcaSenha("bananaverde").nivel).toBe(2);
    expect(forcaSenha("banana42verde").nivel).toBe(3);
    expect(forcaSenha("Banana-42-Verde").nivel).toBe(4);
  });
});

describe("comoTrocarSenha", () => {
  it("pede a senha atual para quem entrou com senha, ou quando não dá para saber", () => {
    expect(comoTrocarSenha([{ method: "password", timestamp: 1000 }], 1001)).toBe("pedir-atual");
    expect(
      comoTrocarSenha(
        [
          { method: "totp", timestamp: 1000 },
          { method: "password", timestamp: 900 },
        ],
        1001,
      ),
    ).toBe("pedir-atual");
    expect(comoTrocarSenha(undefined, 1001)).toBe("pedir-atual");
  });
  it("quem entrou por link ou Google troca só logo depois de entrar", () => {
    expect(comoTrocarSenha([{ method: "oauth", timestamp: 1000 }], 1600)).toBe("livre");
    expect(comoTrocarSenha([{ method: "otp", timestamp: 1000 }], 5000)).toBe("entrar-de-novo");
  });
});
