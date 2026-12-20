import { describe, expect, it } from "vitest";
import { abreNoNavegador, categoriaPeloNome, nomeLimpo, problemaDoArquivo, tamanhoLegivel, tipoDoArquivo } from "./anexos";

describe("anexos", () => {
  it("reconhece o tipo pela extensão e recusa o que pode rodar no navegador", () => {
    expect(tipoDoArquivo("Nota 12.PDF")).toEqual({ extensao: "pdf", tipo: "application/pdf" });
    expect(tipoDoArquivo("foto.HEIC")?.tipo).toBe("image/heic");
    for (const ruim of ["pagina.html", "desenho.svg", "virus.exe", "nota.pdf.js", "semextensao", "x.constructor", ""]) {
      expect(tipoDoArquivo(ruim)).toBeNull();
    }
  });

  it("explica por que o arquivo não serve", () => {
    expect(problemaDoArquivo({ name: "nota.pdf", size: 1000 })).toBeNull();
    expect(problemaDoArquivo({ name: "nota.pdf", size: 0 })).toMatch(/vazio/);
    expect(problemaDoArquivo({ name: "nota.pdf", size: 21 * 1024 * 1024 })).toMatch(/21 MB.*limite é 20 MB/);
    expect(problemaDoArquivo({ name: "nota.exe", size: 10 })).toMatch(/não aceito/);
  });

  it("limpa o nome sem perder a extensão", () => {
    expect(nomeLimpo("C:\\fotos\\recibo  do\u0000 pedreiro.jpg")).toBe("recibo do pedreiro.jpg");
    const longo = nomeLimpo(`${"a".repeat(300)}.pdf`);
    expect(longo).toHaveLength(150);
    expect(longo.endsWith(".pdf")).toBe(true);
  });

  it("escreve o tamanho e sugere o tipo de documento", () => {
    expect(tamanhoLegivel(512)).toBe("512 B");
    expect(tamanhoLegivel(2048)).toBe("2 KB");
    expect(tamanhoLegivel(1.5 * 1024 * 1024)).toBe("1,5 MB");
    expect(categoriaPeloNome("Contrato_obra.pdf")).toBe("contrato");
    expect(categoriaPeloNome("NF-e 3512.xml")).toBe("nota");
    expect(categoriaPeloNome("35261200.xml")).toBe("nota");
    expect(categoriaPeloNome("comprovante-pix.png")).toBe("comprovante");
    expect(categoriaPeloNome("boleto dezembro.pdf")).toBe("boleto");
    expect(categoriaPeloNome("IMG_2031.jpg")).toBe("outro");
  });

  it("só abre no navegador PDF e imagem", () => {
    expect(abreNoNavegador("application/pdf")).toBe(true);
    expect(abreNoNavegador("application/xml")).toBe(false);
  });
});
