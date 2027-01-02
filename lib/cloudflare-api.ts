/**
 * Cloudflare Workers API Client
 *
 * Este módulo reemplaza las llamadas directas a Firebase/Firestore
 * por llamadas HTTP a nuestra API de Cloudflare Workers.
 *
 * Uso:
 * import { getProducts, createProduct } from '@/lib/cloudflare-api';
 *
 * const products = await getProducts(getToken);
 */

import type { PurchaseOrderWithItems } from '@/lib/types';
import type { BusinessTypeId } from '@/lib/business-types';

// URL base de la API de Cloudflare Workers
const API_BASE_URL = process.env.NEXT_PUBLIC_CLOUDFLARE_API_URL || 'https://tienda-pos-api.julii1295.workers.dev';

/** URL base de la API (para chequeos que no pasan por fetchAPI, p. ej. GET /health). */
export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

/**
 * Tipo para la función que obtiene el token de Clerk
 */
export type GetTokenFn = () => Promise<string | null>;

/**
 * Response estándar de la API
 */
interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/**
 * Error de la API que conserva el código de estado HTTP. Permite a quien llama
 * distinguir, por ejemplo, un 402 (suscripción requerida) de un fallo de red o
 * de autenticación, en lugar de tratar toda excepción por igual.
 */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** La acción quedó como solicitud pendiente de que el dueño la autorice. */
export class ApprovalRequestedError extends ApiError {
  constructor() {
    super('Quedó pendiente: se le pidió autorización al dueño de la tienda. Cuando la apruebe, el cambio se hace solo.', 202);
    this.name = 'ApprovalRequestedError';
  }
}

/**
 * Pregunta al empleado si quiere pedir autorización (con el motivo) y, si
 * acepta, crea la solicitud con la petición EXACTA que se le negó.
 */
async function offerApprovalRequest(
  endpoint: string,
  options: RequestInit,
  message: string,
  getToken: GetTokenFn,
): Promise<boolean> {
  try {
    const { default: Swal } = await import('sweetalert2');
    const answer = await Swal.fire({
      icon: 'info',
      title: 'Necesita autorización del dueño',
      text: message,
      input: 'textarea',
      inputLabel: '¿Por qué lo necesitas?',
      inputPlaceholder: 'Ej.: el cliente devolvió el producto',
      inputValidator: (v) => (!v || !v.trim() ? 'Escribe el motivo para el dueño' : undefined),
      showCancelButton: true,
      confirmButtonText: 'Pedir autorización',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    });
    if (!answer.isConfirmed) return false;

    let body: unknown = undefined;
    if (typeof options.body === 'string' && options.body) {
      try { body = JSON.parse(options.body); } catch { body = undefined; }
    }
    await fetchAPI('/api/approvals', getToken, {
      method: 'POST',
      body: JSON.stringify({
        method: (options.method || 'GET').toUpperCase(),
        path: endpoint.split('?')[0],
        body,
        reason: String(answer.value).trim(),
      }),
    });
    await Swal.fire({
      icon: 'success',
      title: 'Solicitud enviada',
      text: 'El dueño recibió tu solicitud. Cuando la apruebe, el cambio se hace solo y te sale un aviso aquí.',
      confirmButtonText: 'Entendido',
    });
    return true;
  } catch (error) {
    console.error('[approvals] No se pudo enviar la solicitud:', error);
    return false;
  }
}

/**
 * Get the selected tenant ID from localStorage
 */
export function getSelectedTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('selected_tenant_id');
}

/** Cabeceras para las rutas propias de Next (/api/ai/...): JSON + tienda activa. */
export function tenantHeaders(): Record<string, string> {
  const tenantId = getSelectedTenantId();
  return {
    'Content-Type': 'application/json',
    ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}),
  };
}

/**
 * Set the selected tenant ID in localStorage
 */
export function setSelectedTenantId(tenantId: string | null) {
  if (typeof window === 'undefined') return;
  const previous = localStorage.getItem('selected_tenant_id');
  if (tenantId) {
    localStorage.setItem('selected_tenant_id', tenantId);
  } else {
    localStorage.removeItem('selected_tenant_id');
  }
  // Al cambiar de tenant, el perfil cacheado ya no aplica.
  if (previous !== tenantId) {
    invalidateUserProfileCache();
  }
}

/**
 * Realizar petición HTTP a la API
 */
async function fetchAPI<T = unknown>(
  endpoint: string,
  getToken: GetTokenFn,
  options: RequestInit = {},
  skipTenant = false
): Promise<T> {
  try {
    // Obtener token JWT de Clerk
    const token = await getToken();

    if (!token) {
      throw new Error('No se pudo obtener el token de autenticación');
    }

    // Configurar headers
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Content-Type', 'application/json');

    // Agregar tenant ID si está seleccionado (omitir en operaciones globales de superadmin)
    if (!skipTenant) {
      const tenantId = getSelectedTenantId();
      if (tenantId) {
        headers.set('X-Tenant-ID', tenantId);
      }
    }

    // Realizar petición
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    // Intentar parsear JSON - si falla, obtener texto para mensaje de error
    let data: APIResponse<T> | undefined;
    try {
      data = await response.json();
    } catch (err) {
      // respuesta no JSON (p. ej. vacío), construir un mensaje legible
      const text = await response.text().catch(() => '');
      if (!response.ok) {
        throw new ApiError(text || `Error ${response.status}: ${response.statusText || response.status}`, response.status);
      }
      // Si está todo ok pero no hay JSON (común en DELETE), retornar vacío
      // Para operaciones como DELETE que devuelven void
      return undefined as unknown as T;
    }

    // Para DELETE y otras operaciones que retornan void, data puede ser undefined
    // Solo validar si la operación falló
    if (!response.ok) {
      // Si no hay data pero falló, construir error
      if (!data) {
        throw new ApiError(`Error ${response.status}: ${response.statusText || response.status}`, response.status);
      }
    }

    // Si no hay data pero response.ok es true, es una operación exitosa sin body
    if (!data && response.ok) {
      return undefined as unknown as T;
    }

    // Manejar errores: construir mensaje seguro incluso si data.error es undefined o un objeto
    if (!response.ok || (data && !data.success)) {
      let msg = '';
      if (data && typeof data.error === 'string' && data.error.trim()) msg = data.error;
      else if (data && typeof data.message === 'string' && data.message.trim()) msg = data.message;
      else if (data) msg = JSON.stringify(data);
      msg = msg || `Error ${response.status}: ${response.statusText || response.status}`;

      // Un empleado intentó algo que necesita autorización del dueño: se le
      // ofrece pedirla ahí mismo (ver routes/approvals.ts en el Worker).
      const canRequest = !!(data as { can_request_approval?: boolean } | undefined)?.can_request_approval;
      if (response.status === 403 && canRequest && typeof window !== 'undefined') {
        const sent = await offerApprovalRequest(endpoint, options, msg, getToken);
        if (sent) throw new ApprovalRequestedError();
      }
      throw new ApiError(msg, response.status);
    }

    return data?.data as T;
  } catch (error) {
    console.error(`API Error (${endpoint}):`, error);
    throw error;
  }
}

// ============================================
// CACHÉ DE LECTURAS (reduce consumo de D1)
// ============================================
//
// Varias pantallas y el panel de notificaciones piden las MISMAS listas
// (productos, ventas, clientes) varias veces en la misma carga o dentro de una
// misma tanda de notificaciones. Sin caché, cada llamada lee la tabla completa
// en D1 y agota el cupo diario del plan gratuito. Cacheamos por TENANT con un
// TTL corto y deduplicamos las peticiones en vuelo, así las llamadas casi
// simultáneas comparten una sola ida al Worker. El TTL es corto a propósito:
// tras crear/editar/borrar se invalida la caché correspondiente (ver más abajo),
// y aun sin invalidar, los datos se refrescan en segundos.
const LIST_CACHE_TTL_MS = 30_000;

interface ListCacheEntry<T> {
  tenantId: string | null;
  data: T;
  at: number;
}

function createCachedList<T>(endpoint: string, ttlMs = LIST_CACHE_TTL_MS) {
  let cache: ListCacheEntry<T> | null = null;
  let inflight: { tenantId: string | null; promise: Promise<T> } | null = null;
  // Sube en cada invalidate(): una lectura que empezó antes (p. ej. la lista con
  // la venta que se acaba de borrar) no debe guardar sus datos viejos en caché.
  let generation = 0;

  const load = async (
    getToken: GetTokenFn,
    options: { force?: boolean } = {}
  ): Promise<T> => {
    const tenantId = getSelectedTenantId();
    const now = Date.now();

    if (
      !options.force &&
      cache &&
      cache.tenantId === tenantId &&
      now - cache.at < ttlMs
    ) {
      return cache.data;
    }

    if (!options.force && inflight && inflight.tenantId === tenantId) {
      return inflight.promise;
    }

    const startedAt = generation;
    const promise = fetchAPI<T>(endpoint, getToken)
      .then((data) => {
        if (startedAt === generation) cache = { tenantId, data, at: Date.now() };
        return data;
      })
      .finally(() => {
        if (inflight?.promise === promise) inflight = null;
      });

    inflight = { tenantId, promise };
    return promise;
  };

  const invalidate = () => {
    generation++;
    cache = null;
    inflight = null;
  };

  return { load, invalidate };
}

