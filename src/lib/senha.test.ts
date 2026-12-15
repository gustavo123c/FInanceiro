import { describe, expect, it } from "vitest";
import { forcaSenha } from "./senha";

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
