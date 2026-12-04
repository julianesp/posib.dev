import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { workersCacheCdnAdapter } from "@vinext/cloudflare/cache/workers-cache-cdn-adapter";
import Module from "node:module";

// @tailwindcss/node registra al cargarse un hook asíncrono (module.register)
// que solo sirve para refrescar su caché de config en modo watch. Mezclado
// con los hooks síncronos de cloudflare.config.ts, Node ya no puede cargar
// módulos CommonJS (miniflare, workerd, plugins de PostCSS) y el build falla
// con ERR_INVALID_RETURN_PROPERTY_VALUE. Aquí se omite solo ese registro.
const registrarOriginal = Module.register;
Module.register = function (this: unknown, especificador: string | URL, ...resto: unknown[]) {
  if (String(especificador).includes("@tailwindcss/node")) return;
  return (registrarOriginal as (...a: unknown[]) => void).call(this, especificador, ...resto);
} as typeof Module.register;

// Build para Cloudflare Workers (reemplaza a Vercel). `pnpm dev` sigue usando
// Next con Turbopack; esto solo se usa con dev:cf / build:cf / deploy:cf.

// @clerk/nextjs (usePathnameWithoutCatchAll) hace require("next/navigation")
// dentro de un módulo ESM: con webpack funciona, en Vite/workerd lanza
// "require is not defined" y <SignIn>/<SignUp> dan 500. Se cambia por import.
const clerkRequireANavigation = {
  name: "posib:clerk-require-next-navigation",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (!id.includes("@clerk/nextjs") || !code.includes('require("next/navigation")')) return;
    return {
      code:
        'import * as __clerkNextNavigation from "next/navigation";\n' +
        code.replaceAll('require("next/navigation")', "__clerkNextNavigation"),
      map: null,
    };
  },
};

export default defineConfig({
  optimizeDeps: {
    // Sin pre-empaquetar, el plugin de arriba también aplica en `vite dev`
    exclude: ["@clerk/nextjs"],
  },
  plugins: [
    clerkRequireANavigation,
    vinext({
      cache: { cdn: workersCacheCdnAdapter() },
    }),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
  resolve: {
    alias: [
      // jspdf solo exporta "node" y "browser"; en workerd se usa la build ES
      { find: /^jspdf$/, replacement: "jspdf/dist/jspdf.es.min.js" },
    ],
  },
});
