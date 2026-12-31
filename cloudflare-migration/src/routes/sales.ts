/**
 * Sales API Routes
 * Todas las ventas están aisladas por tenant automáticamente
 */

import { Hono } from 'hono';
import type { Env, Tenant, APIResponse, AppEnv } from '../types';
import { TenantDB, generateId } from '../utils/db-helpers';
import { isUniqueViolation, normalizePaymentReference } from '../utils/payment-reference';
import { sendEmail, logEmail } from '../utils/email';
import { buildWebOrderInvoiceEmail, parseWebOrderNotes } from '../utils/web-order-invoice';
import { POINTS_FOR_DISCOUNT, maxRedeemDiscount, minAllowedUnitPrice, pointsForPurchase } from '../utils/sale-rules';
import type { ActiveOffer } from '../utils/sale-rules';
import { hasColumn } from '../utils/table-columns';
import { parseClientSaleId, resolveSoldAt } from '../utils/offline-sale';

const app = new Hono<AppEnv>();

// Margen para comparar stock con decimales (30 huevos × 1/30 no suma exactamente 1).
const STOCK_EPSILON = 1e-6;
const formatStock = (n: number) =>
  Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });

interface Sale {
  amount_pending?: number;
  id: string;
  tenant_id: string;
  sale_number: string;
  cashier_id: string;
  customer_id?: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  payment_method: string;
  status: string;
  payment_status?: string | null;
  notes?: string | null;
  payment_reference?: string | null;
  points_earned?: number;
  created_at: string;
  updated_at: string;
}

interface SaleItem {
  id: string;
  tenant_id: string;
  sale_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  discount: number;
  subtotal: number;
  created_at: string;
}

/**
 * ¿La venta tiene descontado su stock (y, si es de contado, dados sus puntos)?
 * - Venta del local: sí, desde que se registra (también la fiada, que queda 'pendiente').
 * - Pedido web: solo cuando el tendero confirma el pago (PUT pendiente → completada).
 * - Venta anulada: no, porque al anularla ya se devolvió todo.
 */
export function saleHoldsStock(sale: { sale_number: string; status: string }): boolean {
  if (sale.status === 'cancelada') return false;
  if (sale.sale_number.startsWith('WEB-')) return sale.status === 'completada';
  return true;
}

/**
 * Deshace lo que la venta movió: devuelve el stock, quita los puntos que se le
 * dieron al cliente y le baja de la deuda lo que quedaba fiado. Solo toca lo que
 * la venta todavía tiene aplicado (ver saleHoldsStock), así que no repone stock
 * de un pedido web que nunca se descontó.
 */
async function reverseSaleEffects(
  env: Env,
  tenantId: string,
  sale: Sale,
  items: SaleItem[],
): Promise<void> {
  if (!saleHoldsStock(sale)) return;
  const now = new Date().toISOString();

  // Stock de forma ATÓMICA (stock = stock + N). Se devuelve lo que la venta
  // descontó (stock_quantity: paquetes en ventas por unidad); ventas viejas → quantity.
  for (const item of items) {
    await env.DB.prepare(
      `UPDATE products SET stock = stock + ?, updated_at = ?
       WHERE tenant_id = ? AND id = ? AND COALESCE(track_inventory, 1) != 0`
    ).bind((item as any).stock_quantity ?? item.quantity, now, tenantId, item.product_id).run();
  }

  if (!sale.customer_id) return;

  // Puntos: solo los que de verdad recibió. En una venta fiada llegan cuando se
  // termina de pagar (routes/credit-payments.ts).
  const pointsGiven = (sale.points_earned || 0) > 0 &&
    (sale.payment_method !== 'credito' || sale.payment_status === 'pagado');
  if (pointsGiven) {
    await env.DB.prepare(
      `UPDATE customers SET loyalty_points = MAX(0, COALESCE(loyalty_points, 0) - ?), updated_at = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(sale.points_earned, now, tenantId, sale.customer_id).run();
  }

  // Fiado: lo que quedaba por pagar sale de la deuda del cliente.
  if (sale.payment_method === 'credito' && (sale.amount_pending || 0) > 0) {
    await env.DB.prepare(
      `UPDATE customers SET current_debt = MAX(0, COALESCE(current_debt, 0) - ?), updated_at = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(sale.amount_pending, now, tenantId, sale.customer_id).run();
  }
}

/**
 * Anula la venta: la deja en el historial con estado 'cancelada' y deshace lo que
 * movió (stock, puntos, deuda). Lo que se le debía queda en 0 para que no salga en
 * Deudores ni se le puedan recibir abonos. Devuelve false si ya estaba anulada.
 */
async function voidSale(env: Env, tenantId: string, sale: Sale, reason?: string | null): Promise<boolean> {
  if (sale.status === 'cancelada') return false;
  const items = await new TenantDB(env.DB, tenantId).query<SaleItem>('sale_items', 'sale_id = ?', [sale.id]);
  // Primero se marca (solo si sigue sin anular): si dos personas anulan a la vez,
  // solo una devuelve el stock.
  const now = new Date();
  const when = now.toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' });
  const note = `Anulada el ${when}${reason ? `: ${String(reason).trim().slice(0, 200)}` : ''}`;
  const res = await env.DB.prepare(
    `UPDATE sales SET status = 'cancelada', amount_pending = 0,
       notes = CASE WHEN notes IS NULL OR notes = '' THEN ? ELSE notes || char(10) || ? END,
       updated_at = ?
     WHERE tenant_id = ? AND id = ? AND status != 'cancelada'`
  ).bind(note, note, now.toISOString(), tenantId, sale.id).run();
  if (!res.meta || res.meta.changes === 0) return false;
  await reverseSaleEffects(env, tenantId, sale, items);
  return true;
}

// GET /api/sales - Get all sales with items and product names
app.get('/', async (c) => {
  const tenant: Tenant = c.get('tenant');

  try {
    const db = c.env.DB;
    const sales = await db
      .prepare('SELECT * FROM sales WHERE tenant_id = ? ORDER BY created_at DESC')
      .bind(tenant.id)
      .all();

    // Get all sale_items with product info using JOIN
    const itemsResult = await db
      .prepare(`
        SELECT
          si.id,
          si.tenant_id,
          si.sale_id,
          si.product_id,
          si.quantity,
          si.unit_price,
          si.discount,
          si.subtotal,
          si.created_at,
          p.name as product_name,
          p.barcode as product_barcode
        FROM sale_items si
        LEFT JOIN products p ON si.product_id = p.id AND si.tenant_id = p.tenant_id
        WHERE si.tenant_id = ?
      `)
      .bind(tenant.id)
      .all();

    // Group items by sale_id
    const itemsMap = new Map<string, any[]>();
    (itemsResult.results || []).forEach((item: any) => {
      if (!itemsMap.has(item.sale_id)) {
        itemsMap.set(item.sale_id, []);
      }
      // Agregar objeto product con el nombre
      itemsMap.get(item.sale_id)!.push({
        id: item.id,
        tenant_id: item.tenant_id,
        sale_id: item.sale_id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount: item.discount,
        subtotal: item.subtotal,
        created_at: item.created_at,
        product: {
          name: item.product_name || 'Producto desconocido',
          barcode: item.product_barcode
        }
      });
    });

    // Add items to each sale
    const salesWithItems = (sales.results || []).map((sale: any) => {
      const { order_token: _orderToken, ...publicSale } = sale;
      return { ...publicSale, items: itemsMap.get(sale.id) || [] };
    });

    return c.json<APIResponse<any[]>>({
      success: true,
      data: salesWithItems,
    });
  } catch (error) {
    console.error('Error fetching sales:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to fetch sales',
    }, 500);
  }
});

