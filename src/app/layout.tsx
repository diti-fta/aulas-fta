import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { NOMBRE, NOMBRE_COMPLETO } from "@/lib/marca";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${NOMBRE} · Facultad de Turismo y Ambiente`,
    template: `%s · ${NOMBRE}`,
  },
  description:
    `${NOMBRE}: ${NOMBRE_COMPLETO}. Asignación y consulta de aulas de la Facultad de Turismo y Ambiente (Universidad Provincial de Córdoba).`,
  applicationName: NOMBRE,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

/**
 * Marca si la app está embebida en otra página (el aula de E-ducativa), para
 * mostrar «Abrir en pestaña completa» sin que parpadee.
 */
const scriptEmbebida = `(function(){var e=true;try{e=window.self!==window.top;}catch(x){}if(e)document.documentElement.classList.add('embebida');})();`;

/**
 * Pone el modo claro u oscuro antes de pintar, para que no parpadee. Si la
 * persona nunca eligió, sigue al sistema operativo.
 */
const scriptTema = `(function(){try{var t=localStorage.getItem('tema');var o=t?t==='oscuro':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',o);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptTema + scriptEmbebida }} />
      </head>
      <body className="min-h-screen bg-zinc-50 font-sans text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100">
        {children}
      </body>
    </html>
  );
}