const _productsCache = createCachedList<Product[]>('/api/products');
const _salesCache = createCachedList<Sale[]>('/api/sales');
const _customersCache = createCachedList<Customer[]>('/api/customers');

// ============================================
// PRODUCTOS
// ============================================

export interface Product {
  id: string;
  tenant_id: string;
  barcode?: string;
  name: string;
  description?: string;
  category_id?: string;
  supplier_id?: string;
  cost_price: number;
  sale_price: number;
  stock: number;
  min_stock: number;
  expiration_date?: string;
  image_url?: string;
  images?: string;

  // Campos para venta por unidades (ej: huevos sueltos de una cubeta)
  sell_by_unit?: boolean;  // Permite venta por unidad
  units_per_package?: number;  // Unidades por paquete (ej: 30 huevos por cubeta)
  unit_name?: string;  // Nombre de la unidad (ej: 'huevo', 'gramo')
  package_name?: string;  // Nombre del paquete (ej: 'cubeta', 'caja')
  price_per_unit?: number;  // Precio por unidad suelta

  // Venta por peso (migración 038): precio, costo y stock por kg o lb. Ver lib/weight.ts
  sold_by_weight?: boolean | number;
  weight_unit?: 'kg' | 'lb';

  // Campos tipo Siigo / facturación electrónica (migración 027)
  tax_rate?: number;  // % de impuesto (0, 5, 19; 8 = INC). El precio de venta YA lo incluye
  tax_label?: string;  // Texto del impuesto tal como viene de Siigo (ej. "IVA 19%")
  sale_price_2?: number;  // Segundo precio de venta (lista 2 de Siigo, ej. mayorista)
  factory_reference?: string;  // Referencia de fábrica
  online_price?: number | null;  // Precio propio en la tienda online (migración 049). Ver lib/online-price.ts
  track_inventory?: number | boolean;  // 0 = se vende aunque no tenga stock (no se controla inventario)
  is_active?: number | boolean;  // 0 = inactivo (no aparece en el POS)

  created_at: string;
  updated_at: string;
}

export async function getProducts(
  getToken: GetTokenFn,
  options: { force?: boolean } = {}
): Promise<Product[]> {
  return _productsCache.load(getToken, options);
}

/** Invalida la caché de productos (llamar tras crear/editar/borrar/mover stock). */
export function invalidateProductsCache() {
  _productsCache.invalidate();
}

export async function getProductById(id: string, getToken: GetTokenFn): Promise<Product> {
  return fetchAPI<Product>(`/api/products/${id}`, getToken);
}

