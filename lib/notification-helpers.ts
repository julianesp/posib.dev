import { Notification } from './types';
import { formatCurrency } from './utils';
import type { GetTokenFn } from './cloudflare-api';
import { getProducts, getCustomers, getSales, getDianThresholds, getSelectedTenantId, getPayables, getApprovalRequests, type DianThresholds } from './cloudflare-api';
import { getExpiringProductsList } from './dashboard-helpers';
import { getDebtorCustomers } from './cloudflare-credit-helpers';
import { REWARD_CONSTANTS } from './loyalty-helpers';
import { checkSubscriptionStatus } from './subscription-helpers';

/**
 * Obtiene pedidos de la tienda online pendientes por atender.
 *
 * Un pedido web es una venta cuyo sale_number empieza con "WEB-" (los crea el
 * endpoint POST /api/storefront/orders/:slug del Worker). "Pendiente" =
 * status 'pendiente' (aún no despachado). Mismo criterio que la página
 * app/dashboard/web-orders. El aviso instantáneo real llega por Telegram; esta
 * notificación es el respaldo dentro de la app.
 */
async function getWebOrderNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const sales = await getSales(getToken);

    const pendingWebOrders = sales.filter(
      (s) => s.sale_number?.startsWith('WEB-') && s.status === 'pendiente'
    );

    if (pendingWebOrders.length === 0) return [];

    const n = pendingWebOrders.length;
    return [{
      // El id incluye el conteo a propósito: si llega un pedido nuevo (n cambia),
      // el id cambia y la notificación vuelve a considerarse "sin ver", así la
      // campana vuelve a pulsar/sonar aunque el tendero ya hubiera visto el aviso
      // anterior. Ver el registro de "vistas" en lib/seen-notifications.ts.
      id: `web-orders-pending-${n}`,
      type: 'sale',
      title: 'Pedidos de la tienda online',
      message: `${n} pedido${n > 1 ? 's' : ''} de tu tienda online por atender`,
      link: '/dashboard/web-orders',
      count: n,
      timestamp: new Date(),
    }];
  } catch (error) {
    console.error('Error getting web order notifications:', error);
    return [];
  }
}

/**
 * Obtiene productos con stock bajo
 */
async function getLowStockNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const products = await getProducts(getToken);

    const lowStockProducts = products.filter(
      (p) => p.stock > 0 && p.stock <= (p.min_stock || 5)
    );

    if (lowStockProducts.length === 0) return [];

    return [{
      id: 'low-stock',
      type: 'stock',
      title: 'Stock Bajo',
      message: `${lowStockProducts.length} producto${lowStockProducts.length > 1 ? 's' : ''} con stock bajo`,
      link: '/dashboard/inventory',
      count: lowStockProducts.length,
      timestamp: new Date(),
    }];
  } catch (error) {
    console.error('Error getting low stock notifications:', error);
    return [];
  }
}

/**
 * Obtiene productos próximos a vencer (dentro de 30 días)
 */
async function getExpirationNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const expiringProducts = await getExpiringProductsList(getToken);

    if (expiringProducts.length === 0) return [];

    return [{
      id: 'expiring-products',
      type: 'expiration',
      title: 'Productos por Vencer',
      message: `${expiringProducts.length} producto${expiringProducts.length > 1 ? 's' : ''} próximo${expiringProducts.length > 1 ? 's' : ''} a vencer`,
      link: '/dashboard/products',
      count: expiringProducts.length,
      timestamp: new Date(),
    }];
  } catch (error) {
    console.error('Error getting expiration notifications:', error);
    return [];
  }
}

/**
 * Obtiene clientes con cuentas por cobrar (deuda pendiente)
 */
