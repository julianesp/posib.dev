// Types for Cloudflare Workers Environment
export interface Env {
  // KV namespace for tenant metadata
  TENANTS: KVNamespace;

  // D1 database for tenant management
  TENANTS_DB: D1Database;

  // Environment variables
  ENVIRONMENT: string;
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  // Emisor (issuer) esperado del JWT de Clerk, p. ej.
  // "https://clerk.posib.dev" (prod) o "https://<slug>.clerk.accounts.dev" (dev).
  // Se usa para verificar la firma del token contra el JWKS de Clerk.
  CLERK_JWT_ISSUER?: string;
  // Lista de issuers aceptados, separados por comas (prod + instancia de dev
  // que usan `pnpm dev` y la E2E contra este mismo Worker). Ver wrangler.toml.
  CLERK_JWT_ISSUERS?: string;

  // CRON secret for scheduled tasks
  CRON_SECRET?: string;

  // Resend API key para el envío de emails (marketing/transaccionales)
  RESEND_API_KEY?: string;

  // Telegram bot (avisos de productos próximos a vencer)
  TELEGRAM_BOT_TOKEN?: string;
  // Secret token que Telegram reenvía en el header del webhook (opcional pero
  // recomendado): se configura al registrar el webhook con setWebhook.
  TELEGRAM_WEBHOOK_SECRET?: string;

  // URL base de la app Next.js (p. ej. https://posib.dev). El cron llama a su
  // endpoint /api/backup/run para generar el Excel del día y subirlo a Google
  // Drive (ExcelJS y el SDK OAuth de Google viven en Next.js, no en el Worker).
  APP_URL?: string;
  // Service binding al Worker de posib.dev (wrangler.toml [[services]]). El cron
  // del respaldo lo usa para llamar /api/backup/run sin salir a internet.
  APP?: Fetcher;

  // WhatsApp Cloud API (app de neurai como Tech Provider; ver routes/whatsapp.ts).
  // META_APP_SECRET y WHATSAPP_TOKEN_KEY (32 bytes en base64) van con `wrangler secret put`.
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  WHATSAPP_TOKEN_KEY?: string;
  // '1' = WhatsApp disponible para todas las tiendas. Sin él, solo el superadmin
  // (mientras Meta aprueba la app como Tech Provider).
  WHATSAPP_PUBLIC?: string;
  // Ids de tienda separados por coma que pueden conectar WhatsApp antes de abrirlo a todos.
  WHATSAPP_BETA_TENANTS?: string;
  // "1" = limpieza diaria de cuentas inactivas encendida (utils/inactive-accounts.ts).
  INACTIVE_CLEANUP?: string;
  // Token de usuario del sistema de neurai (secreto) para la conexión de prueba.
  WHATSAPP_SYSTEM_TOKEN?: string;
  // Número de prueba de Meta para /api/whatsapp/connect-test.
  WHATSAPP_TEST_WABA_ID?: string;
  WHATSAPP_TEST_PHONE_ID?: string;
  // Número de posib que avisa a los dueños (utils/owner-whatsapp-alerts.ts).
  // WHATSAPP_ALERTS_TOKEN va con `wrangler secret put`. Sin ambos, queda apagado.
  WHATSAPP_ALERTS_PHONE_ID?: string;
  WHATSAPP_ALERTS_TOKEN?: string;

  // D1 shared database
  DB: D1Database;

  // R2 bucket para almacenar facturas en PDF
  FACTURAS_BUCKET: R2Bucket;
}

// Tenant information
export interface Tenant {
  id: string;
  clerkUserId: string;
  email: string;
  databaseName: string;
  databaseId: string;
  subscriptionStatus: 'trial' | 'active' | 'expired' | 'canceled';
  createdAt: string;
  updatedAt: string;
  // Adjuntados por authMiddleware tras resolver el perfil del usuario
  clerk_user_id?: string;
  is_superadmin?: boolean;
}

// Variables que authMiddleware deja en el contexto de Hono
export interface AppVariables {
  tenant: Tenant;
  clerkUserId: string;
  userProfileId: string;
  // Solo si quien llama es un empleado (team member) de la tienda; el dueño no lo trae.
  teamMember?: TeamMemberContext;
  // Petición que se está ejecutando porque el dueño la autorizó (routes/approvals.ts).
  approvedRequestId?: string;
}

// Empleado que está usando la tienda: su rol y permisos se revisan en el Worker
// (middleware/team-permissions.ts), no solo en la pantalla.
export interface TeamMemberContext {
  id: string;
  role: 'admin' | 'cajero' | 'custom';
  permissions: string[];
  full_name: string | null;
  email: string;
}

// Tipo de entorno compartido por todos los routers y middlewares
export type AppEnv = { Bindings: Env; Variables: AppVariables };

// Database binding for a specific tenant
export interface TenantContext {
  tenant: Tenant;
  db: D1Database;
}

// Clerk JWT payload
export interface ClerkJWTPayload {
  sub: string; // Clerk user ID
  email?: string;
  iat: number;
  exp: number;
  iss: string;
  [key: string]: any;
}

// API Response wrapper
export interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Query parameters for filtering
export interface QueryParams {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'ASC' | 'DESC';
  [key: string]: any;
}
