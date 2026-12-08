/**
 * Cuentas por pagar (migración 040): lo que la tienda le debe a sus proveedores.
 *
 * GET    /api/payables?status=open|paid   -> { bills, summary }
 * GET    /api/payables/:id                -> cuenta + abonos
 * POST   /api/payables                    -> { supplier_id? | supplier_name, total, due_date? | credit_days?, invoice_number?, description?, issue_date? }
 * PUT    /api/payables/:id                -> { total?, due_date?, invoice_number?, description? }
 * POST   /api/payables/invoice            -> factura por foto: inventario + compra + cuenta (si quedó debiendo)
 * POST   /api/payables/:id/payments       -> { amount, payment_method, notes?, from_cash? }
 * DELETE /api/payables/:id/payments/:pid  -> borra un abono (solo el dueño)
 * DELETE /api/payables/:id                -> borra una cuenta sin abonos (solo el dueño)
 *
 * El saldo pagado (amount_paid) siempre se recalcula sumando los abonos, en el
 * mismo batch, para que nunca se desfase. Un abono en efectivo puede salir de
 * la caja abierta: se registra como "salida" del turno y el cuadre lo descuenta.
 */

import { Hono } from 'hono';
import type { AppEnv, APIResponse } from '../types';
import { generateId } from '../utils/db-helpers';
import { parseAmount } from './cash-sessions';

const app = new Hono<AppEnv>();

const PAYMENT_METHODS = ['efectivo', 'nequi', 'transferencia', 'otro'] as const;
type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** Tolerancia de redondeo en pesos. */
const EPS = 0.5;

export interface SupplierBill {
  id: string;
  supplier_id: string | null;
  supplier_name: string;
  purchase_order_id: string | null;
  invoice_number: string | null;
  description: string | null;
  total: number;
  amount_paid: number;
  issue_date: string;
  due_date: string | null;
  status: 'pendiente' | 'parcial' | 'pagada';
  created_at: string;
  updated_at: string;
  /** Calculados: saldo y días hasta el vencimiento (negativo = vencida). */
  pending?: number;
  days_until_due?: number | null;
}

export interface SupplierBillPayment {
  id: string;
  bill_id: string;
  amount: number;
  payment_method: PaymentMethod;
  notes: string | null;
  cash_movement_id: string | null;
  created_by_name: string | null;
  created_at: string;
}

interface Access {
  canView: boolean;
  canManage: boolean;
  isOwner: boolean;
  name: string | null;
}

async function access(db: D1Database, tenantId: string, clerkUserId: string | undefined): Promise<Access> {
  const none: Access = { canView: false, canManage: false, isOwner: false, name: null };
  if (!clerkUserId || clerkUserId === 'internal-webhook') return none;

  const owner = await db
    // SELECT *: clerk_user_id_test (cuenta de prueba en dev) no está en el esquema base.
    .prepare('SELECT * FROM user_profiles WHERE id = ?')
    .bind(tenantId)
    .first<{ clerk_user_id: string; clerk_user_id_test?: string | null; full_name?: string | null; email?: string }>();
  if (owner && (owner.clerk_user_id === clerkUserId || owner.clerk_user_id_test === clerkUserId)) {
    return { canView: true, canManage: true, isOwner: true, name: owner.full_name || owner.email || 'Dueño' };
  }

  const member = await db
    .prepare(
      `SELECT permissions, full_name, email FROM team_members
       WHERE owner_id = ? AND clerk_user_id = ? AND status = 'active' AND invitation_status = 'accepted'`
    )
    .bind(tenantId, clerkUserId)
    .first<{ permissions: string; full_name: string | null; email: string }>();
  if (!member) return none;

  let perms: string[] = [];
  try {
    perms = JSON.parse(member.permissions || '[]');
  } catch {
    perms = [];
  }
  const canManage = perms.includes('manage_purchase_orders');
  return {
    canView: canManage || perms.includes('view_suppliers'),
    canManage,
    isOwner: false,
    name: member.full_name || member.email,
  };
}