// GET /api/sales/:id - Get single sale with items and product names
app.get('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const saleId = c.req.param('id');

  try {
    const db = c.env.DB;

    // Get sale
    const sale = await db
      .prepare('SELECT * FROM sales WHERE id = ? AND tenant_id = ?')
      .bind(saleId, tenant.id)
      .first();

    if (!sale) {
      return c.json<APIResponse>({
        success: false,
        error: 'Sale not found',
      }, 404);
    }

    // Get sale items with product info using JOIN
    const itemsResult = await db
      .prepare(`
        SELECT
          si.id,
          si.tenant_id,
          si.sale_id,
          si.product_id,
          si.quantity,
          si.unit_price,
          si.discount,
          si.subtotal,
          si.created_at,
          p.name as product_name,
          p.barcode as product_barcode
        FROM sale_items si
        LEFT JOIN products p ON si.product_id = p.id AND si.tenant_id = p.tenant_id
        WHERE si.sale_id = ? AND si.tenant_id = ?
      `)
      .bind(saleId, tenant.id)
      .all();

    // Format items with product object
    const items = (itemsResult.results || []).map((item: any) => ({
      id: item.id,
      tenant_id: item.tenant_id,
      sale_id: item.sale_id,
      product_id: item.product_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount: item.discount,
      subtotal: item.subtotal,
      created_at: item.created_at,
      product: {
        name: item.product_name || 'Producto desconocido',
        barcode: item.product_barcode
      }
    }));

    const { order_token: _orderToken, ...publicSale } = sale as Record<string, unknown>;

    return c.json<APIResponse<any>>({
      success: true,
      data: { ...publicSale, items },
    });
  } catch (error) {
    console.error('Error fetching sale:', error);
    return c.json<APIResponse>({
      success: false,
      error: 'Failed to fetch sale',
    }, 500);
  }
});

/** Venta ya registrada con este id del equipo (venta sin internet reenviada). */
async function findSaleByClientId(db: D1Database, tenantId: string, clientSaleId: string) {
  const row = await db.prepare(
    'SELECT id FROM sales WHERE tenant_id = ? AND client_sale_id = ?'
  ).bind(tenantId, clientSaleId).first<{ id: string }>();
  if (!row) return null;
  const tenantDB = new TenantDB(db, tenantId);
  const sale = await tenantDB.getById<Sale>('sales', row.id);
  const items = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [row.id]);
  return { ...sale!, items };
}

