import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Quiénes pueden mostrar la app adentro de una página suya (iframe): solo el
 * aula de E-ducativa de la FTA. En desarrollo, también 127.0.0.1, para probarlo.
 */
const PUEDEN_EMBEBER = [
  "'self'",
  "https://fta-mpacheco-cba.infd.edu.ar",
  ...(process.env.NODE_ENV === "development" ? ["http://127.0.0.1:*"] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Solo se usa en desarrollo local (DATABASE_URL=pglite://...), pero Next
  // necesita saber que no debe empaquetar el wasm.
  serverExternalPackages: ["@electric-sql/pglite"],
  // En esta computadora hay otro package-lock.json más arriba y Next tomaba esa
  // carpeta como raíz del proyecto. La raíz es esta.
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${PUEDEN_EMBEBER.join(" ")}` }],
      },
    ];
  },
};

export default nextConfig;