/** Fecha de hoy en Colombia (UTC-5) como 'YYYY-MM-DD'. */
export function colombiaToday(now = Date.now()): string {
  return new Date(now - 5 * 60 * 60 * 1000).toISOString().split('T')[0];
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

/** Días desde `today` hasta `due` (negativo si ya pasó). */
export function daysBetween(today: string, due: string): number {
  return Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

const cleanText = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t || null;
};

function withComputed(bill: SupplierBill, today: string): SupplierBill {
  const pending = Math.max(0, Math.round((bill.total - bill.amount_paid) * 100) / 100);
  return {
    ...bill,
    pending,
    days_until_due: bill.due_date && bill.status !== 'pagada' ? daysBetween(today, bill.due_date) : null,
  };
}

export interface PayablesSummary {
  total_pending: number;
  open_count: number;
  overdue_total: number;
  overdue_count: number;
  due_soon_total: number; // vence hoy o en los próximos 7 días
  due_soon_count: number;
  by_supplier: { supplier_name: string; pending: number; count: number }[];
}

export function summarize(open: SupplierBill[]): PayablesSummary {
  const s: PayablesSummary = {
    total_pending: 0,
    open_count: open.length,
    overdue_total: 0,
    overdue_count: 0,
    due_soon_total: 0,
    due_soon_count: 0,
    by_supplier: [],
  };
  const bySupplier = new Map<string, { supplier_name: string; pending: number; count: number }>();
  for (const b of open) {
    const pending = b.pending ?? 0;
    s.total_pending += pending;
    if (b.days_until_due != null && b.days_until_due < 0) {
      s.overdue_total += pending;
      s.overdue_count += 1;
    } else if (b.days_until_due != null && b.days_until_due <= 7) {
      s.due_soon_total += pending;
      s.due_soon_count += 1;
    }
    const key = (b.supplier_id || b.supplier_name).toLowerCase();
    const row = bySupplier.get(key) || { supplier_name: b.supplier_name, pending: 0, count: 0 };
    row.pending += pending;
    row.count += 1;
    bySupplier.set(key, row);
  }
  s.by_supplier = [...bySupplier.values()].sort((a, b) => b.pending - a.pending);
  return s;
}

/**
 * Proveedor de una cuenta o factura: uno guardado (supplier_id) o un nombre
 * escrito, que se busca sin importar mayúsculas y, si no existe, se crea.
 * La creación se devuelve como sentencia para meterla en el mismo batch.
 */
async function resolveSupplier(
  db: D1Database,
  tenantId: string,
  body: Record<string, unknown>,
): Promise<
  | { ok: true; id: string; name: string; insert: D1PreparedStatement | null }
  | { ok: false; status: 400 | 404; error: string }
> {
  if (typeof body.supplier_id === 'string' && body.supplier_id) {
    const sup = await db
      .prepare('SELECT id, name FROM suppliers WHERE id = ? AND tenant_id = ?')
      .bind(body.supplier_id, tenantId)
      .first<{ id: string; name: string }>();
    if (!sup) return { ok: false, status: 404, error: 'Proveedor no encontrado' };
    return { ok: true, id: sup.id, name: sup.name, insert: null };
  }
  const name = cleanText(body.supplier_name, 120);
  if (!name) return { ok: false, status: 400, error: 'Escribe el nombre del proveedor' };
  const sup = await db
    .prepare('SELECT id, name FROM suppliers WHERE tenant_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1')
    .bind(tenantId, name)
    .first<{ id: string; name: string }>();
  if (sup) return { ok: true, id: sup.id, name: sup.name, insert: null };
  const id = generateId('sup');
  const now = new Date().toISOString();
  return {
    ok: true,
    id,
    name,
    insert: db
      .prepare('INSERT INTO suppliers (id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, tenantId, name, now, now),
  };
}

/** Fecha de pago: due_date explícita, o issueDate + credit_days. */
function resolveDueDate(
  body: Record<string, unknown>,
  issueDate: string,
): { ok: true; due: string | null } | { ok: false; error: string } {
  if (isDate(body.due_date)) return { ok: true, due: body.due_date };
  if (body.credit_days === undefined || body.credit_days === null || body.credit_days === '') return { ok: true, due: null };
  const days = Math.round(Number(body.credit_days));
  if (!Number.isFinite(days) || days < 0 || days > 365) {
    return { ok: false, error: 'Los días de plazo deben estar entre 0 y 365' };
  }
  return { ok: true, due: addDays(issueDate, days) };
}

const forbidden = (c: { json: (b: APIResponse<null>, s: 403) => Response }) =>
  c.json({ success: false, error: 'No tienes permiso para ver las cuentas por pagar', data: null }, 403);

// GET /api/payables
app.get('/', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canView) return forbidden(c);

    const today = colombiaToday();
    const paid = c.req.query('status') === 'paid';

    const open = await c.env.DB
      .prepare(
        `SELECT * FROM supplier_bills WHERE tenant_id = ? AND status != 'pagada'
         ORDER BY (due_date IS NULL), due_date ASC, created_at ASC`
      )
      .bind(tenant.id)
      .all<SupplierBill>();
    const openBills = (open.results || []).map((b) => withComputed(b, today));

    let bills = openBills;
    if (paid) {
      const res = await c.env.DB
        .prepare(
          `SELECT * FROM supplier_bills WHERE tenant_id = ? AND status = 'pagada'
           ORDER BY updated_at DESC LIMIT 200`
        )
        .bind(tenant.id)
        .all<SupplierBill>();
      bills = (res.results || []).map((b) => withComputed(b, today));
    }

    return c.json<APIResponse<{ bills: SupplierBill[]; summary: PayablesSummary }>>({
      success: true,
      data: { bills, summary: summarize(openBills) },
    });
  } catch (error) {
    console.error('[payables] Error listando:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudieron cargar las cuentas por pagar', data: null }, 500);
  }
});

