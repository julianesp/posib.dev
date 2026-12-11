/**
 * Permisos de los empleados (team members) revisados en el Worker.
 *
 * Antes los permisos solo se revisaban en la pantalla: un cajero no veía el botón
 * de borrar ventas, pero con su token podía llamar a la API y hacerlo. Este
 * middleware corre después de authMiddleware y solo actúa si quien llama es un
 * empleado (c.get('teamMember')); el dueño y el superadmin no pasan por aquí.
 *
 * Reglas:
 *  - Rutas "solo dueño" (cobros, equipo, socios, configuración sensible): ningún
 *    empleado, ni siquiera el rol admin.
 *  - Rol admin: todo lo demás.
 *  - Cajero / custom: cada ruta pide un permiso (los mismos de lib/permissions.ts
 *    del front). Lectura (GET) sin regla: permitida. Escritura sin regla: negada.
 */
import type { Context, Next } from 'hono';
import type { AppEnv, TeamMemberContext } from '../types';

type Method = 'GET' | 'WRITE' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface Rule {
  methods: Method[] | 'ANY';
  /** Prefijo de la ruta, p. ej. '/api/sales'. Se compara por segmentos completos. */
  path: string;
  /** Basta con UNO de estos permisos. Vacío = solo dueño. */
  anyOf: string[];
  /** Si existe y devuelve true, se permite sin mirar anyOf (casos puntuales). */
  allowIf?: (c: Context<AppEnv>, member: TeamMemberContext) => Promise<boolean> | boolean;
}

// Igual que ROLE_DEFINITIONS 'cajero' en lib/permissions.ts del front.
const CAJERO_DEFAULT_PERMISSIONS = [
  'view_dashboard', 'view_reports', 'access_pos', 'process_sales', 'apply_discounts',
  'view_sales_history', 'view_products', 'view_customers', 'create_customers',
  'view_customer_history', 'view_inventory', 'view_categories', 'view_debtors',
  'receive_credit_payments',
];

// Campos del perfil que el front escribe solo para cuadrar el periodo de prueba
// (lib/subscription-helpers.ts). El Worker ya limita qué valores aceptan.
const TRIAL_FIELDS = new Set(['trial_end_date', 'subscription_status']);

// El orden importa: gana la PRIMERA regla que coincida.
const RULES: Rule[] = [
  // ── Solo dueño (ningún empleado) ─────────────────────────────────────────
  { methods: ['GET'], path: '/api/team-invitations/me', anyOf: ['*'] },
  { methods: ['POST'], path: '/api/team-invitations/accept', anyOf: ['*'] },
  { methods: ['GET'], path: '/api/team-members/me', anyOf: ['*'] },
  { methods: 'ANY', path: '/api/team-invitations', anyOf: [] },
  { methods: 'ANY', path: '/api/team-members', anyOf: [] },
  { methods: 'ANY', path: '/api/partnership', anyOf: [] },
  { methods: 'ANY', path: '/api/fe-config', anyOf: [] },
  { methods: 'ANY', path: '/api/backup', anyOf: [] },
  { methods: 'ANY', path: '/api/whatsapp', anyOf: [] },
  { methods: 'ANY', path: '/api/telegram-recipients', anyOf: [] },
  { methods: 'ANY', path: '/api/payment-transactions', anyOf: [] },
  { methods: ['WRITE'], path: '/api/subscriptions', anyOf: [] },
  { methods: ['WRITE'], path: '/api/user-stores', anyOf: [] },
  { methods: ['WRITE'], path: '/api/pos-reviews', anyOf: [] },
  { methods: ['WRITE'], path: '/api/landing-listings', anyOf: [] },
  { methods: ['WRITE'], path: '/api/business-type-prices', anyOf: [] },
  { methods: ['POST'], path: '/api/sales/import', anyOf: [] },
  { methods: ['POST'], path: '/api/products/import', anyOf: [] },
  { methods: ['POST'], path: '/api/products/merge', anyOf: [] },
  { methods: ['DELETE'], path: '/api/user-profiles', anyOf: [] },
  { methods: ['POST'], path: '/api/user-profiles', anyOf: [] }, // apply-payment
  {
    methods: ['PUT'],
    path: '/api/user-profiles',
    anyOf: ['edit_store_settings', 'manage_store_config', 'manage_payment_methods'],
    allowIf: async (c) => {
      const body = await c.req.json().catch(() => null);
      return !!body && typeof body === 'object' &&
        Object.keys(body).length > 0 && Object.keys(body).every((k) => TRIAL_FIELDS.has(k));
    },
  },

  // ── Ventas ───────────────────────────────────────────────────────────────
  { methods: ['GET'], path: '/api/sales', anyOf: ['view_sales_history', 'access_pos', 'view_reports'] },
  { methods: ['POST'], path: '/api/sales', anyOf: ['process_sales'] },
  { methods: ['PUT', 'DELETE'], path: '/api/sales', anyOf: ['cancel_sales'] },
  { methods: ['WRITE'], path: '/api/cash-sessions', anyOf: ['access_pos', 'process_sales'] },
  { methods: ['POST'], path: '/api/facturas', anyOf: ['process_sales'] },

  // ── Reportes ─────────────────────────────────────────────────────────────
  { methods: ['GET'], path: '/api/analytics', anyOf: ['view_reports', 'view_dashboard'] },
  { methods: ['POST'], path: '/api/analytics/events', anyOf: ['*'] },
  { methods: ['POST'], path: '/api/analytics/insights', anyOf: ['access_ai_analytics', 'generate_insights'] },
  { methods: ['GET'], path: '/api/monthly-reports', anyOf: ['view_reports', 'export_reports'] },
  { methods: ['POST'], path: '/api/monthly-reports', anyOf: ['view_reports', 'export_reports'] },
  { methods: ['WRITE'], path: '/api/dian-thresholds', anyOf: ['view_reports'] },

  // ── Productos e inventario ───────────────────────────────────────────────
  { methods: ['POST'], path: '/api/products', anyOf: ['create_products'] },
  { methods: ['PUT'], path: '/api/products', anyOf: ['edit_products', 'adjust_prices', 'manage_stock'] },
  { methods: ['DELETE'], path: '/api/products', anyOf: ['delete_products'] },
  { methods: ['WRITE'], path: '/api/product-losses', anyOf: ['adjust_inventory', 'manage_stock'] },
  { methods: ['WRITE'], path: '/api/categories', anyOf: ['manage_categories'] },
  { methods: ['POST'], path: '/api/offers', anyOf: ['create_offers'] },
  { methods: ['PUT'], path: '/api/offers', anyOf: ['edit_offers'] },
  { methods: ['DELETE'], path: '/api/offers', anyOf: ['delete_offers'] },

  // ── Clientes y fiado ─────────────────────────────────────────────────────
  { methods: ['POST'], path: '/api/customers', anyOf: ['create_customers'] },
  // Al vender, el POS suma puntos y deuda del cliente con PUT /api/customers/:id.
  { methods: ['PUT'], path: '/api/customers', anyOf: ['edit_customers', 'process_sales', 'receive_credit_payments', 'manage_loyalty_points'] },
  { methods: ['DELETE'], path: '/api/customers', anyOf: ['delete_customers'] },
  { methods: ['WRITE'], path: '/api/credit-payments', anyOf: ['receive_credit_payments'] },
  { methods: ['WRITE'], path: '/api/debtors', anyOf: ['receive_credit_payments'] },
  { methods: ['WRITE'], path: '/loyalty-settings', anyOf: ['manage_loyalty_points'] },

  // ── Proveedores y compras ────────────────────────────────────────────────
  { methods: ['POST'], path: '/api/suppliers', anyOf: ['create_suppliers'] },
  { methods: ['PUT'], path: '/api/suppliers', anyOf: ['edit_suppliers'] },
  { methods: ['DELETE'], path: '/api/suppliers', anyOf: ['delete_suppliers'] },
  { methods: ['WRITE'], path: '/api/purchase-orders', anyOf: ['manage_purchase_orders'] },
  { methods: 'ANY', path: '/api/payables', anyOf: ['manage_purchase_orders'] },

  // ── Tienda online y correo ───────────────────────────────────────────────
  { methods: ['WRITE'], path: '/api/shipping-zones', anyOf: ['manage_store_config'] },
  { methods: ['WRITE'], path: '/api/email', anyOf: ['send_campaigns', 'access_email_marketing'] },
];