// POST /api/sales - Create new sale (POS transaction)
app.post('/', async (c) => {
  const tenant: Tenant = c.get('tenant');

  try {
    const body = await c.req.json();

    if (!body.total || !body.payment_method || !body.items || body.items.length === 0) {
      return c.json<APIResponse>({
        success: false,
        error: 'Missing required fields: total, payment_method, items',
      }, 400);
    }

    // Venta hecha sin internet que el POS reenvía: si ya llegó antes (se cortó la
    // conexión justo después de guardarla), se devuelve la misma y no se duplica
    // ni se descuenta el stock otra vez.
    const clientSaleId = parseClientSaleId(body.client_sale_id);
    if (clientSaleId) {
      const existing = await findSaleByClientId(c.env.DB, tenant.id, clientSaleId);
      if (existing) {
        return c.json({
          success: true,
          data: existing,
          duplicate: true,
          message: 'La venta ya estaba registrada',
        }, 200);
      }
    }

    // Validar cada item para evitar que se inserten valores undefined en D1
    for (const item of body.items) {
      if (!item.product_id || typeof item.quantity !== 'number' || item.quantity <= 0 || typeof item.unit_price !== 'number' || typeof item.subtotal !== 'number') {
        return c.json<APIResponse>({
          success: false,
          error: 'Invalid item data: each item must include product_id (string), quantity (number > 0), unit_price (number) and subtotal (number)',
        }, 400);
      }
    }

    // Cantidad a descontar del inventario, en la unidad del stock (paquetes o kg/lb).
    // En la venta por unidades sueltas el POS la manda aparte (`stock_quantity`):
    // `quantity` son las unidades vendidas (6 huevos) y el stock está en cubetas (0,2).
    for (const item of body.items) {
      if (item.stock_quantity !== undefined && item.stock_quantity !== null &&
          (typeof item.stock_quantity !== 'number' || !Number.isFinite(item.stock_quantity) || item.stock_quantity <= 0)) {
        return c.json<APIResponse>({
          success: false,
          error: 'Invalid item data: stock_quantity must be a number > 0',
        }, 400);
      }
      item._stockQty = typeof item.stock_quantity === 'number' ? item.stock_quantity : item.quantity;
    }

    // Los productos deben ser de esta tienda; se leen para validar el stock.
    const productIds = [...new Set<string>(body.items.map((i: any) => String(i.product_id)))];
    const { results: productRows } = await c.env.DB.prepare(
      `SELECT id, name, stock, COALESCE(track_inventory, 1) AS track_inventory,
              sale_price, sell_by_unit, units_per_package, price_per_unit
       FROM products WHERE tenant_id = ? AND id IN (${productIds.map(() => '?').join(', ')})`
    ).bind(tenant.id, ...productIds).all<{
      id: string; name: string; stock: number; track_inventory: number;
      sale_price: number; sell_by_unit: number | null; units_per_package: number | null; price_per_unit: number | null;
    }>();
    const productsById = new Map(productRows.map((p) => [p.id, p]));
    const missing = productIds.filter((id) => !productsById.has(id));
    if (missing.length > 0) {
      return c.json<APIResponse>({
        success: false,
        error: 'Algunos productos de la venta no existen en esta tienda',
      }, 400);
    }

    // Venta sincronizada después de vender sin internet: ya ocurrió en el mostrador,
    // así que se registra aunque el inventario no alcance (queda en negativo).
    const allowOversell = body.allow_oversell === true;

    if (!allowOversell) {
      const needed = new Map<string, number>();
      for (const item of body.items) {
        needed.set(item.product_id, (needed.get(item.product_id) ?? 0) + item._stockQty);
      }
      for (const [id, qty] of needed) {
        const p = productsById.get(id)!;
        if (p.track_inventory !== 0 && Number(p.stock) + STOCK_EPSILON < qty) {
          return c.json<APIResponse>({
            success: false,
            error: `No hay suficiente stock de ${p.name}. Quedan ${formatStock(p.stock)} y la venta necesita ${formatStock(qty)}. Puede que otro dispositivo lo acabe de vender.`,
          }, 409);
        }
      }
    }

    // ── Cliente, puntos, fiado y precios ─────────────────────────────────────
    // El servidor calcula/valida esto por su cuenta: antes el POS actualizaba la
    // deuda y los puntos del cliente con PUT /api/customers, así que un empleado
    // necesitaba permiso para editar clientes (y podía borrar deudas).
    const member = c.get('teamMember');
    // Venta que el dueño ya autorizó (routes/approvals.ts): no se vuelve a frenar.
    const approved = !!c.get('approvedRequestId');

    let customer: { id: string; name: string; loyalty_points: number | null; current_debt: number | null; credit_limit: number | null } | null = null;
    if (body.customer_id) {
      customer = await c.env.DB.prepare(
        'SELECT id, name, loyalty_points, current_debt, credit_limit FROM customers WHERE tenant_id = ? AND id = ?'
      ).bind(tenant.id, body.customer_id).first();
      if (!customer) {
        return c.json<APIResponse>({ success: false, error: 'El cliente no existe en esta tienda' }, 400);
      }
    }
    if (body.payment_method === 'credito' && !customer) {
      return c.json<APIResponse>({ success: false, error: 'Una venta fiada necesita un cliente' }, 400);
    }

    const pointsRedeemed = Number(body.points_redeemed) || 0;
    if (pointsRedeemed) {
      if (!customer || pointsRedeemed !== POINTS_FOR_DISCOUNT) {
        return c.json<APIResponse>({ success: false, error: `El canje es de ${POINTS_FOR_DISCOUNT} puntos y necesita un cliente` }, 400);
      }
      if ((customer.loyalty_points || 0) < POINTS_FOR_DISCOUNT) {
        return c.json<APIResponse>({ success: false, error: `${customer.name} no tiene ${POINTS_FOR_DISCOUNT} puntos para canjear` }, 409);
      }
    }

    const discount = Number(body.discount) || 0;
    if (discount < 0 || body.items.some((i: any) => (Number(i.discount) || 0) < 0)) {
      return c.json<APIResponse>({ success: false, error: 'El descuento no puede ser negativo' }, 400);
    }

    if (member && !approved) {
      const fmt = (n: number) => '$' + Math.round(n).toLocaleString('es-CO');
      const problems: string[] = [];

      const nowIso = new Date().toISOString();
      const { results: offerRows } = await c.env.DB.prepare(
        `SELECT product_id, discount_percentage, discount_amount FROM offers
         WHERE tenant_id = ? AND is_active = 1 AND date(start_date) <= date(?) AND date(end_date) >= date(?)
           AND product_id IN (${productIds.map(() => '?').join(', ')})`
      ).bind(tenant.id, nowIso, nowIso, ...productIds).all<ActiveOffer & { product_id: string }>();
      const offersByProduct = new Map<string, ActiveOffer[]>();
      for (const o of offerRows) {
        offersByProduct.set(o.product_id, [...(offersByProduct.get(o.product_id) ?? []), o]);
      }

      let itemsSubtotal = 0;
      for (const item of body.items) {
        const p = productsById.get(item.product_id)!;
        const min = minAllowedUnitPrice(p, offersByProduct.get(p.id) ?? []);
        if (item.unit_price < min - 1) {
          problems.push(`${p.name} a ${fmt(item.unit_price)} (su precio es ${fmt(min)})`);
        }
        if (Math.abs(item.subtotal - item.unit_price * item.quantity) > 1) {
          problems.push(`el valor de ${p.name} no cuadra con precio × cantidad`);
        }
        itemsSubtotal += item.subtotal;
      }
      const maxDiscount = pointsRedeemed ? maxRedeemDiscount(itemsSubtotal) : 0;
      if (discount > maxDiscount + 1) {
        problems.push(`descuento de ${fmt(discount)}` + (maxDiscount ? ` (el canje de puntos da hasta ${fmt(maxDiscount)})` : ''));
      }
      if (Math.abs(body.total - (itemsSubtotal - discount)) > 1) {
        problems.push(`el total ${fmt(body.total)} no cuadra con los productos (${fmt(itemsSubtotal - discount)})`);
      }
      if (body.payment_method === 'credito' && customer && (customer.credit_limit || 0) > 0 &&
          (customer.current_debt || 0) + body.total > (customer.credit_limit || 0) + 0.5) {
        problems.push(`${customer.name} supera su cupo de fiado (debe ${fmt(customer.current_debt || 0)}, cupo ${fmt(customer.credit_limit || 0)})`);
      }

      if (problems.length > 0) {
        return c.json({
          success: false,
          error: 'Esta venta necesita autorización del dueño: ' + problems.join('; ') + '.',
          can_request_approval: true,
        }, 403);
      }
    }

    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    // Fecha para el número de venta. El consecutivo se calcula DENTRO del INSERT
    // (subconsulta) para que dos computadores vendiendo a la vez no repitan número.
    const now = new Date();
    // Venta sincronizada: queda con la hora en que se vendió en el mostrador, no
    // con la hora en que volvió el internet (reportes del día y caja cuadran).
    const soldAt = allowOversell ? resolveSoldAt(body.sold_at, now) : now;
    const dateStr = soldAt.toISOString().split('T')[0].replace(/-/g, '');

    const saleData: any = {
      id: generateId('sale'),
      // Un empleado no elige a nombre de quién queda (cashier_id es FK al dueño).
      cashier_id: member ? tenant.id : (body.cashier_id || tenant.id),
      customer_id: body.customer_id ?? null,
      subtotal: body.subtotal ?? 0,
      tax: body.tax ?? 0,
      discount: body.discount ?? 0,
      total: body.total,
      payment_method: body.payment_method,
      // IMPORTANTE: Las ventas a crédito se marcan como 'pendiente', no como 'completada'
      // Esto hace que NO cuenten en las estadísticas de ventas hasta que se paguen
      status: body.payment_method === 'credito' ? 'pendiente' : (body.status || 'completada'),
      // Los puntos los calcula el servidor (antes los mandaba el POS).
      points_earned: customer ? await pointsForPurchase(c.env, tenant.id, body.total) : 0,
      notes: body.notes ?? null,
    };

    // Empleado que vende: sale de la sesión (authMiddleware), no del body.
    if (member) {
      saleData.team_member_id = member.id;
      saleData.cashier_name = member.full_name || member.email;
    }

    // Add credit sale fields only if payment method is credit
    if (body.payment_method === 'credito') {
      saleData.payment_status = member ? 'pendiente' : (body.payment_status ?? 'pendiente');
      saleData.amount_paid = member ? 0 : (body.amount_paid ?? 0);
      saleData.amount_pending = member ? body.total : (body.amount_pending ?? body.total);
      saleData.due_date = body.due_date ?? null;
    } else {
      saleData.payment_status = null;
      saleData.amount_paid = null;
      saleData.amount_pending = null;
      saleData.due_date = null;
    }
    saleData.tenant_id = tenant.id;
    saleData.created_at = soldAt.toISOString();
    if (clientSaleId) saleData.client_sale_id = clientSaleId;
    // Lista de precios con la que se vendió (1 local, 2 por fuera). Los precios
    // ya vienen en cada línea; aquí solo se anota cuál lista era (migración 050).
    if (await hasColumn(c.env.DB, 'sales', 'price_list')) {
      saleData.price_list = Number(body.price_list) === 2 ? 2 : 1;
    }

    const saleCols = Object.keys(saleData);
    const saleStmt = c.env.DB.prepare(
      `INSERT INTO sales (sale_number, ${saleCols.join(', ')})
       VALUES ('VTA-${dateStr}-' || printf('%06d', (SELECT COUNT(*) + 1 FROM sales WHERE tenant_id = ?)),
               ${saleCols.map(() => '?').join(', ')})`
    ).bind(tenant.id, ...saleCols.map((k) => saleData[k]));

    const itemStmts = body.items.map((item: any) =>
      c.env.DB.prepare(
        `INSERT INTO sale_items (id, tenant_id, sale_id, product_id, quantity, stock_quantity, unit_price, discount, subtotal, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        generateId('item'), tenant.id, saleData.id, item.product_id, item.quantity, item._stockQty,
        item.unit_price, item.discount || 0, item.subtotal, soldAt.toISOString()
      )
    );

    // Descuento de stock ATÓMICO (stock = stock - N): si dos cajas venden el mismo
    // producto al mismo tiempo, ninguna pisa el descuento de la otra. El servidor es
    // el ÚNICO que descuenta: el POS ya no escribe el stock absoluto después de vender.
    // Con `stock >= N` la resta solo aplica si aún alcanza (salvo venta sin internet).
    // track_inventory = 0: producto sin control de inventario (se vende sin stock)
    const stockStmts = body.items.map((item: any) =>
      c.env.DB.prepare(
        `UPDATE products SET stock = stock - ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND COALESCE(track_inventory, 1) != 0
         ${allowOversell ? '' : 'AND stock + ? >= ?'}`
      ).bind(
        item._stockQty, now.toISOString(), tenant.id, item.product_id,
        ...(allowOversell ? [] : [STOCK_EPSILON, item._stockQty])
      )
    );

    // Canje de puntos: se descuentan de forma atómica y solo si aún alcanzan.
    if (pointsRedeemed && customer) {
      const redeem = await c.env.DB.prepare(
        `UPDATE customers SET loyalty_points = loyalty_points - ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND loyalty_points >= ?`
      ).bind(pointsRedeemed, now.toISOString(), tenant.id, customer.id, pointsRedeemed).run();
      if (!redeem.meta?.changes) {
        return c.json<APIResponse>({ success: false, error: `${customer.name} ya no tiene ${POINTS_FOR_DISCOUNT} puntos para canjear` }, 409);
      }
    }
    const undoRedeem = () => pointsRedeemed && customer
      ? [c.env.DB.prepare('UPDATE customers SET loyalty_points = loyalty_points + ? WHERE tenant_id = ? AND id = ?')
          .bind(pointsRedeemed, tenant.id, customer.id)]
      : [];

    // Todo en un solo batch (transacción): venta + items + stock, o nada.
    let batchResults;
    try {
      batchResults = await c.env.DB.batch([saleStmt, ...itemStmts, ...stockStmts]);
    } catch (error) {
      if (pointsRedeemed && customer) await c.env.DB.batch(undoRedeem());
      // Dos envíos de la misma venta sin internet al mismo tiempo: el índice único
      // frenó el segundo (y el batch no aplicó nada). Se devuelve la que quedó.
      if (clientSaleId && isUniqueViolation(error)) {
        const existing = await findSaleByClientId(c.env.DB, tenant.id, clientSaleId);
        if (existing) {
          return c.json({
            success: true,
            data: existing,
            duplicate: true,
            message: 'La venta ya estaba registrada',
          }, 200);
        }
      }
      throw error;
    }

    // Carrera: entre la validación y el batch otro dispositivo vendió lo último.
    // La resta de ese producto no aplicó → se deshace la venta completa.
    const stockResults = batchResults.slice(1 + itemStmts.length);
    const lostIdx = body.items.findIndex((item: any, i: number) =>
      productsById.get(item.product_id)!.track_inventory !== 0 &&
      (stockResults[i]?.meta?.changes ?? 0) === 0
    );
    if (lostIdx !== -1) {
      const undoStmts = body.items
        .map((item: any, i: number) => ({ item, applied: (stockResults[i]?.meta?.changes ?? 0) > 0 }))
        .filter((x: any) => x.applied)
        .map(({ item }: any) =>
          c.env.DB.prepare(
            `UPDATE products SET stock = stock + ?, updated_at = ? WHERE tenant_id = ? AND id = ?`
          ).bind(item._stockQty, new Date().toISOString(), tenant.id, item.product_id)
        );
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM sale_items WHERE tenant_id = ? AND sale_id = ?').bind(tenant.id, saleData.id),
        c.env.DB.prepare('DELETE FROM sales WHERE tenant_id = ? AND id = ?').bind(tenant.id, saleData.id),
        ...undoStmts,
        ...undoRedeem(),
      ]);
      const p = productsById.get(body.items[lostIdx].product_id)!;
      return c.json<APIResponse>({
        success: false,
        error: `No hay suficiente stock de ${p.name}: otro dispositivo lo acaba de vender.`,
      }, 409);
    }

    // Deuda y puntos del cliente: los actualiza el servidor, de forma atómica.
    // Fiado: suma lo pendiente a la deuda (los puntos llegan cuando lo pague).
    if (customer) {
      if (body.payment_method === 'credito') {
        await c.env.DB.prepare(
          'UPDATE customers SET current_debt = COALESCE(current_debt, 0) + ?, updated_at = ? WHERE tenant_id = ? AND id = ?'
        ).bind(saleData.amount_pending, now.toISOString(), tenant.id, customer.id).run();
      } else if (saleData.points_earned > 0) {
        await c.env.DB.prepare(
          'UPDATE customers SET loyalty_points = COALESCE(loyalty_points, 0) + ?, updated_at = ? WHERE tenant_id = ? AND id = ?'
        ).bind(saleData.points_earned, now.toISOString(), tenant.id, customer.id).run();
      }
    }

    // Get complete sale with items
    const sale = await tenantDB.getById<Sale>('sales', saleData.id);
    const items = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [saleData.id]);

    return c.json<APIResponse<Sale & { items: SaleItem[] }>>({
      success: true,
      data: { ...sale!, items },
      message: 'Sale created successfully',
    }, 201);
  } catch (error: any) {
    console.error('Error creating sale:', error);
    return c.json<APIResponse>({
      success: false,
      error: error.message || 'Failed to create sale',
    }, 500);
  }
});

// POST /api/sales/import - Importar ventas históricas en lote (ej. facturas de Siigo)
//
// A diferencia de POST /, este endpoint:
//   - Recibe VARIAS facturas ya normalizadas en `invoices[]`.
//   - Resuelve productos/clientes por match (código/NIT) y los CREA si no existen.
//   - NO descuenta stock: son ventas pasadas, el inventario ya está cuadrado.
//   - Deduplica por `document_number` (guardado en notes) para poder reimportar
//     el mismo archivo sin duplicar ventas.
app.post('/import', async (c) => {
  const tenant: Tenant = c.get('tenant');

  try {
    const body = await c.req.json();
    const invoices: any[] = body.invoices;

    if (!Array.isArray(invoices) || invoices.length === 0) {
      return c.json<APIResponse>({
        success: false,
        error: 'Missing required field: invoices (non-empty array)',
      }, 400);
    }

    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    // Precargar productos y clientes existentes para resolver matches en memoria.
    const existingProducts = await tenantDB.getAll<any>('products');
    const existingCustomers = await tenantDB.getAll<any>('customers');

    const productByCode = new Map<string, any>();
    const productByName = new Map<string, any>();
    for (const p of existingProducts) {
      if (p.barcode) productByCode.set(String(p.barcode).trim().toLowerCase(), p);
      if (p.name) productByName.set(String(p.name).trim().toLowerCase(), p);
    }
    const customerByIdNumber = new Map<string, any>();
    const customerByName = new Map<string, any>();
    for (const cu of existingCustomers) {
      if (cu.id_number) customerByIdNumber.set(String(cu.id_number).trim().toLowerCase(), cu);
      if (cu.name) customerByName.set(String(cu.name).trim().toLowerCase(), cu);
    }

    // Documentos ya importados (evita duplicados al reimportar el mismo archivo).
    const importedDocs = new Set<string>();
    const priorSales = await tenantDB.query<any>(
      'sales',
      "notes LIKE ?",
      ['%[siigo:%'],
    );
    for (const s of priorSales) {
      const m = String(s.notes || '').match(/\[siigo:([^\]]+)\]/);
      if (m) importedDocs.add(m[1]);
    }

    const result = {
      imported: 0,
      skipped: 0,
      productsCreated: 0,
      customersCreated: 0,
      errors: [] as Array<{ document: string; error: string }>,
    };

    let saleCount = await tenantDB.count('sales');

    for (const inv of invoices) {
      const docNumber: string = String(inv.document_number || '').trim();
      try {
        if (!docNumber) {
          result.errors.push({ document: '(sin número)', error: 'Factura sin número de documento' });
          continue;
        }
        if (importedDocs.has(docNumber)) {
          result.skipped++;
          continue;
        }
        if (!Array.isArray(inv.items) || inv.items.length === 0) {
          result.errors.push({ document: docNumber, error: 'Factura sin items' });
          continue;
        }

        // --- Resolver / crear cliente ---
        let customerId: string | null = null;
        const idNumber = inv.customer_id_number ? String(inv.customer_id_number).trim() : '';
        const custName = inv.customer_name ? String(inv.customer_name).trim() : '';
        if (idNumber || custName) {
          let customer =
            (idNumber && customerByIdNumber.get(idNumber.toLowerCase())) ||
            (custName && customerByName.get(custName.toLowerCase())) ||
            null;
          if (!customer) {
            const newCustomer: any = {
              id: generateId('cust'),
              name: custName || `Cliente ${idNumber}`,
              id_number: idNumber || null,
              loyalty_points: 0,
              credit_limit: 0,
              current_debt: 0,
            };
            await tenantDB.insert('customers', newCustomer);
            if (idNumber) customerByIdNumber.set(idNumber.toLowerCase(), newCustomer);
            if (custName) customerByName.set(custName.toLowerCase(), newCustomer);
            customer = newCustomer;
            result.customersCreated++;
          }
          customerId = customer.id;
        }

        // --- Resolver / crear productos de cada item ---
        const saleItems: any[] = [];
        for (const item of inv.items) {
          const code = item.code ? String(item.code).trim() : '';
          const name = item.name ? String(item.name).trim() : '';
          let product =
            (code && productByCode.get(code.toLowerCase())) ||
            (name && productByName.get(name.toLowerCase())) ||
            null;
          if (!product) {
            const newProduct: any = {
              id: generateId('prod'),
              barcode: code || null,
              name: name || `Producto ${code || 'importado'}`,
              description: 'Importado desde Siigo',
              cost_price: 0,
              // Precio de venta de referencia = precio unitario de la factura.
              sale_price: Number(item.unit_price) || 0,
              stock: 0,
              min_stock: 0,
            };
            await tenantDB.insert('products', newProduct);
            if (code) productByCode.set(code.toLowerCase(), newProduct);
            if (name) productByName.set(name.toLowerCase(), newProduct);
            product = newProduct;
            result.productsCreated++;
          }
          saleItems.push({
            id: generateId('item'),
            product_id: product.id,
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            unit_price: Number(item.unit_price) || 0,
            discount: Number(item.discount) || 0,
            subtotal: Number(item.subtotal) || 0,
          });
        }

        // --- Crear la venta ---
        saleCount++;
        const importDate: string = inv.date && /^\d{4}-\d{2}-\d{2}$/.test(inv.date)
          ? `${inv.date} 12:00:00`
          : new Date().toISOString();
        const dateStr = (inv.date || new Date().toISOString().split('T')[0]).replace(/-/g, '');
        const saleNumber = `IMP-${dateStr}-${String(saleCount).padStart(6, '0')}`;
        const paymentMethod: string = inv.payment_method || 'efectivo';
        const total = Number(inv.total) || 0;

        // Marca de origen para dedupe + nota original del usuario.
        const notes = `${inv.notes ? String(inv.notes) + ' ' : ''}[siigo:${docNumber}]`.trim();

        const saleData: any = {
          id: generateId('sale'),
          sale_number: saleNumber,
          cashier_id: tenant.id,
          customer_id: customerId,
          subtotal: Number(inv.subtotal) || 0,
          tax: Number(inv.tax) || 0,
          discount: Number(inv.discount) || 0,
          total,
          payment_method: paymentMethod,
          status: paymentMethod === 'credito' ? 'pendiente' : 'completada',
          points_earned: 0,
          notes,
          created_at: importDate,
        };

        if (paymentMethod === 'credito') {
          saleData.payment_status = 'pendiente';
          saleData.amount_paid = 0;
          saleData.amount_pending = total;
          saleData.due_date = inv.date || null;
        } else {
          saleData.payment_status = null;
          saleData.amount_paid = null;
          saleData.amount_pending = null;
          saleData.due_date = null;
        }

        await tenantDB.insert('sales', saleData);
        await tenantDB.batchInsert(
          'sale_items',
          saleItems.map((it) => ({ ...it, sale_id: saleData.id })),
        );
        // NOTA: NO se actualiza stock — son ventas históricas.

        importedDocs.add(docNumber);
        result.imported++;
      } catch (itemErr: any) {
        result.errors.push({ document: docNumber || '(desconocido)', error: itemErr.message || 'Error desconocido' });
      }
    }

    return c.json<APIResponse<typeof result>>({
      success: true,
      data: result,
      message: `Importación completada: ${result.imported} ventas, ${result.skipped} omitidas (duplicadas)`,
    });
  } catch (error: any) {
    console.error('Error importing sales:', error);
    return c.json<APIResponse>({
      success: false,
      error: error.message || 'Failed to import sales',
    }, 500);
  }
});

export type InvoiceEmailResult =
  | { status: 'sent'; to: string }
  | { status: 'no_email' }
  | { status: 'failed'; to: string; error: string };

/** Envía al cliente la factura de un pedido web ya pagado. Ver utils/web-order-invoice.ts. */
async function sendWebOrderInvoice(env: Env, tenantId: string, sale: Sale, items: SaleItem[]): Promise<InvoiceEmailResult> {
  const customer = parseWebOrderNotes((sale as Sale & { notes?: string | null }).notes);
  if (!customer.email) return { status: 'no_email' };

  try {
    const store = await env.DB.prepare(
      'SELECT store_name, full_name, store_whatsapp, store_address FROM user_profiles WHERE id = ?'
    )
      .bind(tenantId)
      .first<{ store_name: string | null; full_name: string | null; store_whatsapp: string | null; store_address: string | null }>();

    const ids = items.map((i) => i.product_id);
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const { results } = await env.DB.prepare(
        `SELECT id, name FROM products WHERE tenant_id = ? AND id IN (${ids.map(() => '?').join(',')})`
      )
        .bind(tenantId, ...ids)
        .all<{ id: string; name: string }>();
      for (const p of results) names.set(p.id, p.name);
    }

    const storeName = store?.store_name || store?.full_name || 'Tu tienda';
    const email = buildWebOrderInvoiceEmail({
      storeName,
      storeWhatsapp: store?.store_whatsapp,
      storeAddress: store?.store_address,
      orderNumber: sale.sale_number,
      date: new Date(),
      customer,
      items: items.map((i) => ({
        name: names.get(i.product_id) ?? 'Producto',
        quantity: i.quantity,
        unitPrice: i.unit_price,
        subtotal: i.subtotal,
      })),
      shippingCost: Number((sale as any).shipping_cost) || 0,
      total: sale.total,
      paymentReference: (sale as any).payment_reference ?? null,
    });

    const result = await sendEmail(
      {
        to: customer.email,
        toName: customer.name ?? undefined,
        from: 'noreply@posib.dev',
        fromName: storeName,
        subject: email.subject,
        html: email.html,
        text: email.text,
      },
      env.RESEND_API_KEY
    );
    await logEmail(env.DB, tenantId, 'general', customer.email, email.subject, result.success ? 'sent' : 'failed', result.error, {
      kind: 'web_order_invoice',
      sale_id: sale.id,
    }).catch(() => {});

    return result.success
      ? { status: 'sent', to: customer.email }
      : { status: 'failed', to: customer.email, error: result.error ?? 'Error desconocido' };
  } catch (error) {
    console.error('[sales] No se pudo enviar la factura del pedido web:', error);
    return { status: 'failed', to: customer.email, error: error instanceof Error ? error.message : String(error) };
  }
}

// POST /api/sales/:id/anular - Anular una venta sin borrarla.
// Queda en el historial como 'cancelada' (no cuenta en reportes ni en la caja) y
// se devuelve lo que movió: stock, puntos del cliente y lo que quedaba fiado.
app.post('/:id/anular', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const saleId = c.req.param('id');

  try {
    const body = await c.req.json().catch(() => ({}));
    const tenantDB = new TenantDB(c.env.DB, tenant.id);
    const sale = await tenantDB.getById<Sale>('sales', saleId);
    if (!sale) {
      return c.json<APIResponse>({ success: false, error: 'Sale not found' }, 404);
    }
    if (sale.status === 'cancelada') {
      return c.json<APIResponse>({ success: false, error: 'Esta venta ya estaba anulada.', code: 'ALREADY_VOIDED' } as APIResponse, 409);
    }

    const voided = await voidSale(c.env, tenant.id, sale, body?.reason);
    if (!voided) {
      return c.json<APIResponse>({ success: false, error: 'Esta venta ya estaba anulada.', code: 'ALREADY_VOIDED' } as APIResponse, 409);
    }

    const updated = await tenantDB.getById<Sale>('sales', saleId);
    const items = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [saleId]);
    return c.json<APIResponse<Sale & { items: SaleItem[] }>>({
      success: true,
      data: { ...updated!, items },
      message: 'Venta anulada',
    });
  } catch (error: any) {
    console.error('Error voiding sale:', error);
    return c.json<APIResponse>({ success: false, error: error.message || 'No se pudo anular la venta' }, 500);
  }
});

// PUT /api/sales/:id - Update sale (mainly for confirming web orders)
app.put('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const saleId = c.req.param('id');

  try {
    const body = await c.req.json();
    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    // Obtener la venta actual
    const existingSale = await tenantDB.getById<Sale>('sales', saleId);
    if (!existingSale) {
      return c.json<APIResponse>({
        success: false,
        error: 'Sale not found',
      }, 404);
    }

    // Una venta anulada no vuelve a quedar activa: su stock ya se devolvió.
    if (existingSale.status === 'cancelada' && body.status !== undefined && body.status !== 'cancelada') {
      return c.json<APIResponse>({
        success: false,
        error: 'Esta venta está anulada y no se puede volver a activar. Regístrala de nuevo.',
      }, 409);
    }

    // Pasar una venta a 'cancelada' (p. ej. rechazar un pedido web) es anularla:
    // se devuelve lo que la venta movió, como en POST /:id/anular.
    if (body.status === 'cancelada' && existingSale.status !== 'cancelada') {
      await voidSale(c.env, tenant.id, existingSale, body.cancel_reason);
      delete body.status;
      delete body.amount_pending;
    }

    // Verificar si es un pedido web que se está confirmando
    const isWebOrder = existingSale.sale_number.startsWith('WEB-');
    const isConfirmingPayment = body.status === 'completada' && existingSale.status === 'pendiente';
    const isMarkingPaid = body.payment_status === 'pagado' && (existingSale as any).payment_status !== 'pagado';

    // Un pedido web pagado por Nequi solo se da por pagado con el código de
    // referencia del pago (el del cliente o el que digita el tendero desde el
    // comprobante). Se valida antes de tocar el inventario.
    let referenceToSave: string | null = null;
    if (isWebOrder && (isConfirmingPayment || isMarkingPaid)) {
      const reference =
        body.payment_reference !== undefined && body.payment_reference !== null && body.payment_reference !== ''
          ? normalizePaymentReference(body.payment_reference)
          : existingSale.payment_reference ?? null;

      if (!reference) {
        const provided = body.payment_reference !== undefined && body.payment_reference !== null && body.payment_reference !== '';
        return c.json<APIResponse>({
          success: false,
          error: provided
            ? 'El código de referencia no es válido (4 a 30 letras o números).'
            : 'Falta el código de referencia del pago. Pídelo al cliente o cópialo del comprobante de Nequi.',
          code: 'PAYMENT_REFERENCE_REQUIRED',
        } as APIResponse, 400);
      }

      if (reference !== existingSale.payment_reference) {
        const duplicate = await c.env.DB.prepare(
          `SELECT sale_number FROM sales WHERE tenant_id = ? AND payment_reference = ? AND id != ?`
        )
          .bind(tenant.id, reference, saleId)
          .first<{ sale_number: string }>();

        if (duplicate) {
          return c.json<APIResponse>({
            success: false,
            error: `Esa referencia ya se usó en el pedido ${duplicate.sale_number}.`,
          }, 409);
        }
        referenceToSave = reference;
      }
    }

    // Si es un pedido web que se está confirmando, descontar inventario
    if (isWebOrder && isConfirmingPayment) {
      // Obtener los items del pedido
      const items = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [saleId]);

      // Validar stock suficiente (lectura) y descontar de forma ATÓMICA: el UPDATE
      // solo aplica si aún alcanza el stock, así dos cajas no lo dejan en negativo.
      for (const item of items) {
        const product = await tenantDB.getById<any>('products', item.product_id);
        if (product && product.track_inventory !== 0) {
          const res = await c.env.DB.prepare(
            `UPDATE products SET stock = stock - ?, updated_at = ?
             WHERE tenant_id = ? AND id = ? AND stock >= ?`
          ).bind(item.quantity, new Date().toISOString(), tenant.id, item.product_id, item.quantity).run();

          if (!res.meta || res.meta.changes === 0) {
            return c.json<APIResponse>({
              success: false,
              error: `No hay suficiente stock para el producto ${product.name}. Stock actual: ${product.stock}, requerido: ${item.quantity}`,
            }, 400);
          }
        }
      }
    }

    // Actualizar la venta
    const updateData: any = {};
    if (body.status !== undefined) updateData.status = body.status;
    if (body.payment_status !== undefined) updateData.payment_status = body.payment_status;
    if (body.amount_paid !== undefined) updateData.amount_paid = body.amount_paid;
    if (body.amount_pending !== undefined) updateData.amount_pending = body.amount_pending;
    if (body.notes !== undefined) updateData.notes = body.notes;
    if (referenceToSave) {
      updateData.payment_reference = referenceToSave;
      updateData.payment_reference_at = new Date().toISOString();
    }

    try {
      if (Object.keys(updateData).length > 0) {
        await tenantDB.update('sales', saleId, updateData);
      }
    } catch (error) {
      if (isUniqueViolation(error)) {
        return c.json<APIResponse>({
          success: false,
          error: 'Esa referencia de pago ya está registrada en otro pedido.',
        }, 409);
      }
      throw error;
    }

    // Obtener venta actualizada
    const updatedSale = await tenantDB.getById<Sale>('sales', saleId);
    const items = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [saleId]);

    // Pedido web recién pagado: la factura le llega sola al cliente por correo
    // (si lo dejó). Un fallo del correo no deshace la confirmación del pago.
    let invoiceEmail: InvoiceEmailResult | undefined;
    if (isWebOrder && isConfirmingPayment && updatedSale) {
      invoiceEmail = await sendWebOrderInvoice(c.env, tenant.id, updatedSale, items);
    }

    return c.json<APIResponse<Sale & { items: SaleItem[]; invoice_email?: InvoiceEmailResult }>>({
      success: true,
      data: { ...updatedSale!, items, ...(invoiceEmail ? { invoice_email: invoiceEmail } : {}) },
      message: 'Sale updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating sale:', error);
    return c.json<APIResponse>({
      success: false,
      error: error.message || 'Failed to update sale',
    }, 500);
  }
});

// DELETE /api/sales/:id - Delete sale and restore inventory
app.delete('/:id', async (c) => {
  const tenant: Tenant = c.get('tenant');
  const saleId = c.req.param('id');

  try {
    const tenantDB = new TenantDB(c.env.DB, tenant.id);

    // Obtener la venta antes de eliminarla
    const sale = await tenantDB.getById<Sale>('sales', saleId);
    if (!sale) {
      return c.json<APIResponse>({
        success: false,
        error: 'Sale not found',
      }, 404);
    }

    // Devolver lo que la venta todavía tiene aplicado. Un pedido web sin confirmar
    // (o rechazado) nunca descontó stock, y una venta anulada ya lo devolvió:
    // en esos casos no se repone nada.
    const saleItems = await tenantDB.query<SaleItem>('sale_items', 'sale_id = ?', [saleId]);
    await reverseSaleEffects(c.env, tenant.id, sale, saleItems);

    // Eliminar los items de la venta
    await c.env.DB
      .prepare('DELETE FROM sale_items WHERE tenant_id = ? AND sale_id = ?')
      .bind(tenant.id, saleId)
      .run();

    // Eliminar la venta
    await tenantDB.delete('sales', saleId);

    return c.json<APIResponse>({
      success: true,
      message: 'Sale deleted successfully and inventory restored',
    });
  } catch (error: any) {
    console.error('Error deleting sale:', error);
    return c.json<APIResponse>({
      success: false,
      error: error.message || 'Failed to delete sale',
    }, 500);
  }
});

export default app;
