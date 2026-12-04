import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersCacheConfig } from "@vinext/cloudflare/cache/config";

const cache = await createWorkersCacheConfig();

// Variables de servidor (las NEXT_PUBLIC_* las incrusta el build). Con
// nodejs_compat quedan también en process.env, como en Vercel.
const secretos = Object.fromEntries(
  [
    "CLERK_SECRET_KEY",
    "CLOUDINARY_API_SECRET",
    "CRON_SECRET",
    "EPAYCO_P_CUST_ID_CLIENTE",
    "EPAYCO_P_KEY",
    "EPAYCO_PRIVATE_KEY",
    "FE_MASTER_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "RESEND_API_KEY",
    "SUPER_ADMIN_EMAIL",
    "SUPERADMIN_BOOTSTRAP_SECRET",
  ].map((nombre) => [nombre, bindings.secret()]),
);

// Es la misma cuenta del Worker de la API (tienda-pos-api) y de neuraidev.
export default defineConfig({
  accountId: "b85347650ec6de9ad5b2873c3389d0e6",
  worker: defineWorker({
    ...cache,
    name: "posib",
    // posib.dev (antes en Vercel). www redirige a posib.dev (next.config.js).
    // prueba.posib.dev se puede quitar cuando la mudanza esté confirmada.
    domains: ["posib.dev", "www.posib.dev", "prueba.posib.dev"],
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-27",
    // Clerk, node-forge/xml-crypto (DIAN), ExcelJS, Buffer y crypto usan APIs de Node
    // global_fetch_strictly_public: las rutas /api de Next llaman a la API
    // (tienda-pos-api.julii1295.workers.dev) desde el servidor; sin este flag
    // un Worker no puede hacer fetch a otro *.workers.dev de la misma cuenta
    // y Cloudflare responde 404 (error 1042).
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ...cache.env,
      ASSETS: bindings.assets(),
      ...secretos,
    },
  }),
});