// GET /api/payables/:id
app.get('/:id', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canView) return forbidden(c);

    const bill = await c.env.DB
      .prepare('SELECT * FROM supplier_bills WHERE id = ? AND tenant_id = ?')
      .bind(c.req.param('id'), tenant.id)
      .first<SupplierBill>();
    if (!bill) return c.json<APIResponse<null>>({ success: false, error: 'Cuenta no encontrada', data: null }, 404);

    const payments = await c.env.DB
      .prepare(
        `SELECT id, bill_id, amount, payment_method, notes, cash_movement_id, created_by_name, created_at
         FROM supplier_bill_payments WHERE tenant_id = ? AND bill_id = ? ORDER BY created_at DESC`
      )
      .bind(tenant.id, bill.id)
      .all<SupplierBillPayment>();

    return c.json<APIResponse<SupplierBill & { payments: SupplierBillPayment[] }>>({
      success: true,
      data: { ...withComputed(bill, colombiaToday()), payments: payments.results || [] },
    });
  } catch (error) {
    console.error('[payables] Error leyendo la cuenta:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo cargar la cuenta', data: null }, 500);
  }
});

// POST /api/payables
app.post('/', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canManage) {
      return c.json<APIResponse<null>>({ success: false, error: 'No tienes permiso para registrar cuentas por pagar', data: null }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const total = parseAmount(body.total);
    if (total === null || total <= 0) {
      return c.json<APIResponse<null>>({ success: false, error: 'Escribe cuánto le debes (mayor a 0)', data: null }, 400);
    }

    const today = colombiaToday();
    const issueDate = isDate(body.issue_date) ? body.issue_date : today;
    const due = resolveDueDate(body, issueDate);
    if (!due.ok) return c.json<APIResponse<null>>({ success: false, error: due.error, data: null }, 400);
    const dueDate = due.due;

    // Proveedor: uno guardado, o un nombre escrito (se busca o se crea).
    const supplier = await resolveSupplier(c.env.DB, tenant.id, body);
    if (!supplier.ok) {
      const error = supplier.status === 400 ? 'Escribe a qué proveedor le debes' : supplier.error;
      return c.json<APIResponse<null>>({ success: false, error, data: null }, supplier.status);
    }
    if (supplier.insert) await supplier.insert.run();
    const supplierId = supplier.id;
    const supplierName = supplier.name;

    const now = new Date().toISOString();
    const bill: SupplierBill = {
      id: generateId('bill'),
      supplier_id: supplierId,
      supplier_name: supplierName,
      purchase_order_id: typeof body.purchase_order_id === 'string' ? body.purchase_order_id : null,
      invoice_number: cleanText(body.invoice_number, 60),
      description: cleanText(body.description, 300),
      total,
      amount_paid: 0,
      issue_date: issueDate,
      due_date: dueDate,
      status: 'pendiente',
      created_at: now,
      updated_at: now,
    };
    await c.env.DB
      .prepare(
        `INSERT INTO supplier_bills (id, tenant_id, supplier_id, supplier_name, purchase_order_id, invoice_number,
           description, total, amount_paid, issue_date, due_date, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pendiente', ?, ?, ?)`
      )
      .bind(
        bill.id, tenant.id, bill.supplier_id, bill.supplier_name, bill.purchase_order_id, bill.invoice_number,
        bill.description, bill.total, bill.issue_date, bill.due_date, c.get('clerkUserId') ?? null, now, now
      )
      .run();

    return c.json<APIResponse<SupplierBill>>({ success: true, data: withComputed(bill, today) }, 201);
  } catch (error) {
    console.error('[payables] Error creando la cuenta:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo guardar la cuenta', data: null }, 500);
  }
});

