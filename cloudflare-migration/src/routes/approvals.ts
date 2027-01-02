/**
 * Autorizaciones del dueño.
 *
 * Cuando un empleado intenta algo que su rol no le permite pero que se puede
 * autorizar (middleware/team-permissions.ts → can_request_approval), el front le
 * ofrece pedírselo al dueño. Se guarda la petición EXACTA (método, ruta, cuerpo)
 * junto con un resumen que arma el servidor leyendo la base (no el empleado).
 * Si el dueño aprueba, la petición se ejecuta tal cual, a nombre del empleado.
 *
 *   POST /api/approvals               empleado: crea la solicitud
 *   GET  /api/approvals?status=…      dueño: todas · empleado: las suyas
 *   POST /api/approvals/:id/approve   solo dueño: ejecuta la petición
 *   POST /api/approvals/:id/reject    solo dueño
 *   POST /api/approvals/:id/cancel    el empleado que la pidió
 */
import { Hono } from 'hono';
import type { AppEnv, Tenant, TeamMemberContext } from '../types';
import { generateId } from '../utils/db-helpers';
import { sendTelegramMessage } from '../utils/telegram';
import { notifyOwnerByWhatsApp } from '../utils/owner-whatsapp-alerts';
import { isApprovable, toTeamMemberContext } from '../middleware/team-permissions';
import salesRoutes from './sales';
import productsRoutes from './products';
import customersRoutes from './customers';
import cashSessionsRoutes from './cash-sessions';
import offersRoutes from './offers';
import categoriesRoutes from './categories';
import productLossesRoutes from './product-losses';
import suppliersRoutes from './suppliers';
import purchaseOrdersRoutes from './purchase-orders';
import payablesRoutes from './payables';
import creditPaymentsRoutes from './credit-payments';

const app = new Hono<AppEnv>();

const MAX_BODY_CHARS = 20000;
const MAX_AGE_DAYS = 7;

const fmtMoney = (n: unknown) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');

// Tabla de cada recurso, para leer cómo está antes del cambio.
const TABLES: Record<string, { table: string; label: string }> = {
  sales: { table: 'sales', label: 'la venta' },
  products: { table: 'products', label: 'el producto' },
  customers: { table: 'customers', label: 'el cliente' },
  offers: { table: 'offers', label: 'la oferta' },
  categories: { table: 'categories', label: 'la categoría' },
  suppliers: { table: 'suppliers', label: 'el proveedor' },
  'purchase-orders': { table: 'purchase_orders', label: 'la orden de compra' },
  'product-losses': { table: 'product_losses', label: 'la merma' },
};

const FIELD_LABELS: Record<string, string> = {
  sale_price: 'precio', cost_price: 'costo', stock: 'stock', min_stock: 'stock mínimo',
  name: 'nombre', barcode: 'código', current_debt: 'deuda', credit_limit: 'cupo de fiado',
  loyalty_points: 'puntos', phone: 'teléfono', email: 'correo', is_active: 'activo', images: 'fotos',
  description: 'descripción', expiration_date: 'vencimiento', sale_price_2: 'precio de la lista 2',
  online_price: 'precio en la tienda online', price_per_unit: 'precio por unidad suelta',
  sell_by_unit: 'se vende por unidad', units_per_package: 'unidades por paquete',
  unit_name: 'nombre de la unidad', package_name: 'nombre del paquete',
  sold_by_weight: 'se vende por peso', weight_unit: 'unidad de peso', tax_rate: 'impuesto %',
  tax_label: 'nombre del impuesto', factory_reference: 'referencia de fábrica',
  track_inventory: 'controla inventario', address: 'dirección', contact_name: 'contacto',
  start_date: 'desde', end_date: 'hasta', quantity: 'cantidad', reason: 'motivo', amount: 'valor',
  payment_method: 'método de pago', due_date: 'fecha de pago',
  discount_percentage: 'descuento %', notes: 'notas', status: 'estado',
};
// Ids y enlaces: se dice QUÉ cambió, sin mostrar códigos que nadie entiende.
const OPAQUE_FIELDS: Record<string, string> = {
  category_id: 'la categoría', supplier_id: 'el proveedor', customer_id: 'el cliente',
  product_id: 'el producto', images: 'las fotos', image_url: 'las fotos', main_image_index: 'las fotos',
};
const MONEY_FIELDS = new Set(['sale_price_2', 'online_price', 'price_per_unit', 'sale_price', 'cost_price', 'current_debt', 'credit_limit', 'total', 'amount']);

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '(vacío)';
  if (MONEY_FIELDS.has(field)) return fmtMoney(value);
  if (typeof value === 'boolean') return value ? 'sí' : 'no';
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 80);
  return String(value).slice(0, 80);
}

