import { describe, expect, it } from "vitest";
import { abreNoNavegador, categoriaPeloNome, conteudoConfere, nomeLimpo, problemaDoArquivo, tamanhoLegivel, tipoDoArquivo } from "./anexos";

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

describe("conteudoConfere", () => {
  const txt = (s: string) => new TextEncoder().encode(s);
  const zip = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]);
  it("aceita o conteúdo certo de cada tipo", () => {
    expect(conteudoConfere(txt("%PDF-1.7"), "pdf")).toBe(true);
    expect(conteudoConfere(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "jpg")).toBe(true);
    expect(conteudoConfere(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "png")).toBe(true);
    expect(conteudoConfere(txt("RIFF0000WEBP"), "webp")).toBe(true);
    expect(conteudoConfere(txt("0000ftypheic"), "heic")).toBe(true);
    expect(conteudoConfere(zip, "xlsx")).toBe(true);
    expect(conteudoConfere(txt("<table><tr><td>1</td></tr></table>"), "xls")).toBe(true);
    expect(conteudoConfere(txt("OFXHEADER:100"), "ofx")).toBe(true);
    expect(conteudoConfere(new Uint8Array([0xff, 0xfe, 0x41, 0]), "csv")).toBe(true);
  });
  it("recusa conteúdo trocado e programas", () => {
    expect(conteudoConfere(txt("<html><script>alert(1)</script>"), "pdf")).toBe(false);
    expect(conteudoConfere(txt("<svg onload=alert(1)>"), "png")).toBe(false);
    expect(conteudoConfere(txt("PK"), "docx")).toBe(false);
    expect(conteudoConfere(zip, "txt")).toBe(false);
    for (const ext of ["pdf", "jpg", "xls", "txt", "xml"]) expect(conteudoConfere(txt("MZ programa"), ext)).toBe(false);
    expect(conteudoConfere(new Uint8Array(), "txt")).toBe(false);
  });
});
