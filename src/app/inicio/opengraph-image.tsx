import { ImageResponse } from "next/og";

export const alt = "Saldo. Seus gastos, sem planilha.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LINHAS = [
  ["Uber", "Transporte", "- R$ 24,50"],
  ["Mercado", "Alimentação", "- R$ 187,40"],
];

/** Prévia do link no WhatsApp e afins: o começo da própria página. */
export default function Previa() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#3654e0",
        color: "#fff",
        padding: "56px 64px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 38 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div style={{ width: 44, height: 13, borderRadius: 5, background: "#fff" }} />
          <div style={{ width: 27, height: 13, borderRadius: 5, background: "rgba(255,255,255,0.5)" }} />
        </div>
        Saldo
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 142, lineHeight: 0.94, letterSpacing: -8 }}>
        <span>Seus gastos,</span>
        <span>sem planilha.</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 32 }}>
        {LINHAS.map(([nome, categoria, valor]) => (
          <div key={nome} style={{ display: "flex", borderTop: "2px solid rgba(255,255,255,0.4)", padding: "16px 0" }}>
            <span style={{ width: 380 }}>{nome}</span>
            <span style={{ flex: 1 }}>{categoria}</span>
            <span>{valor}</span>
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
