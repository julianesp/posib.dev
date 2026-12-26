/**
 * Reporte de Ventas por medio de pago: cuánto entró en efectivo, por Nequi y
 * por los demás medios en el período que muestra la lista, para cuadrar la caja.
 *
 * - Cada venta tiene un solo medio (sales.payment_method); no hay pagos mixtos.
 * - Las ventas fiadas (credito) no son dinero recibido: van aparte.
 * - Los abonos a deudas (credit_payments) sí son dinero recibido, en su medio.
 * - Las ventas anuladas no se cuentan.
 */

export const NO_METHOD = "sin_medio";

const LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  nequi: "Nequi",
  daviplata: "Daviplata",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
  credito: "Fiado",
  [NO_METHOD]: "Sin medio registrado",
};

// Efectivo y Nequi siempre aparecen (aunque estén en $0): son los que el
// tendero cuadra cada día. Los demás solo si hubo movimiento.
const ALWAYS_SHOWN = ["efectivo", "nequi"];
const ORDER = ["efectivo", "nequi", "daviplata", "transferencia", "tarjeta"];

export interface ReportSale {
  total: number;
  payment_method?: string | null;
  status?: string | null;
}

export interface ReportCreditPayment {
  amount: number;
  payment_method?: string | null;
}

export interface MethodRow {
  method: string;
  label: string;
  /** Ventas pagadas con este medio. */
  salesCount: number;
  salesTotal: number;
  /** Abonos a deudas pagados con este medio. */
  paymentsCount: number;
  paymentsTotal: number;
  /** salesTotal + paymentsTotal: lo que entró por este medio. */
  total: number;
  /** Parte de lo recibido (0 a 1), para la barra. */
  share: number;
}

export interface PaymentMethodReport {
  rows: MethodRow[];
  credit: { count: number; total: number };
  /** Todo lo vendido (incluye fiado), sin anuladas. */
  soldTotal: number;
  soldCount: number;
  /** Dinero que entró: ventas no fiadas + abonos. */
  receivedTotal: number;
  cancelledCount: number;
}

/** Medio normalizado: minúsculas, sin tildes ni espacios; vacío = sin medio. */
export function normalizeMethod(method: string | null | undefined): string {
  const m = (method ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (!m) return NO_METHOD;
  if (m === "cash") return "efectivo";
  if (m === "fiado" || m === "credit") return "credito";
  return m;
}

export function methodLabel(method: string): string {
  if (LABELS[method]) return LABELS[method];
  return method.charAt(0).toUpperCase() + method.slice(1);
}

const round = (n: number) => Math.round(n * 100) / 100;
const num = (n: unknown) => (Number.isFinite(Number(n)) ? Number(n) : 0);

export function buildPaymentMethodReport(
  sales: ReportSale[],
  creditPayments: ReportCreditPayment[] = []
): PaymentMethodReport {
  const map = new Map<string, MethodRow>();
  const row = (method: string) => {
    let r = map.get(method);
    if (!r) {
      r = {
        method,
        label: methodLabel(method),
        salesCount: 0,
        salesTotal: 0,
        paymentsCount: 0,
        paymentsTotal: 0,
        total: 0,
        share: 0,
      };
      map.set(method, r);
    }
    return r;
  };
  for (const m of ALWAYS_SHOWN) row(m);

  const credit = { count: 0, total: 0 };
  let cancelledCount = 0;
  let soldCount = 0;
  let soldTotal = 0;

  for (const sale of sales) {
    if (sale.status === "cancelada") {
      cancelledCount++;
      continue;
    }
    const total = num(sale.total);
    soldCount++;
    soldTotal += total;
    const method = normalizeMethod(sale.payment_method);
    if (method === "credito") {
      credit.count++;
      credit.total += total;
      continue;
    }
    const r = row(method);
    r.salesCount++;
    r.salesTotal += total;
  }

  for (const p of creditPayments) {
    const amount = num(p.amount);
    if (amount <= 0) continue;
    const method = normalizeMethod(p.payment_method);
    // Un abono "a crédito" no tiene sentido; si llega, se cuenta sin medio.
    const r = row(method === "credito" ? NO_METHOD : method);
    r.paymentsCount++;
    r.paymentsTotal += amount;
  }

  const rows = [...map.values()].map((r) => ({
    ...r,
    salesTotal: round(r.salesTotal),
    paymentsTotal: round(r.paymentsTotal),
    total: round(r.salesTotal + r.paymentsTotal),
  }));
  const receivedTotal = round(rows.reduce((n, r) => n + r.total, 0));
  for (const r of rows) r.share = receivedTotal > 0 ? r.total / receivedTotal : 0;

  const rank = (m: string) => {
    const i = ORDER.indexOf(m);
    if (i >= 0) return i;
    return m === NO_METHOD ? ORDER.length + 1 : ORDER.length;
  };
  rows.sort((a, b) => rank(a.method) - rank(b.method) || b.total - a.total);

  return {
    rows,
    credit: { count: credit.count, total: round(credit.total) },
    soldTotal: round(soldTotal),
    soldCount,
    receivedTotal,
    cancelledCount,
  };
}

/**
 * Desde cuándo cuenta cada filtro de la lista de Ventas (hora del equipo).
 * null = sin límite ("Todas").
 */
export function periodStart(filter: string, now = new Date()): Date | null {
  if (filter === "today") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (filter === "week") {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    return d;
  }
  if (filter === "month") {
    const d = new Date(now);
    d.setMonth(d.getMonth() - 1);
    return d;
  }
  return null;
}
