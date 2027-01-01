/**
 * Customers API Routes
 * Todos los clientes están aislados por tenant automáticamente
 */

import { Hono } from 'hono';
import type { Env, Tenant, APIResponse, AppEnv } from '../types';
import { TenantDB, generateId } from '../utils/db-helpers';
import { hasColumn } from '../utils/table-columns';

const app = new Hono<AppEnv>();

interface Customer {
  id: string;
  tenant_id: string;
  name: string;
  email: string | null; // Opcional (hay clientes sin celular ni correo)
  phone: string | null; // Opcional
  address?: string;
  city?: string;
  id_number?: string;
  loyalty_points: number;
  created_at: string;
  updated_at: string;
}

// GET /api/customers - Get all customers
app.get('/', async (c) => {
  const tenant: Tenant = c.get('tenant');

  try {
    const tenantDB = new TenantDB(c.env.DB, tenant.id);
    const customers = await tenantDB.getAll<Customer>('customers');

    return c.json<APIResponse<Customer[]>>({
      success: true,
      data: customers,
    });
  } catch (error) {
    console.error('Error fetching customers:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to fetch customers',
    }, 500);
  }
});

// GET /api/customers/:id - Get single customer
app.get('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const customerId = c.req.param('id');

  try {
    const tenantDB = new TenantDB(c.env.DB, tenant.id);
    const customer = await tenantDB.getById<Customer>('customers', customerId);

    if (!customer) {
      return c.json<APIResponse>({
        success: false,
        error: 'Customer not found',
      }, 404);
    }

    return c.json<APIResponse<Customer>>({
      success: true,
      data: customer,
    });
  } catch (error) {
    console.error('Error fetching customer:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to fetch customer',
    }, 500);
  }
});

// POST /api/customers - Create new customer
app.post('/', async (c) => {
  const tenant: Tenant = c.get('tenant');

  try {
    const body = await c.req.json();

    // Un empleado puede crear clientes, pero no darles cupo, deuda ni puntos:
    // eso lo decide el dueño (o un empleado con esos permisos).
    const member = c.get('teamMember');
    if (member && member.role !== 'admin' && !c.get('approvedRequestId')) {
      if (!member.permissions.includes('manage_credit_limits') && !member.permissions.includes('manage_customer_credit')) {
        delete body.credit_limit;
      }
      if (!member.permissions.includes('manage_loyalty_points')) delete body.loyalty_points;
      delete body.current_debt;
    }

    // Validar campos obligatorios
    if (!body.name) {
      return c.json<APIResponse>({
        success: false,
        error: 'El nombre es requerido',
      }, 400);
    }

    // Email y teléfono son OPCIONALES: hay clientes (personas mayores) que no
    // tienen ni celular. Si vienen, se valida el formato.
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';

    // Validar formato de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email && !emailRegex.test(email)) {
      return c.json<APIResponse>({
        success: false,
        error: 'El email no tiene un formato válido',
      }, 400);
    }

    // Validar que el teléfono tenga al menos 7 dígitos
    const phoneDigits = phone.replace(/\D/g, '');
    if (phone && phoneDigits.length < 7) {
      return c.json<APIResponse>({
        success: false,
        error: 'El teléfono debe tener al menos 7 dígitos',
      }, 400);
    }

    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    const customerData = {
      id: generateId('cust'),
      name: body.name,
      email: email || null,
      phone: phone || null,
      address: body.address || null,
      city: body.city || null,
      id_number: body.id_number || null,
      loyalty_points: body.loyalty_points || 0,
      // Permiso para recordatorios de fiado por WhatsApp (migración 037).
      ...(whatsappOptInFields(body.whatsapp_opt_in) ?? {}),
      // Permiso para saludos y ofertas por WhatsApp (migración 051).
      ...((await hasColumn(c.env.DB, 'customers', 'whatsapp_promo_opt_in'))
        ? promoOptInFields(body.whatsapp_promo_opt_in) ?? {}
        : {}),
    };

    await tenantDB.insert('customers', customerData);
    const customer = await tenantDB.getById<Customer>('customers', customerData.id);

    return c.json<APIResponse<Customer>>({
      success: true,
      data: customer!,
      message: 'Customer created successfully',
    }, 201);
  } catch (error) {
    console.error('Error creating customer:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to create customer',
    }, 500);
  }
});