async function getDebtNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const debtors = await getDebtorCustomers(getToken);

    if (debtors.length === 0) return [];

    return [{
      id: 'pending-debts',
      type: 'debt',
      title: 'Cuentas por Cobrar',
      message: `${debtors.length} cliente${debtors.length > 1 ? 's' : ''} con deuda pendiente`,
      link: '/dashboard/debtors',
      count: debtors.length,
      timestamp: new Date(),
    }];
  } catch (error) {
    console.error('Error getting debt notifications:', error);
    return [];
  }
}

/**
 * Pagos a proveedores vencidos o que vencen hoy o mañana (cuentas por pagar).
 * Un empleado sin permiso recibe 403 y simplemente no ve este aviso.
 */
async function getPayablesNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const { bills } = await getPayables(getToken);
    const urgent = bills.filter((b) => b.days_until_due != null && b.days_until_due <= 1);
    if (urgent.length === 0) return [];
    const overdue = urgent.filter((b) => (b.days_until_due ?? 0) < 0).length;
    const total = formatCurrency(urgent.reduce((s, b) => s + b.pending, 0));
    const n = urgent.length;
    const plural = (k: number, word: string) => `${k} ${word}${k > 1 ? 's' : ''}`;
    return [{
      // Con los conteos en el id: una cuenta nueva por vencer vuelve a avisar.
      id: `payables-due-${n}-${overdue}`,
      type: 'debt',
      title: 'Pagos a proveedores',
      message:
        overdue > 0
          ? `${plural(overdue, 'pago')} vencido${overdue > 1 ? 's' : ''}${n > overdue ? ` y ${n - overdue} por vencer` : ''}: ${total}`
          : `${plural(n, 'pago')} para hoy o mañana: ${total}`,
      link: '/dashboard/payables',
      count: n,
      timestamp: new Date(),
    }];
  } catch {
    return [];
  }
}

/**
 * Obtiene clientes que pueden canjear puntos
 */
async function getLoyaltyNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const customers = await getCustomers(getToken);

    const eligibleCustomers = customers.filter(
      (c) => (c.loyalty_points || 0) >= REWARD_CONSTANTS.POINTS_FOR_DISCOUNT
    );

    if (eligibleCustomers.length === 0) return [];

    return [{
      id: 'loyalty-eligible',
      type: 'loyalty',
      title: 'Clientes con Descuento Disponible',
      message: `${eligibleCustomers.length} cliente${eligibleCustomers.length > 1 ? 's' : ''} puede${eligibleCustomers.length > 1 ? 'n' : ''} canjear descuento`,
      link: '/dashboard/customers',
      count: eligibleCustomers.length,
      timestamp: new Date(),
    }];
  } catch (error) {
    console.error('Error getting loyalty notifications:', error);
    return [];
  }
}

/**
 * Obtiene notificaciones de suscripción próxima a vencer
 */
async function getSubscriptionNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const subStatus = await checkSubscriptionStatus(getToken);

    // Si está en trial y le quedan menos de 3 días
    if (
      subStatus.status === 'trial' &&
      subStatus.daysLeft !== undefined &&
      subStatus.daysLeft <= 3
    ) {
      return [{
        id: 'trial-ending',
        type: 'subscription',
        title: 'Período de Prueba Próximo a Vencer',
        message: `Tu prueba vence en ${subStatus.daysLeft} día${subStatus.daysLeft !== 1 ? 's' : ''}`,
        link: '/dashboard/subscription',
        count: subStatus.daysLeft,
        timestamp: new Date(),
      }];
    }

    // Si la suscripción expiró
    if (subStatus.status === 'expired') {
      return [{
        id: 'subscription-expired',
        type: 'subscription',
        title: 'Suscripción Expirada',
        message: 'Tu suscripción ha expirado. Renueva para continuar usando el sistema.',
        link: '/dashboard/subscription',
        timestamp: new Date(),
      }];
    }

    return [];
  } catch (error) {
    console.error('Error getting subscription notifications:', error);
    return [];
  }
}

