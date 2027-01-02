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
  /**
   * Prefijo de la ruta, p. ej. '/api/sales'. Se compara por segmentos completos;
   * un asterisco vale por un segmento cualquiera (ver la regla de unir clientes).
   */
  path: string;
  /** Basta con UNO de estos permisos. Vacío = solo dueño. */
  anyOf: string[];
  /** Si existe y devuelve true, se niega aunque tenga el permiso. */
  denyIf?: (c: Context<AppEnv>, member: TeamMemberContext) => Promise<boolean> | boolean;
}

// Igual que ROLE_DEFINITIONS 'cajero' en lib/permissions.ts del front.
const CAJERO_DEFAULT_PERMISSIONS = [
  'view_dashboard', 'view_reports', 'access_pos', 'process_sales', 'apply_discounts',
  'view_sales_history', 'view_products', 'view_customers', 'create_customers',
  'view_customer_history', 'view_inventory', 'view_categories', 'view_debtors',
  'receive_credit_payments',
];

/**
 * Rutas cuyas escrituras, si el empleado no tiene permiso, se pueden PEDIR al
 * dueño (routes/approvals.ts las ejecuta tal cual cuando él aprueba). Lo que es
 * solo del dueño (equipo, socios, cobros…) no está aquí: ni se puede pedir.
 */
export const APPROVABLE_PREFIXES = [
  '/api/sales', '/api/products', '/api/customers', '/api/cash-sessions',
  '/api/offers', '/api/categories', '/api/product-losses', '/api/suppliers',
  '/api/purchase-orders', '/api/payables', '/api/credit-payments',
];
const NOT_APPROVABLE = ['/api/sales/import', '/api/products/import'];

export function isApprovable(method: string, pathname: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  if (NOT_APPROVABLE.some((p) => matchesPath(pathname, p))) return false;
  return APPROVABLE_PREFIXES.some((p) => matchesPath(pathname, p));
}

// Campos de suscripción/cobro del perfil: ningún empleado los toca.
const SUBSCRIPTION_FIELDS = new Set([
  'subscription_status', 'trial_end_date', 'next_billing_date', 'plan', 'plan_id',
  'has_ai_addon', 'has_store_addon', 'has_email_addon', 'has_fe_addon', 'store_enabled',
  'is_superadmin', 'last_payment_date', 'subscription_id',
]);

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
  // Configuración de la tienda: solo el empleado admin, y nunca campos de cobro
  // ni de periodo de prueba (un empleado podría dejar vencida la tienda).
  {
    methods: ['PUT'],
    path: '/api/user-profiles',
    anyOf: ['edit_store_settings', 'manage_store_config', 'manage_payment_methods'],
    denyIf: async (c) => {
      const body = await c.req.json().catch(() => null);
      return !body || typeof body !== 'object' ||
        Object.keys(body).some((k) => SUBSCRIPTION_FIELDS.has(k));
    },
  },

  { methods: 'ANY', path: '/api/approvals', anyOf: ['*'] },
  // Conteo de páginas y herramientas que se abren (routes/feature-usage.ts).
  { methods: ['POST'], path: '/api/uso', anyOf: ['*'] },

  // ── Ventas ───────────────────────────────────────────────────────────────
  { methods: ['GET'], path: '/api/sales', anyOf: ['view_sales_history', 'access_pos', 'view_reports'] },
  // Anular una venta (queda en el historial como anulada): mismo permiso que borrarla.
  { methods: ['POST'], path: '/api/sales/*/anular', anyOf: ['cancel_sales'] },
  { methods: ['POST'], path: '/api/sales', anyOf: ['process_sales'] },
  { methods: ['PUT', 'DELETE'], path: '/api/sales', anyOf: ['cancel_sales'] },
  // Borrar un movimiento de caja (p. ej. una salida de efectivo) descuadra el cierre:
  // 'manage_cash' no lo trae ningún rol de cajero, así que solo el empleado admin.
  { methods: ['DELETE'], path: '/api/cash-sessions', anyOf: ['manage_cash'] },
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
  // Unir clientes borra uno de los dos: es una edición, no una creación.
  { methods: ['POST'], path: '/api/customers/*/merge', anyOf: ['edit_customers'] },
  { methods: ['POST'], path: '/api/customers', anyOf: ['create_customers'] },
  // La deuda y los puntos ya los actualiza el servidor al vender (routes/sales.ts):
  // editar un cliente (cupo, deuda, puntos) es solo con permiso de edición.
  { methods: ['PUT'], path: '/api/customers', anyOf: ['edit_customers'] },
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
  if (!prefix.includes('*')) return pathname === prefix || pathname.startsWith(prefix + '/');
  const want = prefix.split('/');
  const have = pathname.split('/');
  if (have.length < want.length) return false;
  return want.every((seg, i) => seg === '*' ? have[i] !== '' : seg === have[i]);
}

function matchesMethod(method: string, methods: Rule['methods']): boolean {
  if (methods === 'ANY') return true;
  if (methods.includes(method as Method)) return true;
  return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && methods.includes('WRITE');
}

export type TeamDecision =
  | { allowed: true }
  | { allowed: false; reason: string; canRequestApproval: boolean };

/** Decide si el empleado puede hacer esta petición. Exportado para las pruebas. */
export async function decideTeamAccess(
  c: Context<AppEnv>,
  member: TeamMemberContext,
): Promise<TeamDecision> {
  const method = c.req.method.toUpperCase();
  const pathname = new URL(c.req.url).pathname;
  if (method === 'OPTIONS' || method === 'HEAD') return { allowed: true };

  const rule = RULES.find((r) => matchesPath(pathname, r.path) && matchesMethod(method, r.methods));

  const approvable = isApprovable(method, pathname);
  const denied = (): TeamDecision => ({
    allowed: false,
    reason: approvable
      ? 'Esto necesita autorización del dueño de la tienda.'
      : 'Tu usuario no tiene permiso para hacer esto. Pídeselo al dueño de la tienda.',
    canRequestApproval: approvable,
  });

  if (rule) {
    if (rule.anyOf.includes('*')) return { allowed: true };
    if (rule.anyOf.length === 0) {
      return { allowed: false, reason: 'Solo el dueño de la tienda puede hacer esto.', canRequestApproval: false };
    }
    if (rule.denyIf && (await rule.denyIf(c, member))) {
      return { allowed: false, reason: 'Solo el dueño de la tienda puede hacer esto.', canRequestApproval: false };
    }
    if (member.role === 'admin') return { allowed: true };
    if (rule.anyOf.some((p) => member.permissions.includes(p))) return { allowed: true };
    return denied();
  }

  // Sin regla: leer sí, escribir solo el rol admin.
  if (method === 'GET' || member.role === 'admin') return { allowed: true };
  return denied();
}

export async function teamPermissionsMiddleware(c: Context<AppEnv>, next: Next) {
  const member = c.get('teamMember');
  if (!member) return next();
  // Petición que el dueño ya autorizó (routes/approvals.ts): pasa.
  if (c.get('approvedRequestId')) return next();

  const decision = await decideTeamAccess(c, member);
  if (!decision.allowed) {
    return c.json({
      success: false,
      error: decision.reason,
      can_request_approval: decision.canRequestApproval,
    }, 403);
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
