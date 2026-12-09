import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Solo se usa en desarrollo local (DATABASE_URL=pglite://...), pero Next
  // necesita saber que no debe empaquetar el wasm.
  serverExternalPackages: ["@electric-sql/pglite"],
  // En esta computadora hay otro package-lock.json más arriba y Next tomaba esa
  // carpeta como raíz del proyecto. La raíz es esta.
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
};

export default nextConfig;