function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

function matchesMethod(method: string, methods: Rule['methods']): boolean {
  if (methods === 'ANY') return true;
  if (methods.includes(method as Method)) return true;
  return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && methods.includes('WRITE');
}

export type TeamDecision = { allowed: true } | { allowed: false; reason: string };

/** Decide si el empleado puede hacer esta petición. Exportado para las pruebas. */
export async function decideTeamAccess(
  c: Context<AppEnv>,
  member: TeamMemberContext,
): Promise<TeamDecision> {
  const method = c.req.method.toUpperCase();
  const pathname = new URL(c.req.url).pathname;
  if (method === 'OPTIONS' || method === 'HEAD') return { allowed: true };

  const rule = RULES.find((r) => matchesPath(pathname, r.path) && matchesMethod(method, r.methods));

  if (rule) {
    if (rule.anyOf.includes('*')) return { allowed: true };
    if (rule.allowIf && (await rule.allowIf(c, member))) return { allowed: true };
    if (rule.anyOf.length === 0) {
      return { allowed: false, reason: 'Solo el dueño de la tienda puede hacer esto.' };
    }
    if (member.role === 'admin') return { allowed: true };
    if (rule.anyOf.some((p) => member.permissions.includes(p))) return { allowed: true };
    return { allowed: false, reason: 'Tu usuario no tiene permiso para hacer esto. Pídeselo al dueño de la tienda.' };
  }

  // Sin regla: leer sí, escribir solo el rol admin.
  if (method === 'GET' || member.role === 'admin') return { allowed: true };
  return { allowed: false, reason: 'Tu usuario no tiene permiso para hacer esto. Pídeselo al dueño de la tienda.' };
}

export async function teamPermissionsMiddleware(c: Context<AppEnv>, next: Next) {
  const member = c.get('teamMember');
  if (!member) return next();

  const decision = await decideTeamAccess(c, member);
  if (!decision.allowed) {
    return c.json({ success: false, error: decision.reason }, 403);
  }
  return next();
}

/** Convierte la fila de team_members (permissions viene como JSON) al contexto. */
export function toTeamMemberContext(row: any): TeamMemberContext {
  let permissions: string[] = [];
  try {
    const parsed = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions;
    if (Array.isArray(parsed)) permissions = parsed.filter((p) => typeof p === 'string');
  } catch {
    permissions = [];
  }
  const role = row.role === 'admin' || row.role === 'custom' ? row.role : 'cajero';
  // Invitaciones viejas de cajero sin lista guardada: los permisos por defecto del rol.
  if (role === 'cajero' && permissions.length === 0) permissions = [...CAJERO_DEFAULT_PERMISSIONS];
  return {
    id: String(row.id),
    role,
    permissions,
    full_name: row.full_name ?? null,
    email: String(row.email ?? ''),
  };
}