export async function createProduct(data: Partial<Product>, getToken: GetTokenFn): Promise<Product> {
  const result = await fetchAPI<Product>('/api/products', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  invalidateProductsCache();
  return result;
}

export async function updateProduct(id: string, data: Partial<Product>, getToken: GetTokenFn): Promise<Product> {
  const result = await fetchAPI<Product>(`/api/products/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  invalidateProductsCache();
  return result;
}

export interface ImportProductRow {
  barcode?: string | null;
  name: string;
  description?: string | null;
  category_name?: string | null;
  sale_price: number;
  sale_price_2?: number | null;
  cost_price?: number;
  stock?: number;
  min_stock?: number;
  tax_rate?: number;
  tax_label?: string | null;
  factory_reference?: string | null;
  track_inventory?: boolean;
  is_active?: boolean;
  /** Presentación del archivo ("caja", "paca"...); solo al crear. */
  package_name?: string;
}

export interface ImportProductsResult {
  created: number;
  updated: number;
  skipped: number;
  categoriesCreated: number;
  /** De los que ya existían, cuántos se reconocieron por nombre (no por código). */
  matchedByName?: number;
  /** Reconocidos por nombre: fila del archivo → producto de posib. */
  nameMatches?: Array<{ code: string; name: string; existing_name: string; code_added: boolean }>;
  /** Nombres que en posib tienen varios productos: se crean aparte. */
  ambiguous?: Array<{ code: string; name: string; count: number }>;
  errors: Array<{ code: string; name: string; error: string }>;
}

/**
 * Meses ('YYYY-MM') cuyo informe mensual de ventas ya descargó la tienda.
 * Devuelve null si no se pudo consultar (el llamador usa lo guardado en el navegador).
 */
export async function getMonthlyReportDownloads(getToken: GetTokenFn): Promise<string[] | null> {
  try {
    const data = await fetchAPI<{ months: string[] }>('/api/monthly-reports/downloads', getToken);
    return data.months ?? [];
  } catch {
    return null;
  }
}

/** Registra que la tienda descargó el informe de ese mes (no falla si no se puede). */
export async function markMonthlyReportDownloaded(month: string, getToken: GetTokenFn): Promise<void> {
  try {
    await fetchAPI('/api/monthly-reports/downloads', getToken, {
      method: 'POST',
      body: JSON.stringify({ month }),
    });
  } catch (error) {
    console.warn('No se pudo registrar la descarga del informe:', error);
  }
}

/** Importa una tanda (máx. 500) de productos. Ver POST /api/products/import del Worker. */
export async function importProducts(
  products: ImportProductRow[],
  updateExisting: boolean,
  getToken: GetTokenFn,
  /** true: solo revisa qué pasaría, sin guardar nada. */
  dryRun = false,
): Promise<ImportProductsResult> {
  const result = await fetchAPI<ImportProductsResult>('/api/products/import', getToken, {
    method: 'POST',
    body: JSON.stringify({ products, update_existing: updateExisting, dry_run: dryRun }),
  });
  if (!dryRun) invalidateProductsCache();
  return result;
}

export async function deleteProduct(id: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI<void>(`/api/products/${id}`, getToken, {
    method: 'DELETE',
  });
  invalidateProductsCache();
}

export async function checkProductHasSales(id: string, getToken: GetTokenFn): Promise<{ hasSales: boolean; salesCount: number }> {
  return fetchAPI<{ hasSales: boolean; salesCount: number }>(`/api/products/${id}/has-sales`, getToken);
}

/**
 * Fusiona productos repetidos: suma el stock de los duplicados al principal,
 * reasigna el historial (ventas, movimientos, órdenes) hacia el principal y
 * elimina los duplicados. Ver `POST /api/products/merge` en el Worker.
 */
export async function mergeProducts(
  primaryId: string,
  duplicateIds: string[],
  getToken: GetTokenFn
): Promise<{ product: Product | null; mergedCount: number }> {
  return fetchAPI<{ product: Product | null; mergedCount: number }>(
    '/api/products/merge',
    getToken,
    {
      method: 'POST',
      body: JSON.stringify({ primaryId, duplicateIds }),
    }
  );
}

export async function searchProducts(query: string, getToken: GetTokenFn): Promise<Product[]> {
  return fetchAPI<Product[]>(`/api/products/search?q=${encodeURIComponent(query)}`, getToken);
}

export async function getLowStockProducts(getToken: GetTokenFn): Promise<Product[]> {
  return fetchAPI<Product[]>('/api/products/low-stock', getToken);
}

// ============================================
// CLIENTES
// ============================================

export interface Customer {
  id: string;
  tenant_id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  id_number?: string;
  loyalty_points: number;
  current_debt?: number;
  credit_limit?: number;
  /** 1 = aceptó recordatorios de fiado por WhatsApp (el Worker pone la fecha). */
  whatsapp_opt_in?: number;
  whatsapp_opt_in_at?: string | null;
  /** 1 = aceptó saludos y ofertas por WhatsApp, p. ej. "te extrañamos" (migración 051). */
  whatsapp_promo_opt_in?: number;
  whatsapp_promo_opt_in_at?: string | null;
  whatsapp_promo_opt_out_at?: string | null;
  created_at: string;
  updated_at: string;
}

export async function getCustomers(
  getToken: GetTokenFn,
  options: { force?: boolean } = {}
): Promise<Customer[]> {
  return _customersCache.load(getToken, options);
}

/** Invalida la caché de clientes (llamar tras crear/editar/borrar cliente o al cambiar su deuda). */
export function invalidateCustomersCache() {
  _customersCache.invalidate();
}

export async function getCustomerById(id: string, getToken: GetTokenFn): Promise<Customer> {
  return fetchAPI<Customer>(`/api/customers/${id}`, getToken);
}

export async function createCustomer(data: Partial<Customer>, getToken: GetTokenFn): Promise<Customer> {
  const result = await fetchAPI<Customer>('/api/customers', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  invalidateCustomersCache();
  return result;
}

export async function updateCustomer(id: string, data: Partial<Customer>, getToken: GetTokenFn): Promise<Customer> {
  const result = await fetchAPI<Customer>(`/api/customers/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  invalidateCustomersCache();
  return result;
}

export async function deleteCustomer(id: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI<void>(`/api/customers/${id}`, getToken, {
    method: 'DELETE',
  });
  invalidateCustomersCache();
}

/**
 * Une un cliente repetido (`id`) con otro (`intoId`): el Worker le pasa las
 * ventas, abonos, deuda y puntos, y borra el repetido.
 */
export async function mergeCustomer(id: string, intoId: string, getToken: GetTokenFn): Promise<Customer> {
  const result = await fetchAPI<Customer>(`/api/customers/${id}/merge`, getToken, {
    method: 'POST',
    body: JSON.stringify({ into: intoId }),
  });
  invalidateCustomersCache();
  return result;
}

// ============================================
// CATEGORÍAS
// ============================================

export interface Category {
  id: string;
  tenant_id: string;
  name: string;
  description?: string;
  color?: string;
  created_at: string;
  updated_at: string;
}

export async function getCategories(getToken: GetTokenFn): Promise<Category[]> {
  return fetchAPI<Category[]>('/api/categories', getToken);
}

export async function getCategoryById(id: string, getToken: GetTokenFn): Promise<Category> {
  return fetchAPI<Category>(`/api/categories/${id}`, getToken);
}

export async function createCategory(data: Partial<Category>, getToken: GetTokenFn): Promise<Category> {
  return fetchAPI<Category>('/api/categories', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCategory(id: string, data: Partial<Category>, getToken: GetTokenFn): Promise<Category> {
  return fetchAPI<Category>(`/api/categories/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteCategory(id: string, getToken: GetTokenFn): Promise<void> {
  return fetchAPI<void>(`/api/categories/${id}`, getToken, {
    method: 'DELETE',
  });
}

// ============================================
// PROVEEDORES
// ============================================

export interface Supplier {
  id: string;
  tenant_id: string;
  name: string;
  contact_name?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  notes?: string;
  tax_id?: string;
  payment_type: 'contado' | 'credito';
  credit_days: number;
  credit_limit: number;
  current_debt: number;
  default_discount: number;
  visit_day?: string;
  website?: string;
  whatsapp?: string;
  business_hours?: string;
  rating?: number;
  status: 'activo' | 'inactivo' | 'suspendido';
  delivery_days: number;
  minimum_order: number;
  total_purchased: number;
  last_purchase_date?: string;
  created_at: string;
  updated_at: string;
}

export async function getSuppliers(getToken: GetTokenFn): Promise<Supplier[]> {
  return fetchAPI<Supplier[]>('/api/suppliers', getToken);
}

export async function getSupplierById(id: string, getToken: GetTokenFn): Promise<Supplier> {
  return fetchAPI<Supplier>(`/api/suppliers/${id}`, getToken);
}

export async function createSupplier(data: Partial<Supplier>, getToken: GetTokenFn): Promise<Supplier> {
  return fetchAPI<Supplier>('/api/suppliers', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateSupplier(id: string, data: Partial<Supplier>, getToken: GetTokenFn): Promise<Supplier> {
  return fetchAPI<Supplier>(`/api/suppliers/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteSupplier(id: string, getToken: GetTokenFn): Promise<void> {
  return fetchAPI<void>(`/api/suppliers/${id}`, getToken, {
    method: 'DELETE',
  });
}

export interface SupplierStats {
  supplier_name: string;
  total_products: number;
  total_purchased: number;
  current_debt: number;
  credit_available: number;
  purchase_orders_count: number;
  last_purchase_date?: string;
  status: string;
  rating?: number;
}

// export async function getSuppliers(getToken: GetTokenFn): Promise<Supplier[]> {
//   return fetchAPI<Supplier[]>('/api/suppliers', getToken);
// }

// export async function getSupplierById(id: string, getToken: GetTokenFn): Promise<Supplier> {
//   return fetchAPI<Supplier>(`/api/suppliers/${id}`, getToken);
// }

// export async function createSupplier(data: Partial<Supplier>, getToken: GetTokenFn): Promise<Supplier> {
//   return fetchAPI<Supplier>('/api/suppliers', getToken, {
//     method: 'POST',
//     body: JSON.stringify(data),
//   });
// }

// export async function updateSupplier(id: string, data: Partial<Supplier>, getToken: GetTokenFn): Promise<Supplier> {
//   return fetchAPI<Supplier>(`/api/suppliers/${id}`, getToken, {
//     method: 'PUT',
//     body: JSON.stringify(data),
//   });
// }

// export async function deleteSupplier(id: string, getToken: GetTokenFn): Promise<void> {
//   return fetchAPI<void>(`/api/suppliers/${id}`, getToken, {
//     method: 'DELETE',
//   });
// }

export async function getSupplierProducts(id: string, getToken: GetTokenFn): Promise<Product[]> {
  return fetchAPI<Product[]>(`/api/suppliers/${id}/products`, getToken);
}

export async function getSupplierStats(id: string, getToken: GetTokenFn): Promise<SupplierStats> {
  return fetchAPI<SupplierStats>(`/api/suppliers/${id}/stats`, getToken);
}

// ============================================
// PURCHASE ORDERS
// ============================================

export interface PurchaseOrderItem {
  id?: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  subtotal?: number;
}

export interface PurchaseOrder {
  id: string;
  tenant_id: string;
  user_profile_id: string;
  supplier_id: string;
  order_number: string;
  status: 'pendiente' | 'recibida' | 'cancelada';
  order_date: string;
  expected_date?: string;
  received_date?: string;
  subtotal: number;
  tax: number;
  total: number;
  notes?: string;
  created_at: string;
  updated_at: string;
  items?: PurchaseOrderItem[];
}

export async function getPurchaseOrders(getToken: GetTokenFn): Promise<PurchaseOrderWithItems[]> {
  return fetchAPI<PurchaseOrderWithItems[]>('/api/purchase-orders', getToken);
}

export async function getPurchaseOrderById(id: string, getToken: GetTokenFn): Promise<PurchaseOrder> {
  return fetchAPI<PurchaseOrder>(`/api/purchase-orders/${id}`, getToken);
}

export async function getPurchaseOrdersBySupplier(supplierId: string, getToken: GetTokenFn): Promise<PurchaseOrderWithItems[]> {
  return fetchAPI<PurchaseOrderWithItems[]>(`/api/purchase-orders/supplier/${supplierId}`, getToken);
}

export async function createPurchaseOrder(data: Partial<PurchaseOrder>, getToken: GetTokenFn): Promise<PurchaseOrder> {
  return fetchAPI<PurchaseOrder>('/api/purchase-orders', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePurchaseOrder(id: string, data: Partial<PurchaseOrder>, getToken: GetTokenFn): Promise<PurchaseOrder> {
  return fetchAPI<PurchaseOrder>(`/api/purchase-orders/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function receivePurchaseOrder(id: string, getToken: GetTokenFn): Promise<PurchaseOrder> {
  return fetchAPI<PurchaseOrder>(`/api/purchase-orders/${id}/receive`, getToken, {
    method: 'PUT',
  });
}

export async function deletePurchaseOrder(id: string, getToken: GetTokenFn): Promise<void> {
  return fetchAPI<void>(`/api/purchase-orders/${id}`, getToken, {
    method: 'DELETE',
  });
}

// ============================================
// VENTAS
// ============================================

export interface SaleItem {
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

export interface Sale {
  id: string;
  tenant_id: string;
  sale_number: string;
  cashier_id: string;
  team_member_id?: string | null; // Empleado que vendió (lo pone el Worker)
  cashier_name?: string | null;
  customer_id?: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  payment_method: 'efectivo' | 'nequi' | 'tarjeta' | 'transferencia' | 'credito';
  price_list?: number | null; // Lista de precios: 1 o NULL = local, 2 = por fuera / tienda online (migración 050)
  payment_status?: 'pagado' | 'pendiente' | 'parcial';
  status: 'completada' | 'cancelada' | 'pendiente';
  points_earned?: number;
  notes?: string;
  amount_paid?: number;
  amount_pending?: number;
  shipping_cost?: number;
  payment_reference?: string;
  payment_reference_at?: string;
  created_at: string;
  updated_at: string;
  items?: SaleItem[];
}

export interface UserProfile {
  id: string;
  clerk_user_id: string;
  email: string;
  role: 'admin' | 'cajero';
  full_name?: string;
  phone?: string;
  // QR de pagos del tendero (Nequi/Daviplata/Bre-B) para cobrar en el POS
  payment_qr_url?: string;
  // Color del sistema elegido por el tendero (id de lib/accent.ts). Migración 029.
  ui_accent?: string;
  is_superadmin?: boolean;
  // Clasificación de tienda (ver lib/business-types.ts)
  business_type?: BusinessTypeId;
  subscription_status: 'trial' | 'active' | 'expired' | 'canceled';
  trial_start_date?: string;
  trial_end_date?: string;
  subscription_id?: string;
  last_payment_date?: string;
  next_billing_date?: string;
  plan_id?: string;
  has_ai_addon?: boolean;
  has_store_addon?: boolean;
  has_fe_addon?: boolean; // Facturación electrónica DIAN (la activa solo el superadmin)
  has_email_addon?: boolean;
  ai_addon_expires_at?: string;
  store_addon_expires_at?: string;
  email_addon_expires_at?: string;
  auto_reports_enabled?: boolean;
  auto_reports_time?: string;
  auto_reports_email?: string;

  // Configuración del Storefront (Tienda Online)
  store_slug?: string;
  store_name?: string;
  store_description?: string;
  store_logo_url?: string;
  store_banner_url?: string;
  store_banner_images?: string; // JSON array de URLs para el carrusel
  gemini_api_key?: string; // API Key personal de Gemini del usuario
  store_primary_color?: string;
  store_secondary_color?: string;
  store_whatsapp?: string;
  store_facebook?: string;
  store_instagram?: string;
  store_address?: string;
  store_city?: string;
  store_maps_url?: string;
  store_phone?: string;
  store_email?: string;
  store_enabled?: boolean;
  store_terms?: string;
  store_shipping_enabled?: boolean;
  store_pickup_enabled?: boolean;
  store_min_order?: number;
  store_online_markup?: number | null;  // % de aumento en la tienda online (migración 049)
  store_nequi_number?: string;

  // Configuración de ePayco (tienda online)
  epayco_public_key?: string;
  epayco_private_key?: string;
  epayco_customer_id?: string;
  epayco_enabled?: boolean;

  created_at: string;
  updated_at: string;
}

export async function getSales(
  getToken: GetTokenFn,
  options: { force?: boolean } = {}
): Promise<Sale[]> {
  return _salesCache.load(getToken, options);
}

/** Invalida la caché de ventas (llamar tras registrar una venta o un abono). */
export function invalidateSalesCache() {
  _salesCache.invalidate();
}

export async function getSaleById(id: string, getToken: GetTokenFn): Promise<Sale> {
  return fetchAPI<Sale>(`/api/sales/${id}`, getToken);
}

export async function createSale(data: Partial<Sale>, getToken: GetTokenFn): Promise<Sale> {
  const result = await fetchAPI<Sale>('/api/sales', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  // Una venta cambia ventas, descuenta stock (productos) y puede crear deuda
  // (clientes): invalidar las tres cachés.
  invalidateSalesCache();
  invalidateProductsCache();
  invalidateCustomersCache();
  return result;
}

// Resultado de una importación en lote de ventas (ej. facturas de Siigo).
export interface ImportSalesResult {
  imported: number;
  skipped: number;
  productsCreated: number;
  customersCreated: number;
  errors: Array<{ document: string; error: string }>;
}

/**
 * Importa ventas históricas en lote. Las facturas deben venir ya normalizadas
 * (ver lib/siigo-import.ts). Crea productos/clientes faltantes y NO toca stock.
 */
export async function importSales(
  invoices: unknown[],
  getToken: GetTokenFn,
): Promise<ImportSalesResult> {
  const result = await fetchAPI<ImportSalesResult>('/api/sales/import', getToken, {
    method: 'POST',
    body: JSON.stringify({ invoices }),
  });
  // Puede crear ventas, productos y clientes.
  invalidateSalesCache();
  invalidateProductsCache();
  invalidateCustomersCache();
  return result;
}

export async function updateSale(id: string, data: Partial<Sale>, getToken: GetTokenFn): Promise<Sale> {
  const result = await fetchAPI<Sale>(`/api/sales/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  invalidateSalesCache();
  return result;
}

/**
 * Anula una venta sin borrarla: queda en el historial como anulada, el stock
 * vuelve al inventario, se le quitan al cliente los puntos que ganó y lo que
 * quedaba fiado sale de su deuda (lo hace el Worker).
 */
export async function voidSale(id: string, getToken: GetTokenFn, reason?: string): Promise<Sale> {
  const result = await fetchAPI<Sale>(`/api/sales/${id}/anular`, getToken, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });
  invalidateSalesCache();
  invalidateProductsCache();
  invalidateCustomersCache();
  return result;
}

export async function deleteSale(id: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI<void>(`/api/sales/${id}`, getToken, {
    method: 'DELETE',
  });
  // Borrar una venta puede reponer stock y ajustar deuda.
  invalidateSalesCache();
  invalidateProductsCache();
  invalidateCustomersCache();
}

// ============================================
// USER PROFILES
// ============================================

// Caché en memoria del perfil del usuario. El dashboard monta muchos componentes
// que piden el perfil por su cuenta (sidebar, header, banners, POS, etc.); sin
// caché, una sola carga dispara 10+ lecturas a /api/user-profiles y agota el cupo
// diario de D1 (que se manifiesta como falsos "Unauthorized"). Cacheamos el
// resultado por TENANT durante un tiempo corto y deduplicamos las peticiones en
// vuelo para que las llamadas concurrentes compartan una sola ida al Worker.
const PROFILE_CACHE_TTL_MS = 60_000; // 1 minuto: suficiente para una carga de página
let _profileCache: { tenantId: string | null; data: UserProfile; at: number } | null = null;
let _profileInflight: { tenantId: string | null; promise: Promise<UserProfile> } | null = null;

/**
 * Invalida la caché del perfil. Llamar tras actualizar el perfil (updateUserProfile
 * ya lo hace) o al cambiar de tenant, para que la próxima lectura sea fresca.
 */
export function invalidateUserProfileCache() {
  _profileCache = null;
  _profileInflight = null;
}

export async function getUserProfile(
  getToken: GetTokenFn,
  options: { force?: boolean } = {}
): Promise<UserProfile> {
  const tenantId = getSelectedTenantId();
  const now = Date.now();

  // Servir de caché si es fresca y del mismo tenant.
  if (
    !options.force &&
    _profileCache &&
    _profileCache.tenantId === tenantId &&
    now - _profileCache.at < PROFILE_CACHE_TTL_MS
  ) {
    return _profileCache.data;
  }

  // Deduplicar peticiones concurrentes del mismo tenant.
  if (!options.force && _profileInflight && _profileInflight.tenantId === tenantId) {
    return _profileInflight.promise;
  }

  const promise = fetchAPI<UserProfile>('/api/user-profiles', getToken)
    .then((data) => {
      _profileCache = { tenantId, data, at: Date.now() };
      return data;
    })
    .finally(() => {
      if (_profileInflight && _profileInflight.tenantId === tenantId) {
        _profileInflight = null;
      }
    });

  _profileInflight = { tenantId, promise };
  return promise;
}

export async function getAllUserProfiles(getToken: GetTokenFn): Promise<UserProfile[]> {
  return fetchAPI<UserProfile[]>('/api/user-profiles/all', getToken, {}, true);
}

export interface UsageFeature {
  key: string;
  label: string;
  tool: boolean;
  stores: number;
  days: number;
  owner_opens: number;
  team_opens: number;
}

export interface UsageStats {
  days: number;
  started_on: string | null;
  features: UsageFeature[];
  records: Array<{ label: string; stores: number; count: number }>;
  stores: Array<{ id: string; name: string; active_days: number; top: string[] }>;
}

/** Avisa que se abrió una página (ruta) o herramienta ("tool:…"). */
export async function sendUsage(key: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI<unknown>('/api/uso', getToken, { method: 'POST', body: JSON.stringify({ key }) });
}

export async function getUsageStats(days: number, store: string, getToken: GetTokenFn): Promise<UsageStats> {
  const query = new URLSearchParams({ days: String(days), ...(store && { store }) });
  return fetchAPI<UsageStats>(`/api/admin/uso?${query}`, getToken, {}, true);
}

/** Respuesta a la pregunta de los recordatorios por WhatsApp (closed = cerró el aviso). */
export type WhatsAppInterest = 'yes' | 'no' | 'closed';

export interface WhatsAppInterestRow {
  id: string;
  name: string;
  answer: WhatsAppInterest | null;
  answered_at: string | null;
}

export async function getWhatsAppInterest(getToken: GetTokenFn): Promise<{ answer: WhatsAppInterest | null }> {
  return fetchAPI<{ answer: WhatsAppInterest | null }>('/api/whatsapp/interest', getToken);
}

export async function saveWhatsAppInterest(answer: WhatsAppInterest, getToken: GetTokenFn): Promise<void> {
  await fetchAPI<unknown>('/api/whatsapp/interest', getToken, { method: 'PUT', body: JSON.stringify({ answer }) });
}

export async function getWhatsAppInterestList(getToken: GetTokenFn): Promise<WhatsAppInterestRow[]> {
  return fetchAPI<WhatsAppInterestRow[]>('/api/admin/whatsapp-interest', getToken, {}, true);
}

export interface SiteVisitGroup {
  label: string;
  devices: number;
  visits: number;
}

export interface SiteVisitStats {
  days: number;
  tracking_started_at: string | null;
  totals: {
    visits: number;
    devices: number;
    new_devices: number;
    returning_devices: number;
    anonymous_devices: number;
    signed_in_devices: number;
  };
  today: { visits: number; devices: number };
  daily: Array<{ day: string; visits: number; devices: number }>;
  device_types: SiteVisitGroup[];
  os: SiteVisitGroup[];
  browsers: SiteVisitGroup[];
  countries: SiteVisitGroup[];
  sources: SiteVisitGroup[];
  pages: SiteVisitGroup[];
}

export async function getSiteVisitStats(days: number, getToken: GetTokenFn): Promise<SiteVisitStats> {
  return fetchAPI<SiteVisitStats>(`/api/admin/visits?days=${days}`, getToken, {}, true);
}

export type StoreHealthLevel = 'bien' | 'atencion' | 'riesgo';
export type StoreHealthSeverity = 'critical' | 'warning' | 'info';

export interface StoreHealthIssue {
  code: string;
  severity: StoreHealthSeverity;
  title: string;
  advice: string;
}

export interface StoreHealth {
  storeId: string;
  storeName: string;
  email: string;
  phone: string | null;
  businessType: string | null;
  subscriptionStatus: string;
  createdAt: string | null;
  lastSaleAt: string | null;
  sales7d: number;
  sales30d: number;
  revenue30d: number;
  activeProducts: number;
  score: number;
  level: StoreHealthLevel;
  daysSinceLastSale: number | null;
  trialDaysLeft: number | null;
  issues: StoreHealthIssue[];
}

export type DianLevel = 'ok' | 'aviso' | 'importante' | 'obligado';

/** Topes DIAN de la tienda según sus ventas del año (ver Worker routes/dian-thresholds.ts). */
export interface DianThresholds {
  year: number;
  uvt: number;
  uvtEstimated: boolean;
  eInvoiceCap: number;
  incomeTaxCap: number;
  yearSales: number;
  remaining: number;
  percent: number;
  previousYear: { year: number; sales: number; cap: number; exceeded: boolean };
  projectedYearSales: number | null;
  projectedCapDate: string | null;
  incomeTaxExceeded: boolean;
  level: DianLevel;
  alreadyInvoicing: boolean;
  /** Ventas del año mes a mes (1 = enero), solo meses con ventas. Falta en Workers viejos. */
  months?: Array<{ month: number; sales: number; count: number }>;
}

/** 403 si el usuario es del equipo y no tiene permiso para ver reportes. */
export async function getDianThresholds(getToken: GetTokenFn): Promise<DianThresholds> {
  return fetchAPI<DianThresholds>('/api/dian-thresholds', getToken);
}

export async function setDianAlreadyInvoicing(alreadyInvoicing: boolean, getToken: GetTokenFn): Promise<void> {
  await fetchAPI('/api/dian-thresholds/ack', getToken, {
    method: 'PUT',
    body: JSON.stringify({ already_invoicing: alreadyInvoicing }),
  });
}

/** Negocio de varios socios (Configuración). Ver routes/partnership.ts del Worker. */
export interface Partner {
  name: string;
  /** Porcentaje de participación (0-100); entre todos suman 100. */
  share: number;
}

export interface Partnership {
  enabled: boolean;
  partners: Partner[];
}

export async function getPartnership(getToken: GetTokenFn): Promise<Partnership> {
  return fetchAPI('/api/partnership', getToken);
}

export async function savePartnership(data: Partnership, getToken: GetTokenFn): Promise<Partnership> {
  return fetchAPI('/api/partnership', getToken, { method: 'PUT', body: JSON.stringify(data) });
}

/** Facturación electrónica DIAN (software propio). Ver routes/fe-config.ts del Worker. */
export type FeTributo = '01' | '04' | 'ZA' | 'ZZ';

export interface FeConfig {
  tenant_id: string;
  status: 'borrador' | 'listo_pruebas' | 'habilitado' | 'produccion';
  tipo_persona: '1' | '2' | null;
  nit: string | null;
  dv: string | null;
  razon_social: string | null;
  nombre_comercial: string | null;
  responsabilidades: string | null;
  tributo: FeTributo | null;
  municipio_codigo: string | null;
  municipio: string | null;
  departamento: string | null;
  departamento_codigo: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  software_id: string | null;
  test_set_id: string | null;
  tiene_pin: boolean;
  certificado: null | {
    proveedor: string | null;
    titular: string | null;
    emisor: string | null;
    valido_desde: string | null;
    vence: string | null;
    cargado_at: string | null;
  };
  faltantes: string[];
  /** Último set de pruebas enviado a la DIAN. */
  pruebas: FePruebas | null;
}

export interface FeDocumentoPrueba {
  numero: string;
  tipo: 'Invoice' | 'CreditNote' | 'DebitNote';
  zip_key: string | null;
  estado: 'enviado' | 'aceptado' | 'rechazado' | 'error';
  errores: string[];
}

export interface FePruebas {
  enviado_at: string;
  consultado_at: string | null;
  cantidades: { facturas: number; notas_credito: number; notas_debito: number };
  documentos: FeDocumentoPrueba[];
}

export type FeConfigEditable = Partial<
  Pick<
    FeConfig,
    | 'tipo_persona' | 'nit' | 'dv' | 'razon_social' | 'nombre_comercial' | 'responsabilidades' | 'tributo'
    | 'municipio_codigo' | 'municipio' | 'departamento' | 'departamento_codigo' | 'direccion' | 'telefono'
    | 'correo' | 'software_id' | 'test_set_id'
  >
>;

export async function getFeConfig(getToken: GetTokenFn): Promise<FeConfig> {
  return fetchAPI('/api/fe-config', getToken);
}

export async function saveFeConfig(data: FeConfigEditable, getToken: GetTokenFn): Promise<FeConfig> {
  return fetchAPI('/api/fe-config', getToken, { method: 'PUT', body: JSON.stringify(data) });
}

/**
 * Sube la firma digital (.p12) y/o el PIN del software DIAN. Va a la ruta de
 * Next /api/fe/secretos, que los valida y cifra antes de guardarlos en el Worker.
 */
export async function saveFeSecretos(data: {
  p12Base64?: string;
  p12Clave?: string;
  pin?: string;
}): Promise<{ config: FeConfig; avisos: string[] }> {
  const res = await fetch('/api/fe/secretos', { method: 'POST', headers: tenantHeaders(), body: JSON.stringify(data) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const detalle = Array.isArray(json?.problemas) && json.problemas.length ? ` ${json.problemas.join(' ')}` : '';
    throw new ApiError((json?.error || 'No se pudo guardar') + detalle, res.status);
  }
  return { config: json.data, avisos: json.avisos ?? [] };
}

/**
 * Set de pruebas de habilitación DIAN (ruta de Next /api/fe/pruebas): 'enviar'
 * firma y manda el set; 'consultar' trae el resultado de cada documento.
 */
export async function feSetPruebas(
  accion: 'enviar' | 'consultar',
  cantidades?: FePruebas['cantidades'],
): Promise<FeConfig> {
  const res = await fetch('/api/fe/pruebas', {
    method: 'POST',
    headers: tenantHeaders(),
    body: JSON.stringify({ accion, cantidades }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new ApiError(json?.error || 'No se pudo hablar con la DIAN', res.status);
  return json.data;
}

/** Apertura y cierre de caja (Punto de Venta). Ver routes/cash-sessions.ts del Worker. */
export interface CashMethodTotal {
  count: number;
  total: number;
}

export interface CashMovement {
  id: string;
  kind: 'salida' | 'entrada';
  amount: number;
  reason: string;
  created_by_name: string | null;
  created_at: string;
}

export interface CashSummary {
  sales: Record<string, CashMethodTotal>;
  payments: Record<string, CashMethodTotal>;
  sales_count: number;
  cash_sales: number;
  cash_payments: number;
  cash_in: number;
  cash_out: number;
  movements: CashMovement[];
  expected_cash: number;
}

export interface CashSession {
  id: string;
  status: 'open' | 'closed';
  opened_at: string;
  opened_by_name: string | null;
  opening_amount: number;
  closed_at: string | null;
  closed_by_name: string | null;
  cash_sales: number | null;
  cash_payments: number | null;
  expected_cash: number | null;
  counted_cash: number | null;
  difference: number | null;
  sales_count: number | null;
  totals: {
    sales: Record<string, CashMethodTotal>;
    payments: Record<string, CashMethodTotal>;
    movements?: CashMovement[];
    cash_in?: number;
    cash_out?: number;
  } | null;
  notes: string | null;
}

export async function getCurrentCashSession(
  getToken: GetTokenFn,
): Promise<{ session: CashSession | null; summary: CashSummary | null; is_owner: boolean }> {
  return fetchAPI('/api/cash-sessions/current', getToken);
}

export async function openCashSession(openingAmount: number, getToken: GetTokenFn): Promise<CashSession> {
  return fetchAPI('/api/cash-sessions/open', getToken, {
    method: 'POST',
    body: JSON.stringify({ opening_amount: openingAmount }),
  });
}

export async function closeCashSession(
  id: string,
  countedCash: number,
  notes: string,
  getToken: GetTokenFn,
): Promise<CashSession> {
  return fetchAPI(`/api/cash-sessions/${id}/close`, getToken, {
    method: 'POST',
    body: JSON.stringify({ counted_cash: countedCash, notes }),
  });
}

export async function addCashMovement(
  sessionId: string,
  movement: { kind: 'salida' | 'entrada'; amount: number; reason: string },
  getToken: GetTokenFn,
): Promise<CashMovement> {
  return fetchAPI(`/api/cash-sessions/${sessionId}/movements`, getToken, {
    method: 'POST',
    body: JSON.stringify(movement),
  });
}

export async function deleteCashMovement(
  sessionId: string,
  movementId: string,
  getToken: GetTokenFn,
): Promise<void> {
  await fetchAPI(`/api/cash-sessions/${sessionId}/movements/${movementId}`, getToken, { method: 'DELETE' });
}

export async function getCashSessions(getToken: GetTokenFn, limit = 60): Promise<CashSession[]> {
  return fetchAPI(`/api/cash-sessions?limit=${limit}`, getToken);
}

// ============================================
// "MOSTRAR MI TIENDA EN POSIB.DEV" (página de inicio). Ver routes/landing-listings.ts.
// ============================================

export interface LandingListing {
  id: string;
  store_name: string;
  status: 'pending' | 'approved' | 'rejected' | null;
  location: string | null;
  image_url: string | null;
  requested_at: string | null;
  suggested_location: string | null;
  suggested_image_url: string | null;
  email?: string | null;
}

export async function getMyLandingListing(getToken: GetTokenFn): Promise<LandingListing> {
  return fetchAPI('/api/landing-listings/mine', getToken);
}

export async function saveMyLandingListing(
  data: { publish: boolean; location?: string; image_url?: string | null },
  getToken: GetTokenFn,
): Promise<LandingListing> {
  return fetchAPI('/api/landing-listings/mine', getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function getLandingListingsAdmin(getToken: GetTokenFn): Promise<LandingListing[]> {
  return fetchAPI('/api/landing-listings/admin', getToken);
}

export async function reviewLandingListing(
  id: string,
  action: 'approve' | 'reject',
  getToken: GetTokenFn,
): Promise<void> {
  await fetchAPI(`/api/landing-listings/admin/${id}`, getToken, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

// ============================================
// MERMA (lo que se daña o se bota). Ver routes/product-losses.ts del Worker.
// ============================================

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

export async function createProductLoss(
  data: { product_id: string; quantity: number; reason?: string },
  getToken: GetTokenFn,
): Promise<ProductLoss> {
  const result = await fetchAPI<ProductLoss>('/api/product-losses', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  invalidateProductsCache();
  return result;
}

export async function getProductLosses(
  getToken: GetTokenFn,
  days = 30,
): Promise<{ losses: ProductLoss[]; total_cost: number }> {
  return fetchAPI(`/api/product-losses?days=${days}`, getToken);
}

export async function deleteProductLoss(id: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI(`/api/product-losses/${id}`, getToken, { method: 'DELETE' });
  invalidateProductsCache();
}

export async function getStoresHealth(
  getToken: GetTokenFn
): Promise<{ generatedAt: string; stores: StoreHealth[] }> {
  return fetchAPI(`/api/admin/health`, getToken, {}, true);
}

export async function createUserProfile(data: Partial<UserProfile>, getToken: GetTokenFn): Promise<UserProfile> {
  // Note: User profiles are usually auto-created by the auth middleware
  // This function exists for manual profile creation if needed
  const profileId = `usr_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  const now = new Date().toISOString();

  const profile = {
    id: profileId,
    created_at: now,
    updated_at: now,
    ...data,
  };

  // Use PUT to create/update - the backend handles this via middleware
  // For now, this will just return the profile data
  // The actual creation happens in the middleware on first API call
  return profile as UserProfile;
}

export async function updateUserProfile(id: string, data: Partial<UserProfile>, getToken: GetTokenFn): Promise<UserProfile> {
  const result = await fetchAPI<UserProfile>(`/api/user-profiles/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  // El perfil cambió: invalidar la caché para que la próxima lectura sea fresca.
  invalidateUserProfileCache();
  return result;
}

// ============================================
// CREDIT PAYMENTS - Pagos de Crédito
// ============================================

export interface CreditPaymentData {
  id?: string; // Opcional al crear, presente cuando se retorna
  sale_id: string;
  customer_id: string;
  amount: number;
  payment_method: 'efectivo' | 'tarjeta' | 'transferencia';
  cashier_id: string;
  notes?: string;
  created_at?: string; // Opcional al crear, presente cuando se retorna
}

export async function getCreditPaymentHistory(saleId: string, getToken: GetTokenFn): Promise<CreditPaymentData[]> {
  return fetchAPI<CreditPaymentData[]>(`/api/credit-payments/sale/${saleId}`, getToken);
}

export async function getCustomerCreditPayments(customerId: string, getToken: GetTokenFn): Promise<CreditPaymentData[]> {
  return fetchAPI<CreditPaymentData[]>(`/api/credit-payments/customer/${customerId}`, getToken);
}

/** Abonos de la tienda desde `from` (y antes de `to`); sin fechas, todos. */
export async function getCreditPaymentsInRange(
  getToken: GetTokenFn,
  from?: Date | null,
  to?: Date | null
): Promise<CreditPaymentData[]> {
  const params = new URLSearchParams();
  if (from) params.set('from', from.toISOString());
  if (to) params.set('to', to.toISOString());
  const qs = params.toString();
  return fetchAPI<CreditPaymentData[]>(`/api/credit-payments${qs ? `?${qs}` : ''}`, getToken);
}

export async function registerCreditPayment(data: CreditPaymentData, getToken: GetTokenFn): Promise<{ payment: CreditPaymentData; sale: Sale }> {
  const result = await fetchAPI<{ payment: CreditPaymentData; sale: Sale }>('/api/credit-payments', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  // Un abono reduce el pendiente de la venta y la deuda del cliente.
  invalidateSalesCache();
  invalidateCustomersCache();
  return result;
}

// ============================================
// OFFERS - Ofertas y Promociones
// ============================================

export interface Offer {
  id: string;
  tenant_id: string;
  product_id: string;
  discount_percentage: number;
  discount_amount?: number;
  start_date: string;
  end_date: string;
  is_active: number;
  reason?: 'proximoAVencer' | 'promocion' | 'liquidacion';
  created_at: string;
  updated_at: string;
}

export async function getOffers(getToken: GetTokenFn): Promise<Offer[]> {
  return fetchAPI<Offer[]>('/api/offers', getToken);
}

export async function getOfferById(id: string, getToken: GetTokenFn): Promise<Offer> {
  return fetchAPI<Offer>(`/api/offers/${id}`, getToken);
}

export async function createOffer(data: Partial<Offer>, getToken: GetTokenFn): Promise<Offer> {
  return fetchAPI<Offer>('/api/offers', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateOffer(id: string, data: Partial<Offer>, getToken: GetTokenFn): Promise<Offer> {
  return fetchAPI<Offer>(`/api/offers/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteOffer(id: string, getToken: GetTokenFn): Promise<void> {
  return fetchAPI<void>(`/api/offers/${id}`, getToken, {
    method: 'DELETE',
  });
}

export async function getProductOffers(productId: string, getToken: GetTokenFn): Promise<Offer[]> {
  return fetchAPI<Offer[]>(`/api/offers/product/${productId}`, getToken);
}

export async function getActiveOffers(getToken: GetTokenFn): Promise<Offer[]> {
  return fetchAPI<Offer[]>('/api/offers/active', getToken);
}

// ============================================
// PAYMENT TRANSACTIONS - Transacciones de Pago
// ============================================

export interface PaymentTransaction {
  id: string;
  user_profile_id: string;
  epayco_transaction_id?: string;
  epayco_ref_payco?: string;
  amount: number;
  currency: string;
  status: 'APPROVED' | 'DECLINED' | 'PENDING' | 'ERROR' | 'Aceptada' | 'Rechazada' | 'Pendiente';
  payment_method_type?: string;
  reference?: string;
  approval_code?: string;
  created_at: string;
}

export async function getAllPaymentTransactions(getToken: GetTokenFn): Promise<PaymentTransaction[]> {
  return fetchAPI<PaymentTransaction[]>('/api/payment-transactions', getToken);
}

export async function getMyPaymentTransactions(getToken: GetTokenFn): Promise<PaymentTransaction[]> {
  return fetchAPI<PaymentTransaction[]>('/api/payment-transactions/my', getToken);
}

export async function getUserPaymentTransactions(userId: string, getToken: GetTokenFn): Promise<PaymentTransaction[]> {
  return fetchAPI<PaymentTransaction[]>(`/api/payment-transactions/user/${userId}`, getToken);
}

export async function getPaymentTransactionById(id: string, getToken: GetTokenFn): Promise<PaymentTransaction> {
  return fetchAPI<PaymentTransaction>(`/api/payment-transactions/${id}`, getToken);
}

export async function createPaymentTransaction(data: Partial<PaymentTransaction>, getToken: GetTokenFn): Promise<PaymentTransaction> {
  return fetchAPI<PaymentTransaction>('/api/payment-transactions', getToken, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePaymentTransaction(id: string, data: Partial<PaymentTransaction>, getToken: GetTokenFn): Promise<PaymentTransaction> {
  return fetchAPI<PaymentTransaction>(`/api/payment-transactions/${id}`, getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

// ============================================
// UTILIDADES
// ============================================

/**
 * Hook personalizado para usar con React
 * (Para usar en componentes)
 */
export function useCloudflareAPI() {
  // Este hook se puede expandir según necesidades
  return {
    getProducts,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct,
    searchProducts,
    getLowStockProducts,
    getCustomers,
    getCustomerById,
    createCustomer,
    updateCustomer,
    deleteCustomer,
    getCategories,
    getCategoryById,
    createCategory,
    updateCategory,
    deleteCategory,
    getSuppliers,
    getSupplierById,
    createSupplier,
    updateSupplier,
    deleteSupplier,
    getSupplierProducts,
    getSupplierStats,
    getSales,
    getSaleById,
    createSale,
  };
}

/**
 * Configurar URL base de la API (útil para desarrollo local)
 */
export function setAPIBaseURL(url: string) {
  // Esta función permite cambiar la URL base dinámicamente si es necesario
  console.warn('Changing API base URL to:', url);
  // Nota: En producción, usar siempre la variable de entorno
}

// ============================================
// POS REVIEWS - Reseñas del sistema POS
// ============================================

export interface PosReview {
  rating: number;
  comment: string;
  storeName: string;
  storeCity: string;
  isApproved: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Obtiene la reseña de la tienda autenticada (null si aún no ha reseñado). */
export async function getMyPosReview(
  getToken: GetTokenFn
): Promise<PosReview | null> {
  return fetchAPI<PosReview | null>('/api/pos-reviews/me', getToken);
}

/** Crea o actualiza la reseña de la tienda autenticada. */
export async function saveMyPosReview(
  data: { rating: number; comment: string },
  getToken: GetTokenFn
): Promise<PosReview> {
  return fetchAPI<PosReview>('/api/pos-reviews/me', getToken, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

/** Elimina la reseña de la tienda autenticada. */
export async function deleteMyPosReview(getToken: GetTokenFn): Promise<void> {
  return fetchAPI<void>('/api/pos-reviews/me', getToken, { method: 'DELETE' });
}

export interface AdminPosReview extends PosReview {
  userProfileId: string;
}

/** (Superadmin) Lista todas las reseñas para moderación. */
export async function getAllPosReviews(
  getToken: GetTokenFn
): Promise<AdminPosReview[]> {
  return fetchAPI<AdminPosReview[]>(
    '/api/pos-reviews/admin/all',
    getToken,
    {},
    true, // omitir X-Tenant-ID: operación global de superadmin
  );
}

/** (Superadmin) Aprueba o rechaza una reseña. */
export async function moderatePosReview(
  userProfileId: string,
  isApproved: boolean,
  getToken: GetTokenFn,
): Promise<void> {
  return fetchAPI<void>(
    `/api/pos-reviews/admin/${userProfileId}`,
    getToken,
    { method: 'PUT', body: JSON.stringify({ isApproved }) },
    true,
  );
}

/** (Superadmin) Elimina cualquier reseña. */
export async function deletePosReviewAsAdmin(
  userProfileId: string,
  getToken: GetTokenFn,
): Promise<void> {
  return fetchAPI<void>(
    `/api/pos-reviews/admin/${userProfileId}`,
    getToken,
    { method: 'DELETE' },
    true,
  );
}

// ============================================
// BUSINESS TYPE PRICES - Precios editables por tipo de negocio
// ============================================

export interface BusinessTypePrice {
  businessType: BusinessTypeId | string;
  price: number;
  updatedAt: string;
}

/** Lista los precios vigentes por tipo de negocio (lectura para cualquier usuario autenticado). */
export async function getBusinessTypePrices(
  getToken: GetTokenFn
): Promise<BusinessTypePrice[]> {
  return fetchAPI<BusinessTypePrice[]>(
    '/api/business-type-prices',
    getToken,
    {},
    true, // omitir X-Tenant-ID: precios son globales, no por tienda
  );
}

/** (Superadmin) Actualiza el precio mensual de un tipo de negocio. */
export async function updateBusinessTypePrice(
  businessType: BusinessTypeId | string,
  price: number,
  getToken: GetTokenFn,
): Promise<void> {
  return fetchAPI<void>(
    `/api/business-type-prices/${businessType}`,
    getToken,
    { method: 'PUT', body: JSON.stringify({ price }) },
    true,
  );
}

// ============================================
// RECORDATORIOS DE FIADO
// ============================================

/** ¿La tienda envía recordatorios de fiado por correo a sus clientes? */
export async function getDebtRemindersEnabled(getToken: GetTokenFn): Promise<boolean> {
  const data = await fetchAPI<{ enabled: boolean }>('/api/email/preferences/debt-reminders', getToken);
  return data?.enabled !== false;
}

export async function setDebtRemindersEnabled(enabled: boolean, getToken: GetTokenFn): Promise<void> {
  await fetchAPI('/api/email/preferences/debt-reminders', getToken, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  });
}

// ---------------------------------------------------------------------------
// WhatsApp del tendero (recordatorios de fiado desde su propio número)
// ---------------------------------------------------------------------------

export interface WhatsAppConnection {
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  coexistence: boolean;
  /** Estado de la plantilla en Meta: APPROVED, PENDING, REJECTED... */
  template_status: string | null;
  enabled: boolean;
  last_error: string | null;
  connected_at: string;
  /** Saludo "te extrañamos" (null si la base aún no tiene la migración 051). */
  comeback: WhatsAppComeback | null;
}

export interface WhatsAppComeback {
  enabled: boolean;
  /** Días sin comprar para escribirle (15 por defecto). */
  days: number;
  /** Frase propia del tendero dentro del mensaje (null = la de siempre). */
  note: string | null;
  template_status: string | null;
  /** El mensaje tal como le llega al cliente. */
  preview: string;
  default_note: string;
  max_note: number;
  min_days: number;
  max_days: number;
  sent_last_30_days?: number;
}

export function setWhatsAppComeback(
  input: { enabled?: boolean; days?: number; note?: string | null },
  getToken: GetTokenFn
): Promise<WhatsAppComeback> {
  return fetchAPI<WhatsAppComeback>('/api/whatsapp/comeback', getToken, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** Saludos "te extrañamos" de los últimos 60 días (solo el dueño). */
export function getWhatsAppComebackRecent(
  getToken: GetTokenFn
): Promise<Array<{ customer_id: string; sent_on: string; status: string }>> {
  return fetchAPI('/api/whatsapp/comeback/recent', getToken);
}

/** Envía ya el saludo a un cliente (solo superadmin / tiendas de prueba). */
export function sendWhatsAppComebackTest(
  customerId: string,
  getToken: GetTokenFn
): Promise<{ message_id: string | null; to: string }> {
  return fetchAPI('/api/whatsapp/comeback/send-test', getToken, {
    method: 'POST',
    body: JSON.stringify({ customer_id: customerId }),
  });
}

export interface WhatsAppStatus {
  /** false mientras el Worker no tenga las llaves de Meta configuradas. */
  available: boolean;
  /** Superadmin o tienda de prueba: puede usar el número de prueba de Meta. */
  test_mode?: boolean;
  connection: WhatsAppConnection | null;
}

/** Aviso al dueño por WhatsApp cuando un empleado pide autorización. */
export interface OwnerWhatsAppAlerts {
  available: boolean;
  phone: string | null;
  enabled: boolean;
  last_error: string | null;
}

export function getOwnerWhatsAppAlerts(getToken: GetTokenFn): Promise<OwnerWhatsAppAlerts> {
  return fetchAPI<OwnerWhatsAppAlerts>('/api/whatsapp/owner-alerts', getToken);
}

export function saveOwnerWhatsAppAlerts(
  input: { phone: string; enabled: boolean },
  getToken: GetTokenFn
): Promise<OwnerWhatsAppAlerts> {
  return fetchAPI<OwnerWhatsAppAlerts>('/api/whatsapp/owner-alerts', getToken, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function getWhatsAppStatus(getToken: GetTokenFn): Promise<WhatsAppStatus> {
  return fetchAPI<WhatsAppStatus>('/api/whatsapp/status', getToken);
}

export function connectWhatsApp(
  input: { code: string; waba_id: string; phone_number_id?: string; coexistence: boolean },
  getToken: GetTokenFn
): Promise<WhatsAppConnection> {
  return fetchAPI<WhatsAppConnection>('/api/whatsapp/connect', getToken, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Conecta el número de prueba de Meta (solo superadmin / tiendas de prueba). */
export function connectWhatsAppTest(getToken: GetTokenFn): Promise<WhatsAppConnection> {
  return fetchAPI<WhatsAppConnection>('/api/whatsapp/connect-test', getToken, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** Envía ya el recordatorio de fiado a un cliente (solo superadmin / tiendas de prueba). */
export function sendWhatsAppTestReminder(
  customerId: string,
  getToken: GetTokenFn
): Promise<{ message_id: string | null; to: string }> {
  return fetchAPI('/api/whatsapp/send-test', getToken, {
    method: 'POST',
    body: JSON.stringify({ customer_id: customerId }),
  });
}

export async function setWhatsAppRemindersEnabled(enabled: boolean, getToken: GetTokenFn): Promise<void> {
  await fetchAPI('/api/whatsapp/settings', getToken, {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
}

export async function disconnectWhatsApp(getToken: GetTokenFn): Promise<void> {
  await fetchAPI('/api/whatsapp', getToken, { method: 'DELETE' });
}

// ============================================================
// Cuentas por pagar (proveedores) — /api/payables, migración 040
// ============================================================

export type PayablePaymentMethod = 'efectivo' | 'nequi' | 'transferencia' | 'otro';

export interface SupplierBill {
  id: string;
  supplier_id: string | null;
  supplier_name: string;
  purchase_order_id: string | null;
  invoice_number: string | null;
  description: string | null;
  total: number;
  amount_paid: number;
  issue_date: string; // YYYY-MM-DD
  due_date: string | null; // YYYY-MM-DD
  status: 'pendiente' | 'parcial' | 'pagada';
  created_at: string;
  updated_at: string;
  pending: number;
  /** Negativo = vencida hace N días; null = sin fecha o ya pagada. */
  days_until_due: number | null;
}

export interface SupplierBillPayment {
  id: string;
  bill_id: string;
  amount: number;
  payment_method: PayablePaymentMethod;
  notes: string | null;
  cash_movement_id: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface PayablesSummary {
  total_pending: number;
  open_count: number;
  overdue_total: number;
  overdue_count: number;
  due_soon_total: number;
  due_soon_count: number;
  by_supplier: { supplier_name: string; pending: number; count: number }[];
}

export async function getPayables(
  getToken: GetTokenFn,
  status: 'open' | 'paid' = 'open',
): Promise<{ bills: SupplierBill[]; summary: PayablesSummary }> {
  return fetchAPI(`/api/payables?status=${status}`, getToken);
}

export async function getPayable(
  id: string,
  getToken: GetTokenFn,
): Promise<SupplierBill & { payments: SupplierBillPayment[] }> {
  return fetchAPI(`/api/payables/${id}`, getToken);
}

export async function createPayable(
  data: {
    supplier_id?: string;
    supplier_name?: string;
    total: number;
    due_date?: string | null;
    credit_days?: number;
    invoice_number?: string;
    description?: string;
    issue_date?: string;
  },
  getToken: GetTokenFn,
): Promise<SupplierBill> {
  return fetchAPI('/api/payables', getToken, { method: 'POST', body: JSON.stringify(data) });
}

export async function updatePayable(
  id: string,
  data: { total?: number; due_date?: string | null; invoice_number?: string; description?: string },
  getToken: GetTokenFn,
): Promise<SupplierBill> {
  return fetchAPI(`/api/payables/${id}`, getToken, { method: 'PUT', body: JSON.stringify(data) });
}

export async function deletePayable(id: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI(`/api/payables/${id}`, getToken, { method: 'DELETE' });
}

export async function addPayablePayment(
  id: string,
  data: { amount: number; payment_method: PayablePaymentMethod; notes?: string; from_cash?: boolean },
  getToken: GetTokenFn,
): Promise<{ bill: SupplierBill; from_cash: boolean; cash_open: boolean }> {
  return fetchAPI(`/api/payables/${id}/payments`, getToken, { method: 'POST', body: JSON.stringify(data) });
}

export async function deletePayablePayment(id: string, paymentId: string, getToken: GetTokenFn): Promise<void> {
  await fetchAPI(`/api/payables/${id}/payments/${paymentId}`, getToken, { method: 'DELETE' });
}

export interface PayableInvoiceItem {
  /** Producto que ya existe (suma stock y actualiza costo); sin él se crea uno nuevo. */
  product_id?: string;
  name: string;
  barcode?: string;
  quantity: number;
  unit_cost: number;
  /** Precio de venta, solo para productos nuevos. */
  sale_price?: number;
}

/**
 * Factura de proveedor (subida por foto) en una sola operación: inventario,
 * compra y, si quedó debiendo, la cuenta por pagar. 409 = factura repetida
 * (se reintenta con allow_duplicate: true si el tendero confirma).
 */
export async function savePayableInvoice(
  data: {
    supplier_id?: string;
    supplier_name?: string;
    invoice_number?: string;
    issue_date?: string;
    invoice_total?: number;
    items: PayableInvoiceItem[];
    paid: boolean;
    from_cash?: boolean;
    credit_days?: number;
    due_date?: string;
    allow_duplicate?: boolean;
  },
  getToken: GetTokenFn,
): Promise<{
  purchase_order_id: string;
  order_number: string;
  bill: SupplierBill | null;
  created: number;
  updated: number;
  total: number;
  from_cash: boolean;
  cash_open: boolean;
}> {
  return fetchAPI('/api/payables/invoice', getToken, { method: 'POST', body: JSON.stringify(data) });
}


// ============================================
// AUTORIZACIONES DEL DUEÑO
// ============================================

export interface ApprovalRequest {
  id: string;
  team_member_id: string;
  requester_name: string;
  method: string;
  path: string;
  summary: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'failed' | 'cancelled';
  result: string | null;
  created_at: string;
  resolved_at: string | null;
}

export function getApprovalRequests(getToken: GetTokenFn, status?: ApprovalRequest['status']) {
  return fetchAPI<ApprovalRequest[]>(`/api/approvals${status ? `?status=${status}` : ''}`, getToken);
}

export async function approveRequest(id: string, getToken: GetTokenFn) {
  const result = await fetchAPI<{ result: string }>(`/api/approvals/${id}/approve`, getToken, { method: 'POST' });
  // La acción aprobada pudo cambiar ventas, productos o clientes.
  invalidateSalesCache();
  invalidateProductsCache();
  invalidateCustomersCache();
  return result;
}

export function rejectRequest(id: string, note: string, getToken: GetTokenFn) {
  return fetchAPI<void>(`/api/approvals/${id}/reject`, getToken, { method: 'POST', body: JSON.stringify({ note }) });
}

export function cancelRequest(id: string, getToken: GetTokenFn) {
  return fetchAPI<void>(`/api/approvals/${id}/cancel`, getToken, { method: 'POST' });
}

// ============================================
// RESPALDO EN GOOGLE DRIVE
// ============================================

/** Enlace para conectar Google Drive a la tienda activa (no a otra donde la cuenta sea empleada). */
export function driveConnectUrl(): string {
  const tenantId = getSelectedTenantId();
  return `/api/backup/google/connect${tenantId ? `?tenant=${encodeURIComponent(tenantId)}` : ''}`;
}

/** Estado del respaldo diario en Google Drive de la tienda activa. */
export async function getDriveBackupStatus(
  getToken: GetTokenFn
): Promise<import('./drive-backup-banner').DriveBackupStatus> {
  return fetchAPI('/api/backup/settings', getToken);
}
