/**
 * Lo que más usan los tenderos.
 * - POST /api/uso        → el panel del tendero avisa qué página o herramienta abrió.
 * - GET  /api/admin/uso  → resumen para el superadmin (?days=30&store=<id>).
 */
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { FEATURES, colombiaDay, featureKey, isTool } from '../utils/feature-usage';

export const featureUsage = new Hono<AppEnv>();

featureUsage.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{ key?: unknown }>().catch(() => null);
  const section = featureKey(body?.key);
  if (section && !tenant.is_superadmin) {
    await c.env.DB
      .prepare(
        `INSERT INTO feature_usage (tenant_id, day, section, is_team, opens) VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(tenant_id, day, section, is_team) DO UPDATE SET opens = opens + 1`
      )
      .bind(tenant.id, colombiaDay(Date.now()), section, c.get('teamMember') ? 1 : 0)
      .run();
  }
  return c.json({ success: true });
});

/**
 * Lo que dejó registro en la base: sirve también para los días anteriores a esta
 * medición. Textos fijos, sin nada que venga del usuario.
 */
const RECORDS: Array<{ label: string; table: string; where?: string; date?: string }> = [
  { label: 'Ventas registradas', table: 'sales', where: "status != 'cancelada'" },
  { label: 'Ventas fiadas', table: 'sales', where: "status != 'cancelada' AND payment_method = 'credito'" },
  { label: 'Abonos de fiado', table: 'credit_payments' },
  { label: 'Aperturas de caja', table: 'cash_sessions', date: 'opened_at' },
  { label: 'Entradas y salidas de caja', table: 'cash_movements' },
  { label: 'Productos creados', table: 'products' },
  { label: 'Clientes creados', table: 'customers' },
  { label: 'Ofertas creadas', table: 'offers' },
  { label: 'Mermas registradas', table: 'product_losses' },
  { label: 'Compras a proveedores', table: 'purchase_orders' },
  { label: 'Cuentas por pagar', table: 'supplier_bills' },
  { label: 'Autorizaciones pedidas', table: 'approval_requests' },
  { label: 'Informes mensuales descargados', table: 'monthly_report_downloads', date: 'downloaded_at' },
];

interface UsageRow { tenant_id: string; section: string; days: number; owner_opens: number; team_opens: number }

export const featureUsageAdmin = new Hono<AppEnv>();

featureUsageAdmin.get('/', async (c) => {
  if (!c.get('tenant').is_superadmin) {
    return c.json({ success: false, error: 'No tienes permisos para acceder a esta información' }, 403);
  }
  const days = Math.min(Math.max(parseInt(c.req.query('days') || '30', 10) || 30, 1), 365);
  const store = c.req.query('store') || null;
  const since = colombiaDay(Date.now(), days - 1);
  const db = c.env.DB;

  const [profiles, first, usage, activity, ...records] = await db.batch([
    db.prepare('SELECT * FROM user_profiles WHERE COALESCE(is_superadmin, 0) = 0'),
    db.prepare('SELECT MIN(day) AS day FROM feature_usage'),
    db
      .prepare(
        `SELECT tenant_id, section, COUNT(DISTINCT day) AS days,
                SUM(CASE WHEN is_team = 0 THEN opens ELSE 0 END) AS owner_opens,
                SUM(CASE WHEN is_team = 1 THEN opens ELSE 0 END) AS team_opens
         FROM feature_usage WHERE day >= ? GROUP BY tenant_id, section`
      )
      .bind(since),
    db
      .prepare('SELECT tenant_id, COUNT(DISTINCT day) AS days FROM feature_usage WHERE day >= ? GROUP BY tenant_id')
      .bind(since),
    ...RECORDS.map((r) =>
      db
        .prepare(
          `SELECT tenant_id, COUNT(*) AS n FROM ${r.table}
           WHERE date(${r.date ?? 'created_at'}, '-5 hours') >= ?${r.where ? ` AND ${r.where}` : ''} GROUP BY tenant_id`
        )
        .bind(since)
    ),
  ]);

  const stores = (profiles.results as unknown as Array<Record<string, string | null>>)
    .map((p) => ({ id: String(p.id), name: p.store_name || p.full_name || p.email || 'Sin nombre' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const known = new Set(stores.map((s) => s.id));
  const counts = (id: string) => known.has(id) && (!store || id === store);
  const rows = (usage.results as unknown as UsageRow[]).filter((r) => known.has(r.tenant_id) && FEATURES[r.section]);

  const features = Object.entries(FEATURES).map(([key, label]) => {
    const own = rows.filter((r) => r.section === key && counts(r.tenant_id));
    const sum = (f: 'days' | 'owner_opens' | 'team_opens') => own.reduce((n, r) => n + Number(r[f]), 0);
    return {
      key, label, tool: isTool(key), stores: own.length,
      days: sum('days'), owner_opens: sum('owner_opens'), team_opens: sum('team_opens'),
    };
  });
  // Primero lo que usan más tiendas; entre iguales, lo que usan más días. Las
  // aperturas desempatan: la caja queda abierta todo el día y suma pocas.
  features.sort((a, b) =>
    b.stores - a.stores || b.days - a.days ||
    (b.owner_opens + b.team_opens) - (a.owner_opens + a.team_opens) || a.label.localeCompare(b.label, 'es')
  );

  const activeDays = new Map(
    (activity.results as unknown as Array<{ tenant_id: string; days: number }>).map((r) => [r.tenant_id, r.days])
  );

  return c.json({
    success: true,
    data: {
      days,
      started_on: (first.results[0] as { day: string | null } | undefined)?.day ?? null,
      features,
      records: RECORDS.map((r, i) => {
        const own = (records[i].results as unknown as Array<{ tenant_id: string; n: number }>)
          .filter((x) => counts(x.tenant_id));
        return { label: r.label, stores: own.length, count: own.reduce((n, x) => n + Number(x.n), 0) };
      }).sort((a, b) => b.stores - a.stores || b.count - a.count),
      stores: stores.map((s) => ({
        ...s,
        active_days: activeDays.get(s.id) ?? 0,
        top: rows
          .filter((r) => r.tenant_id === s.id)
          .sort((a, b) => b.days - a.days || (b.owner_opens + b.team_opens) - (a.owner_opens + a.team_opens))
          .slice(0, 3)
          .map((r) => FEATURES[r.section]),
      })).sort((a, b) => b.active_days - a.active_days),
    },
  });
});