/**
 * Tope de facturación electrónica de la DIAN (3.500 UVT de ventas en el año).
 * El id incluye año y nivel: al subir de nivel (aviso → importante → obligado)
 * o al cambiar de año vuelve a quedar "sin ver" y la campana pulsa de nuevo.
 * El Worker responde 403 a quien no puede ver reportes: entonces no hay aviso.
 */
// La campana consulta cada 5 minutos y las ventas del año cambian despacio:
// basta con recalcular una vez por hora (por tienda).
const DIAN_CACHE_MS = 60 * 60 * 1000;
let dianCache: { tenantId: string | null; at: number; data: DianThresholds } | null = null;

/** Tras marcar "ya facturo electrónicamente", para que la campana lo refleje en la próxima consulta. */
export function clearDianNotificationCache() {
  dianCache = null;
}

async function getDianNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const tenantId = getSelectedTenantId();
    if (!dianCache || dianCache.tenantId !== tenantId || Date.now() - dianCache.at > DIAN_CACHE_MS) {
      dianCache = { tenantId, at: Date.now(), data: await getDianThresholds(getToken) };
    }
    const d = dianCache.data;
    if (d.alreadyInvoicing || d.level === 'ok') return [];

    const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
    const title =
      d.level === 'obligado'
        ? 'Debes facturar electrónicamente'
        : d.level === 'importante'
          ? 'Importante: estás cerca del tope de la DIAN'
          : 'Te acercas al tope de la DIAN';
    const message =
      d.level === 'obligado'
        ? d.previousYear.exceeded
          ? `En ${d.previousYear.year} superaste el tope de ventas: la DIAN te exige factura electrónica.`
          : `Superaste ${cop(d.eInvoiceCap)} en ventas de ${d.year}: la DIAN te exige factura electrónica.`
        : `Llevas ${cop(d.yearSales)} vendidos en ${d.year}; te quedan ${cop(d.remaining)} para el tope de facturación electrónica.`;

    return [{
      id: `dian-${d.year}-${d.level}`,
      type: 'system',
      title,
      message,
      link: '/dashboard',
      timestamp: new Date(),
    }];
  } catch {
    return [];
  }
}

/**
 * Lo que un empleado le pidió autorizar al dueño y sigue pendiente. Una por
 * solicitud (id propio): cada solicitud nueva vuelve a sonar. Va aparte de
 * getAllNotifications porque se consulta más seguido y solo para el dueño.
 */
export async function getApprovalNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  const pending = (await getApprovalRequests(getToken, 'pending')) ?? [];
  return pending.map((r) => ({
    id: `approval-${r.id}`,
    type: 'approval',
    title: `${r.requester_name} pide tu autorización`,
    message: r.summary,
    link: '/dashboard/autorizaciones',
    timestamp: new Date(r.created_at),
  }));
}

/**
 * Obtiene todas las notificaciones del sistema
 */
export async function getAllNotifications(getToken: GetTokenFn): Promise<Notification[]> {
  try {
    const [dianNotifs, webOrderNotifs, stockNotifs, expirationNotifs, debtNotifs, payablesNotifs, loyaltyNotifs, subNotifs] = await Promise.all([
      getDianNotifications(getToken),
      getWebOrderNotifications(getToken),
      getLowStockNotifications(getToken),
      getExpirationNotifications(getToken),
      getDebtNotifications(getToken),
      getPayablesNotifications(getToken),
      getLoyaltyNotifications(getToken),
      getSubscriptionNotifications(getToken),
    ]);

    // Topes DIAN y pedidos web primero: el uno tiene consecuencias legales y el
    // otro requiere acción rápida (despachar al cliente).
    return [...dianNotifs, ...webOrderNotifs, ...stockNotifs, ...expirationNotifs, ...payablesNotifs, ...debtNotifs, ...loyaltyNotifs, ...subNotifs];
  } catch (error) {
    console.error('Error getting notifications:', error);
    return [];
  }
}