/** Igual a como lo guarda D1 (sí = 1, listas en JSON), para no mostrar cambios que no lo son. */
function comparable(value: unknown): string {
  // Vacío, cero y «no» son lo mismo: un campo sin llenar no es un cambio.
  if (!value || value === '0') return '';
  if (value === true) return '1';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Resumen legible de la petición, armado con datos de la base. */
async function describe(
  env: AppEnv['Bindings'],
  tenantId: string,
  method: string,
  path: string,
  body: any,
): Promise<string> {
  const [, , resource, id, sub] = path.split('/'); // '', 'api', recurso, id, sub
  const meta = TABLES[resource];

  let row: any = null;
  if (meta && id) {
    row = await env.DB.prepare(`SELECT * FROM ${meta.table} WHERE tenant_id = ? AND id = ?`)
      .bind(tenantId, id).first().catch(() => null);
  }
  const rowName = row ? (row.name ?? row.sale_number ?? id) : id;

  // Casos frecuentes, con texto a la medida
  if (resource === 'sales' && method === 'POST' && sub === 'anular' && row) {
    return `Anular la venta ${row.sale_number} de ${fmtMoney(row.total)} (${row.payment_method}). Queda en el historial como anulada y el stock de sus productos vuelve al inventario.`;
  }
  if (resource === 'sales' && method === 'DELETE' && row) {
    return `Eliminar del historial la venta ${row.sale_number} de ${fmtMoney(row.total)} (${row.payment_method}). Si seguía activa, el stock de sus productos vuelve al inventario.`;
  }
  if (resource === 'sales' && method === 'POST' && !id && Array.isArray(body?.items)) {
    const ids = [...new Set(body.items.map((i: any) => String(i.product_id)))];
    const { results } = await env.DB.prepare(
      `SELECT id, name, sale_price FROM products WHERE tenant_id = ? AND id IN (${ids.map(() => '?').join(', ')})`
    ).bind(tenantId, ...ids).all<{ id: string; name: string; sale_price: number }>();
    const byId = new Map(results.map((p) => [p.id, p]));
    const lines = body.items.map((i: any) => {
      const p = byId.get(String(i.product_id));
      const precio = p && Number(i.unit_price) < Number(p.sale_price) - 1
        ? ` (precio normal ${fmtMoney(p.sale_price)})` : '';
      return `${p?.name ?? 'Producto'} × ${i.quantity} a ${fmtMoney(i.unit_price)}${precio}`;
    });
    let customer = '';
    if (body.customer_id) {
      const cu = await env.DB.prepare('SELECT name, current_debt, credit_limit FROM customers WHERE tenant_id = ? AND id = ?')
        .bind(tenantId, body.customer_id).first<{ name: string; current_debt: number; credit_limit: number }>();
      if (cu) {
        customer = body.payment_method === 'credito'
          ? ` Fiado a ${cu.name} (debe ${fmtMoney(cu.current_debt)}, cupo ${fmtMoney(cu.credit_limit)}).`
          : ` Cliente: ${cu.name}.`;
      }
    }
    const desc = Number(body.discount) > 0 ? ` Descuento ${fmtMoney(body.discount)}.` : '';
    return `Venta de ${fmtMoney(body.total)} en ${body.payment_method}: ${lines.join('; ')}.${desc}${customer}`;
  }

  const label = meta?.label ?? resource;
  if (method === 'DELETE') {
    return sub
      ? `Borrar ${sub} de ${label} «${rowName}»`
      : `Borrar ${label} «${rowName}»`;
  }
  if ((method === 'PUT' || method === 'PATCH') && row && body && typeof body === 'object') {
    const changed = Object.keys(body)
      .filter((k) => k !== 'updated_at' && comparable(row[k]) !== comparable(body[k]));
    const changes = [...new Set(changed.map((k) => {
      if (OPAQUE_FIELDS[k]) return `cambia ${OPAQUE_FIELDS[k]}`;
      if (!FIELD_LABELS[k]) return 'otros datos';
      return `${FIELD_LABELS[k]}: ${show(k, typeof body[k] === 'boolean' ? !!row[k] : row[k])} → ${show(k, body[k])}`;
    }))];
    return `Cambiar ${label} «${rowName}»: ${changes.length ? changes.join('; ') : 'sin cambios visibles'}`;
  }
  const fields = body && typeof body === 'object'
    ? Object.entries(body)
        .filter(([k, v]) => FIELD_LABELS[k] && comparable(v) !== '')
        .slice(0, 12).map(([k, v]) => `${FIELD_LABELS[k]}: ${show(k, v)}`).join('; ')
    : '';
  return `${method === 'POST' ? 'Crear/registrar en' : method} ${label}${id ? ` «${rowName}»` : ''}${sub ? ` (${sub})` : ''}${fields ? ` — ${fields}` : ''}`;
}

/** Ejecuta la petición aprobada con las rutas reales, a nombre del empleado. */
async function runApproved(
  c: any,
  request: { id: string; method: string; path: string; body: string | null },
  member: TeamMemberContext,
): Promise<{ ok: boolean; status: number; json: any }> {
  const runner = new Hono<AppEnv>();
  const tenant: Tenant = c.get('tenant');
  runner.use('*', async (rc, next) => {
    rc.set('tenant', tenant);
    rc.set('clerkUserId', c.get('clerkUserId'));
    rc.set('userProfileId', c.get('userProfileId'));
    rc.set('teamMember', member); // queda a nombre de quien lo pidió
    rc.set('approvedRequestId', request.id);
    await next();
  });
  runner.route('/api/sales', salesRoutes);
  runner.route('/api/products', productsRoutes);
  runner.route('/api/customers', customersRoutes);
  runner.route('/api/cash-sessions', cashSessionsRoutes);
  runner.route('/api/offers', offersRoutes);
  runner.route('/api/categories', categoriesRoutes);
  runner.route('/api/product-losses', productLossesRoutes);
  runner.route('/api/suppliers', suppliersRoutes);
  runner.route('/api/purchase-orders', purchaseOrdersRoutes);
  runner.route('/api/payables', payablesRoutes);
  runner.route('/api/credit-payments', creditPaymentsRoutes);

  let executionCtx: unknown;
  try { executionCtx = c.executionCtx; } catch { executionCtx = undefined; }

  const res = await runner.request(
    request.path,
    {
      method: request.method,
      headers: { 'Content-Type': 'application/json' },
      body: request.body ?? undefined,
    },
    c.env,
    executionCtx as any,
  );
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

async function notifyOwner(c: any, tenantId: string, text: string) {
  try {
    const owner = await c.env.DB.prepare(
      'SELECT telegram_chat_id, telegram_enabled FROM user_profiles WHERE id = ?'
    ).bind(tenantId).first();
    if (owner?.telegram_chat_id && owner.telegram_enabled) {
      await sendTelegramMessage(owner.telegram_chat_id, text, c.env.TELEGRAM_BOT_TOKEN);
    }
  } catch (error) {
    console.error('[approvals] No se pudo avisar por Telegram:', error);
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// POST /api/approvals — el empleado pide autorización
app.post('/', async (c) => {
  const member = c.get('teamMember');
  if (!member) {
    return c.json({ success: false, error: 'Solo un empleado pide autorización; el dueño puede hacerlo directamente.' }, 400);
  }
  const tenant: Tenant = c.get('tenant');
  const body = await c.req.json().catch(() => null);
  const method = String(body?.method ?? '').toUpperCase();
  const path = String(body?.path ?? '').split('?')[0];
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';

  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) || !path.startsWith('/api/') || path.includes('..')) {
    return c.json({ success: false, error: 'Solicitud inválida' }, 400);
  }
  if (!isApprovable(method, path)) {
    return c.json({ success: false, error: 'Esto solo lo puede hacer el dueño; no se puede solicitar.' }, 403);
  }
  const requestBody = body?.body === undefined || body?.body === null ? null : JSON.stringify(body.body);
  if (requestBody && requestBody.length > MAX_BODY_CHARS) {
    return c.json({ success: false, error: 'La solicitud es demasiado grande' }, 400);
  }
  if (!reason) {
    return c.json({ success: false, error: 'Escribe el motivo para que el dueño sepa por qué' }, 400);
  }

  const summary = await describe(c.env, tenant.id, method, path, body?.body ?? null);
  const id = generateId('apr');
  const requesterName = member.full_name || member.email;
  await c.env.DB.prepare(
    `INSERT INTO approval_requests (id, tenant_id, team_member_id, requester_name, method, path, body, summary, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).bind(id, tenant.id, member.id, requesterName, method, path, requestBody, summary, reason, new Date().toISOString()).run();

  const appUrl = c.env.APP_URL || 'https://posib.dev';
  await notifyOwner(c, tenant.id,
    `🔐 <b>${escapeHtml(requesterName)}</b> pide tu autorización:\n${escapeHtml(summary)}\n\n` +
    `<b>Motivo:</b> ${escapeHtml(reason)}\n\nApruébala o recházala en ${appUrl}/dashboard/autorizaciones`);

  await notifyOwnerByWhatsApp(c.env, tenant.id, { requester: requesterName, summary, reason });

  return c.json({ success: true, data: { id, summary, status: 'pending' } }, 201);
});

// GET /api/approvals — dueño: todas; empleado: las suyas
app.get('/', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const member = c.get('teamMember');
  const status = c.req.query('status');
  const where = ['tenant_id = ?'];
  const params: unknown[] = [tenant.id];
  if (member) { where.push('team_member_id = ?'); params.push(member.id); }
  if (status) { where.push('status = ?'); params.push(status); }
  const { results } = await c.env.DB.prepare(
    `SELECT id, team_member_id, requester_name, method, path, summary, reason, status, result, created_at, resolved_at
     FROM approval_requests WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 100`
  ).bind(...params).all();
  return c.json({ success: true, data: results });
});

async function loadPending(c: any, id: string) {
  const tenant: Tenant = c.get('tenant');
  return c.env.DB.prepare('SELECT * FROM approval_requests WHERE tenant_id = ? AND id = ?')
    .bind(tenant.id, id).first();
}

// POST /api/approvals/:id/approve — solo el dueño
app.post('/:id/approve', async (c) => {
  if (c.get('teamMember')) {
    return c.json({ success: false, error: 'Solo el dueño de la tienda puede aprobar.' }, 403);
  }
  const tenant: Tenant = c.get('tenant');
  const request = await loadPending(c, c.req.param('id'));
  if (!request) return c.json({ success: false, error: 'Solicitud no encontrada' }, 404);
  if (request.status !== 'pending') {
    return c.json({ success: false, error: 'Esta solicitud ya fue resuelta' }, 409);
  }
  const ageDays = (Date.now() - new Date(request.created_at).getTime()) / 86400000;
  if (ageDays > MAX_AGE_DAYS) {
    return c.json({ success: false, error: `La solicitud tiene más de ${MAX_AGE_DAYS} días; pídele al empleado que la vuelva a hacer.` }, 409);
  }

  const memberRow = await c.env.DB.prepare('SELECT * FROM team_members WHERE id = ? AND owner_id = ?')
    .bind(request.team_member_id, tenant.id).first();
  const member: TeamMemberContext = memberRow
    ? toTeamMemberContext(memberRow)
    : { id: request.team_member_id, role: 'cajero', permissions: [], full_name: request.requester_name, email: '' };

  // Se marca antes de ejecutar para que dos clics no la ejecuten dos veces.
  const claimed = await c.env.DB.prepare(
    `UPDATE approval_requests SET status = 'approved', resolved_at = ? WHERE id = ? AND status = 'pending'`
  ).bind(new Date().toISOString(), request.id).run();
  if (!claimed.meta?.changes) {
    return c.json({ success: false, error: 'Esta solicitud ya fue resuelta' }, 409);
  }

  let outcome: { ok: boolean; status: number; json: any };
  try {
    outcome = await runApproved(c, request, member);
  } catch (error: any) {
    outcome = { ok: false, status: 500, json: { error: error?.message || 'Error al ejecutar' } };
  }

  if (!outcome.ok) {
    const message = outcome.json?.error || `No se pudo hacer (error ${outcome.status})`;
    await c.env.DB.prepare(`UPDATE approval_requests SET status = 'failed', result = ? WHERE id = ?`)
      .bind(String(message).slice(0, 500), request.id).run();
    return c.json({ success: false, error: `Aprobada, pero no se pudo hacer: ${message}` }, 409);
  }

  const resultText = outcome.json?.data?.sale_number ? `Hecho: ${outcome.json.data.sale_number}` : 'Hecho';
  await c.env.DB.prepare('UPDATE approval_requests SET result = ? WHERE id = ?').bind(resultText, request.id).run();
  return c.json({ success: true, data: { id: request.id, status: 'approved', result: resultText } });
});

// POST /api/approvals/:id/reject — solo el dueño
app.post('/:id/reject', async (c) => {
  if (c.get('teamMember')) {
    return c.json({ success: false, error: 'Solo el dueño de la tienda puede rechazar.' }, 403);
  }
  const body = await c.req.json().catch(() => ({}));
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : null;
  const tenant: Tenant = c.get('tenant');
  const res = await c.env.DB.prepare(
    `UPDATE approval_requests SET status = 'rejected', resolved_at = ?, result = ?
     WHERE tenant_id = ? AND id = ? AND status = 'pending'`
  ).bind(new Date().toISOString(), note, tenant.id, c.req.param('id')).run();
  if (!res.meta?.changes) return c.json({ success: false, error: 'Solicitud no encontrada o ya resuelta' }, 404);
  return c.json({ success: true });
});

// POST /api/approvals/:id/cancel — el empleado que la pidió
app.post('/:id/cancel', async (c) => {
  const member = c.get('teamMember');
  const tenant: Tenant = c.get('tenant');
  if (!member) return c.json({ success: false, error: 'Solo quien la pidió la puede cancelar' }, 403);
  const res = await c.env.DB.prepare(
    `UPDATE approval_requests SET status = 'cancelled', resolved_at = ?
     WHERE tenant_id = ? AND id = ? AND team_member_id = ? AND status = 'pending'`
  ).bind(new Date().toISOString(), tenant.id, c.req.param('id'), member.id).run();
  if (!res.meta?.changes) return c.json({ success: false, error: 'Solicitud no encontrada o ya resuelta' }, 404);
  return c.json({ success: true });
});

export default app;