/**
 * Campos del permiso de WhatsApp a guardar, o null si no viene en el body.
 * La fecha del permiso la pone el servidor (no el cliente) y solo cambia
 * cuando el permiso pasa de no a sí.
 */
function whatsappOptInFields(
  value: unknown,
  existing?: { whatsapp_opt_in?: number | null }
): { whatsapp_opt_in: number; whatsapp_opt_in_at?: string | null } | null {
  if (value === undefined || value === null) return null;
  const on = value === true || value === 1 || value === '1';
  if (!on) return { whatsapp_opt_in: 0, whatsapp_opt_in_at: null };
  if (existing?.whatsapp_opt_in === 1) return { whatsapp_opt_in: 1 };
  return { whatsapp_opt_in: 1, whatsapp_opt_in_at: new Date().toISOString() };
}

/**
 * Permiso para saludos y ofertas por WhatsApp (p. ej. "te extrañamos"), o null
 * si no viene en el body. Fechas del servidor: cuándo dijo que sí y, si lo
 * quita, cuándo pidió la baja (constancia para la ley de datos personales).
 */
function promoOptInFields(
  value: unknown,
  existing?: { whatsapp_promo_opt_in?: number | null }
): Record<string, number | string | null> | null {
  if (value === undefined || value === null) return null;
  const on = value === true || value === 1 || value === '1';
  const now = new Date().toISOString();
  if (!on) {
    if (existing?.whatsapp_promo_opt_in === 1) return { whatsapp_promo_opt_in: 0, whatsapp_promo_opt_out_at: now };
    return { whatsapp_promo_opt_in: 0 };
  }
  if (existing?.whatsapp_promo_opt_in === 1) return { whatsapp_promo_opt_in: 1 };
  return { whatsapp_promo_opt_in: 1, whatsapp_promo_opt_in_at: now, whatsapp_promo_opt_out_at: null };
}

// PUT /api/customers/:id - Update customer
app.put('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const customerId = c.req.param('id');

  try {
    const body = await c.req.json();
    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    const existing = await tenantDB.getById('customers', customerId);
    if (!existing) {
      return c.json<APIResponse>({
        success: false,
        error: 'Customer not found',
      }, 404);
    }

    const {
      whatsapp_opt_in,
      whatsapp_opt_in_at: _ignored,
      whatsapp_promo_opt_in,
      whatsapp_promo_opt_in_at: _ignoredPromoAt,
      whatsapp_promo_opt_out_at: _ignoredPromoOut,
      ...rest
    } = body ?? {};
    const promo = (await hasColumn(c.env.DB, 'customers', 'whatsapp_promo_opt_in'))
      ? promoOptInFields(whatsapp_promo_opt_in, existing as any)
      : null;
    const update = {
      ...rest,
      ...(whatsappOptInFields(whatsapp_opt_in, existing as any) ?? {}),
      ...(promo ?? {}),
    };
    await tenantDB.update('customers', customerId, update);
    const customer = await tenantDB.getById<Customer>('customers', customerId);

    return c.json<APIResponse<Customer>>({
      success: true,
      data: customer!,
      message: 'Customer updated successfully',
    });
  } catch (error) {
    console.error('Error updating customer:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to update customer',
    }, 500);
  }
});

