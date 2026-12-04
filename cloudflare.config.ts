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
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-27",
    // Clerk, node-forge/xml-crypto (DIAN), ExcelJS, Buffer y crypto usan APIs de Node
    compatibilityFlags: ["nodejs_compat"],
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
