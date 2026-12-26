"use client";

import { Banknote, CreditCard, HandCoins, Smartphone, Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn, formatCurrency } from "@/lib/utils";
import { NO_METHOD, type PaymentMethodReport as Report } from "@/lib/payment-method-report";

/** Color de la barra y del ícono de cada medio. Se leen bien en claro y oscuro. */
const STYLE: Record<string, { bar: string; icon: typeof Banknote }> = {
  efectivo: { bar: "bg-green-600", icon: Banknote },
  nequi: { bar: "bg-fuchsia-600", icon: Smartphone },
  daviplata: { bar: "bg-red-600", icon: Smartphone },
  transferencia: { bar: "bg-sky-600", icon: Smartphone },
  tarjeta: { bar: "bg-amber-500", icon: CreditCard },
};
const OTHER = { bar: "bg-slate-500", icon: Wallet };

const PERIOD_LABEL: Record<string, string> = {
  all: "Dinero recibido en todas las ventas",
  today: "Dinero recibido hoy",
  week: "Dinero recibido en los últimos 7 días",
  month: "Dinero recibido en el último mes",
};

const ventas = (n: number) => `${n} ${n === 1 ? "venta" : "ventas"}`;
const abonos = (n: number) => `${n} ${n === 1 ? "abono" : "abonos"}`;

interface Props {
  report: Report;
  filter: string;
  /** Con búsqueda activa solo se cuentan las ventas que coinciden; los abonos no. */
  searching?: boolean;
  /** false = no se pudieron traer los abonos (solo se cuentan las ventas). */
  paymentsLoaded: boolean;
}

export function PaymentMethodReport({ report, filter, searching, paymentsLoaded }: Props) {
  const period = PERIOD_LABEL[filter] ?? "Dinero recibido en este período";

  return (
    <Card data-guide="sales-payment-methods" aria-labelledby="payment-methods-title">
      <CardContent className="pt-4 md:pt-6">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="payment-methods-title" className="text-base font-semibold md:text-lg">
            ¿Cómo te pagaron?
          </h2>
          <p className="text-xs text-gray-500 md:text-sm">
            {searching ? "Ventas que coinciden con la búsqueda" : period}
          </p>
        </div>

        <ul className="space-y-3">
          {report.rows.map((row) => {
            const style = STYLE[row.method] ?? OTHER;
            const Icon = style.icon;
            const percent = Math.round(row.share * 100);
            const details = [
              row.salesCount > 0 || row.paymentsCount === 0 ? ventas(row.salesCount) : null,
              row.paymentsCount > 0
                ? `${abonos(row.paymentsCount)} de fiado (${formatCurrency(row.paymentsTotal)})`
                : null,
            ].filter(Boolean);
            return (
              <li key={row.method}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <span
                      className={cn(
                        "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white",
                        style.bar
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "font-medium leading-tight",
                          row.method === NO_METHOD && "text-gray-600"
                        )}
                      >
                        {row.label}
                      </p>
                      <p className="text-xs text-gray-500">{details.join(" · ")}</p>
                    </div>
                  </div>
                  <p className="shrink-0 text-right font-num text-base font-bold md:text-lg">
                    {formatCurrency(row.total)}
                  </p>
                </div>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-100"
                  role="img"
                  aria-label={`${row.label}: ${percent}% de lo recibido`}
                >
                  <div className={cn("h-full rounded-full", style.bar)} style={{ width: `${percent}%` }} />
                </div>
              </li>
            );
          })}
        </ul>

        <dl className="mt-4 space-y-1.5 border-t border-gray-200 pt-3 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="font-semibold">Dinero recibido</dt>
            <dd className="font-num text-lg font-bold text-green-600">
              {formatCurrency(report.receivedTotal)}
            </dd>
          </div>
          {report.credit.count > 0 && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="flex items-center gap-1.5 text-gray-600">
                <HandCoins className="h-4 w-4 shrink-0" aria-hidden="true" />
                Fiado ({ventas(report.credit.count)}, aún no es plata en mano)
              </dt>
              <dd className="font-num font-semibold">{formatCurrency(report.credit.total)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-gray-600">Total vendido ({ventas(report.soldCount)})</dt>
            <dd className="font-num font-semibold">{formatCurrency(report.soldTotal)}</dd>
          </div>
        </dl>

        {(report.cancelledCount > 0 || (!paymentsLoaded && !searching)) && (
          <p className="mt-2 text-xs text-gray-500">
            {report.cancelledCount > 0 &&
              (report.cancelledCount === 1
                ? "No se cuenta 1 venta anulada. "
                : `No se cuentan ${report.cancelledCount} ventas anuladas. `)}
            {!paymentsLoaded && !searching && "Los abonos de fiado no se pudieron cargar; solo se cuentan las ventas."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