// DELETE /api/customers/:id - Delete customer
/** Ventas y abonos de un cliente (para no borrar historial ni fiados). */
async function customerHistory(db: D1Database, tenantId: string, customerId: string) {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM sales WHERE tenant_id = ?1 AND customer_id = ?2) AS sales,
         (SELECT COUNT(*) FROM credit_payments WHERE tenant_id = ?1 AND customer_id = ?2) AS payments`
    )
    .bind(tenantId, customerId)
    .first<{ sales: number; payments: number }>();
  return { sales: Number(row?.sales ?? 0), payments: Number(row?.payments ?? 0) };
}

// DELETE /api/customers/:id - Borra un cliente SIN historial.
// Con ventas o abonos se responde 409: borrarlo dejaría ventas sin cliente y
// fiados sin dueño. Para un cliente repetido se usa POST /:id/merge.
app.delete('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const customerId = c.req.param('id');

  try {
    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    const existing = await tenantDB.getById('customers', customerId);
    if (!existing) {
      return c.json<APIResponse>({
        success: false,
        error: 'Customer not found',
      }, 404);
    }

    const history = await customerHistory(c.env.DB, tenant.id, customerId);
    if (history.sales > 0 || history.payments > 0) {
      return c.json<APIResponse>({
        success: false,
        error: `Este cliente tiene ${history.sales} ${history.sales === 1 ? 'venta' : 'ventas'}${history.payments > 0 ? ` y ${history.payments} ${history.payments === 1 ? 'abono' : 'abonos'}` : ''}. Para no perder ese historial, únelo con el otro cliente en vez de eliminarlo.`,
        data: history,
      }, 409);
    }

    await tenantDB.delete('customers', customerId);

    return c.json<APIResponse>({
      success: true,
      message: 'Customer deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting customer:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to delete customer',
    }, 500);
  }
});

// POST /api/customers/:id/merge  { into: string }
// Une un cliente repetido (:id) con otro (into): le pasa sus ventas, abonos y
// carritos, le suma la deuda y los puntos, completa los datos que le falten y
// borra el repetido. Todo en un solo batch de D1 (o se hace todo o nada).
app.post('/:id/merge', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const sourceId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as { into?: unknown };
  const targetId = typeof body.into === 'string' ? body.into : '';

  if (!targetId || targetId === sourceId) {
    return c.json<APIResponse>({ success: false, error: 'Elige otro cliente para unir' }, 400);
  }

  try {
    const db = c.env.DB;
    const tenantDB = new TenantDB(db, tenant.id);
    const [source, target] = await Promise.all([
      tenantDB.getById<Record<string, unknown>>('customers', sourceId),
      tenantDB.getById<Record<string, unknown>>('customers', targetId),
    ]);
    if (!source || !target) {
      return c.json<APIResponse>({ success: false, error: 'Cliente no encontrado' }, 404);
    }

    const now = new Date().toISOString();
    await db.batch([
      db.prepare('UPDATE sales SET customer_id = ?1 WHERE tenant_id = ?2 AND customer_id = ?3').bind(targetId, tenant.id, sourceId),
      db.prepare('UPDATE credit_payments SET customer_id = ?1 WHERE tenant_id = ?2 AND customer_id = ?3').bind(targetId, tenant.id, sourceId),
      db.prepare('UPDATE shopping_carts SET customer_id = ?1 WHERE tenant_id = ?2 AND customer_id = ?3').bind(targetId, tenant.id, sourceId),
      db
        .prepare(
          `UPDATE customers SET
             current_debt = COALESCE(current_debt, 0) + ?1,
             loyalty_points = COALESCE(loyalty_points, 0) + ?2,
             credit_limit = MAX(COALESCE(credit_limit, 0), ?3),
             phone = COALESCE(NULLIF(phone, ''), ?4),
             email = COALESCE(NULLIF(email, ''), ?5),
             address = COALESCE(NULLIF(address, ''), ?6),
             city = COALESCE(NULLIF(city, ''), ?7),
             id_number = COALESCE(NULLIF(id_number, ''), ?8),
             updated_at = ?9
           WHERE id = ?10 AND tenant_id = ?11`
        )
        .bind(
          Number(source.current_debt) || 0,
          Number(source.loyalty_points) || 0,
          Number(source.credit_limit) || 0,
          (source.phone as string) || null,
          (source.email as string) || null,
          (source.address as string) || null,
          (source.city as string) || null,
          (source.id_number as string) || null,
          now,
          targetId,
          tenant.id
        ),
      db.prepare('DELETE FROM customers WHERE id = ?1 AND tenant_id = ?2').bind(sourceId, tenant.id),
    ]);

    const merged = await tenantDB.getById('customers', targetId);
    return c.json<APIResponse>({ success: true, data: merged });
  } catch (error) {
    console.error('Error merging customers:', error);
    return c.json<APIResponse>({ success: false, error: 'No se pudieron unir los clientes' }, 500);
  }
});

export default app;
