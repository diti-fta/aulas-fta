"use client";

/** Si falla hasta el armado general de la página: lo mínimo, sin estilos propios. */
export default function ErrorGeneral() {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "15vh 1rem", color: "#3f3f46" }}>
        <h1 style={{ fontSize: "1.25rem" }}>Algo salió mal</h1>
        <p style={{ fontSize: "0.9rem" }}>
          Recargá la página. Si estabas guardando algo, fijate si quedó antes de cargarlo de nuevo.
        </p>
        <button
          type="button"
          onClick={() => location.reload()}
          style={{
            marginTop: "1rem",
            padding: "0.5rem 1rem",
            borderRadius: "0.5rem",
            border: 0,
            background: "#059669",
            color: "#fff",
            cursor: "pointer",
          }}
        >
          Recargar la página
        </button>
      </body>
    </html>
  );
}
