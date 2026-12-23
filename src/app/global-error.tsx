"use client";

/** Último recurso: a página inteira falhou, então não há estilos do site aqui. */
export default function ErroGeral({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          font: "16px/1.5 system-ui, sans-serif",
          background: "#09090b",
          color: "#ededef",
          textAlign: "center",
          padding: 24,
        }}
      >
        <title>Algo deu errado · Saldo</title>
        <main style={{ maxWidth: 360 }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>O Saldo não abriu</h1>
          <p style={{ color: "#a0a0a8", margin: "0 0 20px" }}>Seus dados continuam guardados. Confira sua internet e tente de novo.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ font: "inherit", fontWeight: 600, border: 0, borderRadius: 10, padding: "12px 22px", background: "#ededef", color: "#09090b" }}
          >
            Tentar de novo
          </button>
        </main>
      </body>
    </html>
  );
}