// PUT /api/payables/:id
app.put('/:id', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canManage) {
      return c.json<APIResponse<null>>({ success: false, error: 'No tienes permiso para editar cuentas por pagar', data: null }, 403);
    }
    const bill = await c.env.DB
      .prepare('SELECT * FROM supplier_bills WHERE id = ? AND tenant_id = ?')
      .bind(c.req.param('id'), tenant.id)
      .first<SupplierBill>();
    if (!bill) return c.json<APIResponse<null>>({ success: false, error: 'Cuenta no encontrada', data: null }, 404);

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    let total = bill.total;
    if (body.total !== undefined) {
      const t = parseAmount(body.total);
      if (t === null || t <= 0) {
        return c.json<APIResponse<null>>({ success: false, error: 'El valor debe ser mayor a 0', data: null }, 400);
      }
      if (t < bill.amount_paid - EPS) {
        return c.json<APIResponse<null>>({ success: false, error: 'El valor no puede ser menor a lo que ya abonaste', data: null }, 400);
      }
      total = t;
    }
    const dueDate =
      body.due_date === null || body.due_date === '' ? null : isDate(body.due_date) ? body.due_date : bill.due_date;
    const invoiceNumber = body.invoice_number !== undefined ? cleanText(body.invoice_number, 60) : bill.invoice_number;
    const description = body.description !== undefined ? cleanText(body.description, 300) : bill.description;
    const status = bill.amount_paid >= total - EPS ? 'pagada' : bill.amount_paid > 0 ? 'parcial' : 'pendiente';
    const now = new Date().toISOString();

    await c.env.DB
      .prepare(
        `UPDATE supplier_bills SET total = ?, due_date = ?, invoice_number = ?, description = ?, status = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(total, dueDate, invoiceNumber, description, status, now, bill.id, tenant.id)
      .run();

    const updated = { ...bill, total, due_date: dueDate, invoice_number: invoiceNumber, description, status, updated_at: now } as SupplierBill;
    return c.json<APIResponse<SupplierBill>>({ success: true, data: withComputed(updated, colombiaToday()) });
  } catch (error) {
    console.error('[payables] Error editando la cuenta:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo editar la cuenta', data: null }, 500);
  }
});

const recomputeBill = (db: D1Database, tenantId: string, billId: string, now: string) =>
  db
    .prepare(
      `UPDATE supplier_bills SET
         amount_paid = (SELECT COALESCE(SUM(amount), 0) FROM supplier_bill_payments WHERE tenant_id = ?1 AND bill_id = ?2),
         status = CASE
           WHEN (SELECT COALESCE(SUM(amount), 0) FROM supplier_bill_payments WHERE tenant_id = ?1 AND bill_id = ?2) >= total - ${EPS} THEN 'pagada'
           WHEN (SELECT COALESCE(SUM(amount), 0) FROM supplier_bill_payments WHERE tenant_id = ?1 AND bill_id = ?2) > 0 THEN 'parcial'
           ELSE 'pendiente'
         END,
         updated_at = ?3
       WHERE id = ?2 AND tenant_id = ?1`
    )
    .bind(tenantId, billId, now);

// POST /api/payables/:id/payments
app.post('/:id/payments', async (c) => {
  const tenant = c.get('tenant');
  const billId = c.req.param('id');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canManage) {
      return c.json<APIResponse<null>>({ success: false, error: 'No tienes permiso para registrar pagos a proveedores', data: null }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const amount = parseAmount(body.amount);
    if (amount === null || amount <= 0) {
      return c.json<APIResponse<null>>({ success: false, error: 'Escribe cuánto pagaste (mayor a 0)', data: null }, 400);
    }
    const method = PAYMENT_METHODS.includes(body.payment_method as PaymentMethod)
      ? (body.payment_method as PaymentMethod)
      : null;
    if (!method) return c.json<APIResponse<null>>({ success: false, error: 'Elige cómo pagaste', data: null }, 400);

    const bill = await c.env.DB
      .prepare('SELECT * FROM supplier_bills WHERE id = ? AND tenant_id = ?')
      .bind(billId, tenant.id)
      .first<SupplierBill>();
    if (!bill) return c.json<APIResponse<null>>({ success: false, error: 'Cuenta no encontrada', data: null }, 404);
    const pending = bill.total - bill.amount_paid;
    if (amount > pending + EPS) {
      return c.json<APIResponse<null>>({
        success: false,
        error: `El pago es mayor a lo que debes (${Math.round(pending).toLocaleString('es-CO')})`,
        data: null,
      }, 400);
    }

    // ¿Sale de la caja? Solo en efectivo y si hay un turno abierto.
    let sessionId: string | null = null;
    if (body.from_cash === true && method === 'efectivo') {
      const session = await c.env.DB
        .prepare(`SELECT id FROM cash_sessions WHERE tenant_id = ? AND status = 'open' LIMIT 1`)
        .bind(tenant.id)
        .first<{ id: string }>();
      sessionId = session?.id ?? null;
    }

    const now = new Date().toISOString();
    const paymentId = generateId('bpay');
    const movementId = sessionId ? generateId('mov') : null;
    const clerkUserId = c.get('clerkUserId') ?? null;

    const statements = [
      // Solo entra si el saldo todavía alcanza (dos pagos al tiempo no dejan saldo negativo).
      c.env.DB
        .prepare(
          `INSERT INTO supplier_bill_payments (id, tenant_id, bill_id, amount, payment_method, notes, cash_movement_id,
             created_by, created_by_name, created_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE EXISTS (SELECT 1 FROM supplier_bills WHERE id = ? AND tenant_id = ? AND total - amount_paid >= ? - ${EPS})`
        )
        .bind(
          paymentId, tenant.id, billId, amount, method, cleanText(body.notes, 200), movementId,
          clerkUserId, who.name, now, billId, tenant.id, amount
        ),
      recomputeBill(c.env.DB, tenant.id, billId, now),
    ];
    if (sessionId && movementId) {
      statements.push(
        c.env.DB
          .prepare(
            `INSERT INTO cash_movements (id, tenant_id, session_id, kind, amount, reason, created_by, created_by_name, created_at)
             SELECT ?, ?, ?, 'salida', ?, ?, ?, ?, ?
             WHERE EXISTS (SELECT 1 FROM supplier_bill_payments WHERE id = ? AND tenant_id = ?)
               AND EXISTS (SELECT 1 FROM cash_sessions WHERE id = ? AND tenant_id = ? AND status = 'open')`
          )
          .bind(
            movementId, tenant.id, sessionId, amount, `Pago a proveedor: ${bill.supplier_name}`.slice(0, 120),
            clerkUserId ?? 'desconocido', who.name, now, paymentId, tenant.id, sessionId, tenant.id
          )
      );
    }
    const results = await c.env.DB.batch(statements);
    if (!results[0].meta.changes) {
      return c.json<APIResponse<null>>({ success: false, error: 'El saldo cambió; vuelve a cargar la cuenta', data: null }, 409);
    }
    const fromCash = Boolean(sessionId && results[2]?.meta.changes);

    const updated = await c.env.DB
      .prepare('SELECT * FROM supplier_bills WHERE id = ? AND tenant_id = ?')
      .bind(billId, tenant.id)
      .first<SupplierBill>();

    return c.json<APIResponse<{ bill: SupplierBill; from_cash: boolean; cash_open: boolean }>>({
      success: true,
      data: {
        bill: withComputed(updated!, colombiaToday()),
        from_cash: fromCash,
        // Pidió sacarlo de la caja pero no había un turno abierto.
        cash_open: body.from_cash === true && method === 'efectivo' ? Boolean(sessionId) : true,
      },
    }, 201);
  } catch (error) {
    console.error('[payables] Error registrando el pago:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo registrar el pago', data: null }, 500);
  }
});

// DELETE /api/payables/:id/payments/:paymentId — solo el dueño (un pago borrado
// sube la deuda y, si salió de la caja, devuelve el efectivo al cuadre).
app.delete('/:id/payments/:paymentId', async (c) => {
  const tenant = c.get('tenant');
  const billId = c.req.param('id');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.isOwner) {
      return c.json<APIResponse<null>>({ success: false, error: 'Solo el dueño puede borrar un pago', data: null }, 403);
    }
    const payment = await c.env.DB
      .prepare('SELECT id, cash_movement_id FROM supplier_bill_payments WHERE id = ? AND bill_id = ? AND tenant_id = ?')
      .bind(c.req.param('paymentId'), billId, tenant.id)
      .first<{ id: string; cash_movement_id: string | null }>();
    if (!payment) return c.json<APIResponse<null>>({ success: false, error: 'Pago no encontrado', data: null }, 404);

    const now = new Date().toISOString();
    const statements = [
      c.env.DB.prepare('DELETE FROM supplier_bill_payments WHERE id = ? AND tenant_id = ?').bind(payment.id, tenant.id),
      recomputeBill(c.env.DB, tenant.id, billId, now),
    ];
    if (payment.cash_movement_id) {
      // Solo si ese turno sigue abierto: una caja cerrada ya quedó cuadrada.
      statements.push(
        c.env.DB
          .prepare(
            `DELETE FROM cash_movements WHERE id = ? AND tenant_id = ?
               AND session_id IN (SELECT id FROM cash_sessions WHERE tenant_id = ? AND status = 'open')`
          )
          .bind(payment.cash_movement_id, tenant.id, tenant.id)
      );
    }
    await c.env.DB.batch(statements);
    return c.json<APIResponse<null>>({ success: true, data: null });
  } catch (error) {
    console.error('[payables] Error borrando el pago:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo borrar el pago', data: null }, 500);
  }
});

// DELETE /api/payables/:id — solo el dueño y solo si no tiene pagos.
app.delete('/:id', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.isOwner) {
      return c.json<APIResponse<null>>({ success: false, error: 'Solo el dueño puede borrar una cuenta', data: null }, 403);
    }
    const res = await c.env.DB
      .prepare(
        `DELETE FROM supplier_bills WHERE id = ? AND tenant_id = ?
           AND NOT EXISTS (SELECT 1 FROM supplier_bill_payments WHERE bill_id = ? AND tenant_id = ?)`
      )
      .bind(c.req.param('id'), tenant.id, c.req.param('id'), tenant.id)
      .run();
    if (!res.meta.changes) {
      const exists = await c.env.DB
        .prepare('SELECT 1 FROM supplier_bills WHERE id = ? AND tenant_id = ?')
        .bind(c.req.param('id'), tenant.id)
        .first();
      return exists
        ? c.json<APIResponse<null>>({ success: false, error: 'Esta cuenta tiene pagos. Bórralos primero.', data: null }, 409)
        : c.json<APIResponse<null>>({ success: false, error: 'Cuenta no encontrada', data: null }, 404);
    }
    return c.json<APIResponse<null>>({ success: true, data: null });
  } catch (error) {
    console.error('[payables] Error borrando la cuenta:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo borrar la cuenta', data: null }, 500);
  }
});

const MAX_INVOICE_ITEMS = 200;

interface InvoiceItemInput {
  product_id?: unknown;
  name?: unknown;
  barcode?: unknown;
  quantity?: unknown;
  unit_cost?: unknown;
  sale_price?: unknown;
}

// POST /api/payables/invoice — factura de proveedor (subida por foto) en una
// sola operación: suma stock y costo a los productos que ya existen, crea los
// nuevos, registra la compra (recibida) y, si quedó debiendo, la cuenta por
// pagar ligada a esa compra. Todo va en un batch: se guarda todo o nada.
//
// Body: { supplier_id? | supplier_name, invoice_number?, issue_date?, invoice_total?,
//         items: [{ product_id?, name, barcode?, quantity, unit_cost, sale_price? }],
//         paid: boolean, from_cash?: boolean, credit_days? | due_date?, allow_duplicate?: boolean }
app.post('/invoice', async (c) => {
  const tenant = c.get('tenant');
  try {
    const who = await access(c.env.DB, tenant.id, c.get('clerkUserId'));
    if (!who.canManage) {
      return c.json<APIResponse<null>>({ success: false, error: 'No tienes permiso para registrar compras', data: null }, 403);
    }
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const fail = (error: string, status: 400 | 404 | 409 = 400) =>
      c.json<APIResponse<null>>({ success: false, error, data: null }, status);

    // --- Productos ---
    const rawItems = Array.isArray(body.items) ? (body.items as InvoiceItemInput[]) : [];
    if (rawItems.length === 0) return fail('La factura no tiene productos');
    if (rawItems.length > MAX_INVOICE_ITEMS) return fail(`Máximo ${MAX_INVOICE_ITEMS} productos por factura`);

    const items = rawItems.map((it) => ({
      product_id: typeof it.product_id === 'string' && it.product_id ? it.product_id : null,
      name: cleanText(it.name, 200),
      barcode: cleanText(it.barcode, 60),
      // Cantidad con decimales (kilos, libras); costo y venta en pesos enteros.
      quantity: Math.round(Number(it.quantity) * 1000) / 1000,
      unit_cost: Math.round(Number(it.unit_cost)),
      sale_price: Math.round(Number(it.sale_price)),
    }));
    for (const it of items) {
      if (!it.name) return fail('Hay un producto sin nombre');
      if (!Number.isFinite(it.quantity) || it.quantity <= 0) return fail(`Revisa la cantidad de "${it.name}"`);
      if (!Number.isFinite(it.unit_cost) || it.unit_cost < 0) return fail(`Revisa el costo de "${it.name}"`);
      if (!it.product_id && (!Number.isFinite(it.sale_price) || it.sale_price < 0)) {
        return fail(`Revisa el precio de venta de "${it.name}"`);
      }
    }

    // Los productos existentes deben ser de esta tienda (de a 90 por los límites de D1).
    const existingIds = [...new Set(items.map((i) => i.product_id).filter((id): id is string => Boolean(id)))];
    const found = new Set<string>();
    for (let i = 0; i < existingIds.length; i += 90) {
      const chunk = existingIds.slice(i, i + 90);
      const res = await c.env.DB
        .prepare(`SELECT id FROM products WHERE tenant_id = ? AND id IN (${chunk.map(() => '?').join(',')})`)
        .bind(tenant.id, ...chunk)
        .all<{ id: string }>();
      for (const r of res.results || []) found.add(r.id);
    }
    const missing = items.find((i) => i.product_id && !found.has(i.product_id));
    if (missing) return fail(`El producto "${missing.name}" ya no existe; vuelve a cargar la factura`, 404);

    // --- Proveedor, fechas y factura repetida ---
    const supplier = await resolveSupplier(c.env.DB, tenant.id, body);
    if (!supplier.ok) return fail(supplier.error, supplier.status);

    const today = colombiaToday();
    const issueDate = isDate(body.issue_date) ? body.issue_date : today;
    const paid = body.paid === true;
    let dueDate: string | null = null;
    if (!paid) {
      const due = resolveDueDate(body, issueDate);
      if (!due.ok) return fail(due.error);
      dueDate = due.due;
    }

    const invoiceNumber = cleanText(body.invoice_number, 60);
    if (invoiceNumber && !supplier.insert && body.allow_duplicate !== true) {
      const dup = await c.env.DB
        .prepare(
          `SELECT order_date FROM purchase_orders
           WHERE tenant_id = ? AND supplier_id = ? AND LOWER(TRIM(invoice_number)) = LOWER(?) LIMIT 1`
        )
        .bind(tenant.id, supplier.id, invoiceNumber)
        .first<{ order_date: string }>();
      if (dup) {
        const when = new Date(dup.order_date).toLocaleDateString('es-CO', {
          day: 'numeric', month: 'long', timeZone: 'America/Bogota',
        });
        return fail(`La factura ${invoiceNumber} de ${supplier.name} ya la subiste el ${when}. Si la guardas otra vez, el inventario se suma doble.`, 409);
      }
    }

    // --- Totales ---
    const subtotal = items.reduce((sum, i) => sum + Math.round(i.quantity * i.unit_cost), 0);
    const invoiceTotal = parseAmount(body.invoice_total);
    const total = invoiceTotal && invoiceTotal > 0 ? invoiceTotal : subtotal;
    if (!paid && total <= 0) return fail('Escribe el total de la factura');

    // --- Batch ---
    const db = c.env.DB;
    const now = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    if (supplier.insert) statements.push(supplier.insert);

    const orderId = generateId('po');
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM purchase_orders WHERE tenant_id = ?')
      .bind(tenant.id)
      .first<{ n: number }>();
    const orderNumber = `OC-${today.replace(/-/g, '')}-${String((count?.n ?? 0) + 1).padStart(6, '0')}`;

    let created = 0;
    let updated = 0;
    const orderItems: { id: string; product_id: string; name: string; quantity: number; unit_cost: number }[] = [];
    for (const it of items) {
      let productId = it.product_id;
      if (productId) {
        statements.push(
          db
            .prepare('UPDATE products SET stock = stock + ?, cost_price = ?, updated_at = ? WHERE id = ? AND tenant_id = ?')
            .bind(it.quantity, it.unit_cost, now, productId, tenant.id)
        );
        updated++;
      } else {
        productId = generateId('prod');
        statements.push(
          db
            .prepare(
              `INSERT INTO products (id, tenant_id, barcode, name, supplier_id, cost_price, sale_price, stock, min_stock, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, ?, ?)`
            )
            .bind(productId, tenant.id, it.barcode, it.name, supplier.id, it.unit_cost, it.sale_price, it.quantity, now, now)
        );
        created++;
      }
      orderItems.push({ id: generateId('poi'), product_id: productId, name: it.name!, quantity: it.quantity, unit_cost: it.unit_cost });
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO purchase_orders (id, tenant_id, user_profile_id, supplier_id, order_number, status, order_date,
             received_date, subtotal, tax, total, notes, invoice_number, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'recibida', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          orderId, tenant.id, tenant.id, supplier.id, orderNumber, now, now, subtotal,
          // Lo que la factura cobra por encima de los productos (IVA, fletes...).
          Math.max(0, total - subtotal), total,
          invoiceNumber ? `Factura ${invoiceNumber} subida por foto` : 'Factura subida por foto',
          invoiceNumber, now, now
        )
    );
    for (const oi of orderItems) {
      statements.push(
        db
          .prepare(
            `INSERT INTO purchase_order_items (id, tenant_id, purchase_order_id, product_id, product_name, quantity, unit_cost, subtotal, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(oi.id, tenant.id, orderId, oi.product_id, oi.name, oi.quantity, oi.unit_cost, Math.round(oi.quantity * oi.unit_cost), now)
      );
    }

    let bill: SupplierBill | null = null;
    if (!paid) {
      bill = {
        id: generateId('bill'),
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        purchase_order_id: orderId,
        invoice_number: invoiceNumber,
        description: `${items.length} ${items.length === 1 ? 'producto' : 'productos'} (factura por foto)`,
        total,
        amount_paid: 0,
        issue_date: issueDate,
        due_date: dueDate,
        status: 'pendiente',
        created_at: now,
        updated_at: now,
      };
      statements.push(
        db
          .prepare(
            `INSERT INTO supplier_bills (id, tenant_id, supplier_id, supplier_name, purchase_order_id, invoice_number,
               description, total, amount_paid, issue_date, due_date, status, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pendiente', ?, ?, ?)`
          )
          .bind(
            bill.id, tenant.id, bill.supplier_id, bill.supplier_name, orderId, invoiceNumber, bill.description,
            total, issueDate, dueDate, c.get('clerkUserId') ?? null, now, now
          )
      );
    }

    // Pagada en efectivo de la caja abierta: salida del turno.
    let fromCash = false;
    let cashOpen = true;
    if (paid && body.from_cash === true && total > 0) {
      const session = await db
        .prepare(`SELECT id FROM cash_sessions WHERE tenant_id = ? AND status = 'open' LIMIT 1`)
        .bind(tenant.id)
        .first<{ id: string }>();
      cashOpen = Boolean(session);
      if (session) {
        statements.push(
          db
            .prepare(
              `INSERT INTO cash_movements (id, tenant_id, session_id, kind, amount, reason, created_by, created_by_name, created_at)
               VALUES (?, ?, ?, 'salida', ?, ?, ?, ?, ?)`
            )
            .bind(
              generateId('mov'), tenant.id, session.id, total, `Pago a proveedor: ${supplier.name}`.slice(0, 120),
              c.get('clerkUserId') ?? 'desconocido', who.name, now
            )
        );
        fromCash = true;
      }
    }

    await db.batch(statements);

    return c.json<APIResponse<{
      purchase_order_id: string;
      order_number: string;
      bill: SupplierBill | null;
      created: number;
      updated: number;
      total: number;
      from_cash: boolean;
      cash_open: boolean;
    }>>({
      success: true,
      data: {
        purchase_order_id: orderId,
        order_number: orderNumber,
        bill: bill ? withComputed(bill, today) : null,
        created,
        updated,
        total,
        from_cash: fromCash,
        cash_open: cashOpen,
      },
    }, 201);
  } catch (error) {
    console.error('[payables] Error guardando la factura:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo guardar la factura. No se cambió nada; intenta de nuevo.', data: null }, 500);
  }
});

export default app;
