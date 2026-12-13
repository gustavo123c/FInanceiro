import { describe, expect, it } from "vitest";
import { aparelhoDoNavegador } from "./aparelho";

describe("aparelhoDoNavegador", () => {
  it("reconhece os mais comuns", () => {
    expect(aparelhoDoNavegador("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe("Chrome no Android");
    expect(aparelhoDoNavegador("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1")).toBe(
      "Safari no iPhone",
    );
    expect(aparelhoDoNavegador("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0")).toBe("Edge no Windows");
    expect(aparelhoDoNavegador("curl/8.0")).toBe("um aparelho desconhecido");
    expect(aparelhoDoNavegador(null)).toBe("um aparelho desconhecido");
  });
});
