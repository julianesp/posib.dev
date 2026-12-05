/**
 * Merma (migración 038): lo que se daña, se pudre o se bota.
 *
 * POST   /api/product-losses        -> { product_id, quantity, reason? }  registra y descuenta stock
 * GET    /api/product-losses?days=30 -> { losses, total_cost }            historial reciente
 * DELETE /api/product-losses/:id                                           deshace (devuelve el stock)
 *
 * El costo se congela con el cost_price del producto al registrar, así el
 * informe no cambia si después se actualiza el precio de compra.
 */

import { Hono } from 'hono';
import type { AppEnv, APIResponse } from '../types';
import { generateId } from '../utils/db-helpers';

export interface ProductLoss {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  reason: string | null;
  created_at: string;
}

const app = new Hono<AppEnv>();

app.post('/', async (c) => {
  const tenant = c.get('tenant');
  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      product_id?: unknown;
      quantity?: unknown;
      reason?: unknown;
    };
    const productId = typeof body.product_id === 'string' ? body.product_id : '';
    const quantity = Math.round(Number(body.quantity) * 1000) / 1000;
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
      return c.json<APIResponse<null>>({ success: false, error: 'Indica el producto y cuánto se dañó', data: null }, 400);
    }
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) || null : null;

    const product = await c.env.DB
      .prepare('SELECT id, name, cost_price, track_inventory FROM products WHERE tenant_id = ? AND id = ?')
      .bind(tenant.id, productId)
      .first<{ id: string; name: string; cost_price: number | null; track_inventory: number | null }>();
    if (!product) {
      return c.json<APIResponse<null>>({ success: false, error: 'Producto no encontrado', data: null }, 404);
    }

    const unitCost = Number(product.cost_price) || 0;
    const totalCost = Math.round(unitCost * quantity);
    const now = new Date().toISOString();
    const id = generateId('loss');

    const stmts = [
      c.env.DB
        .prepare(
          `INSERT INTO product_losses (id, tenant_id, product_id, product_name, quantity, unit_cost, total_cost, reason, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, tenant.id, product.id, product.name, quantity, unitCost, totalCost, reason, c.get('clerkUserId') ?? null, now),
    ];
    if (product.track_inventory !== 0) {
      stmts.push(
        c.env.DB
          .prepare('UPDATE products SET stock = ROUND(stock - ?, 3), updated_at = ? WHERE tenant_id = ? AND id = ?')
          .bind(quantity, now, tenant.id, product.id)
      );
    }
    await c.env.DB.batch(stmts);

    const row = await c.env.DB.prepare('SELECT * FROM product_losses WHERE id = ?').bind(id).first<ProductLoss>();
    return c.json<APIResponse<ProductLoss>>({ success: true, data: row! }, 201);
  } catch (error) {
    console.error('[product-losses] Error registrando merma:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo registrar la merma', data: null }, 500);
  }
});

app.get('/', async (c) => {
  const tenant = c.get('tenant');
  try {
    const days = Math.min(Math.max(Number(c.req.query('days')) || 30, 1), 366);
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const { results } = await c.env.DB
      .prepare(
        `SELECT id, product_id, product_name, quantity, unit_cost, total_cost, reason, created_at
         FROM product_losses WHERE tenant_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 500`
      )
      .bind(tenant.id, since)
      .all<ProductLoss>();
    const losses = results ?? [];
    const total_cost = losses.reduce((s, l) => s + (Number(l.total_cost) || 0), 0);
    return c.json<APIResponse<{ losses: ProductLoss[]; total_cost: number }>>({
      success: true,
      data: { losses, total_cost },
    });
  } catch (error) {
    console.error('[product-losses] Error listando merma:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo cargar la merma', data: null }, 500);
  }
});

app.delete('/:id', async (c) => {
  const tenant = c.get('tenant');
  try {
    const loss = await c.env.DB
      .prepare('SELECT * FROM product_losses WHERE tenant_id = ? AND id = ?')
      .bind(tenant.id, c.req.param('id'))
      .first<ProductLoss>();
    if (!loss) {
      return c.json<APIResponse<null>>({ success: false, error: 'Registro no encontrado', data: null }, 404);
    }
    const now = new Date().toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM product_losses WHERE tenant_id = ? AND id = ?').bind(tenant.id, loss.id),
      c.env.DB
        .prepare(
          `UPDATE products SET stock = ROUND(stock + ?, 3), updated_at = ?
           WHERE tenant_id = ? AND id = ? AND COALESCE(track_inventory, 1) = 1`
        )
        .bind(loss.quantity, now, tenant.id, loss.product_id),
    ]);
    return c.json<APIResponse<null>>({ success: true, data: null });
  } catch (error) {
    console.error('[product-losses] Error borrando merma:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo deshacer', data: null }, 500);
  }
});

export default app;
