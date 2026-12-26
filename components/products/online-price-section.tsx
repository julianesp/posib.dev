"use client";

/**
 * Lista 2 de precios (formulario del producto): por fuera y tienda online.
 *
 * El "Precio de Venta" es la Lista 1 (local). La Lista 2 es ese precio más el
 * aumento de Configuración → Listas de precios, o el precio propio que se
 * escriba aquí. La cuenta es la misma que hace el Worker al cobrar en la tienda
 * online y el Punto de venta con la Lista 2 (lib/online-price.ts).
 */
import Link from "next/link";
import { Globe } from "lucide-react";
import {
  Card as CollapsibleCard,
  CardContent as CollapsibleCardContent,
  CardHeader as CollapsibleCardHeader,
  CardTitle as CollapsibleCardTitle,
} from "@/components/config/collapsible-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/utils";
import { normalizeOnlineMarkup, normalizeOnlinePriceOverride, onlinePrice } from "@/lib/online-price";

interface OnlinePriceSectionProps {
  /** Precio de venta del local (lo que se escribe en "Precio de Venta"). */
  salePrice: number;
  /** Aumento de la Lista 2 en %, de Configuración → Listas de precios. */
  markup: number;
  /** Lo escrito en "Precio Lista 2" (vacío = usar el aumento). */
  value: string;
  onChange: (value: string) => void;
  /** "por kilo" o "por libra" en productos por peso. */
  unitSuffix?: string;
}

const formatPercent = (n: number) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })}%`;

export function OnlinePriceSection({ salePrice, markup, value, onChange, unitSuffix }: OnlinePriceSectionProps) {
  const base = Number(salePrice) || 0;
  const storeMarkup = normalizeOnlineMarkup(markup);
  const own = normalizeOnlinePriceOverride(value);
  const fromMarkup = onlinePrice(base, storeMarkup);
  const finalPrice = onlinePrice(base, storeMarkup, own);
  const suffix = unitSuffix ? ` ${unitSuffix}` : "";

  return (
    <CollapsibleCard
      defaultOpen={own !== null}
      summary={own !== null ? "Precio propio" : storeMarkup > 0 ? `+${formatPercent(storeMarkup)}` : undefined}
      className="rounded-2xl border-brand/40 bg-brand-light/50/30"
    >
      <CollapsibleCardHeader>
        <CollapsibleCardTitle className="text-base sm:text-lg flex flex-nowrap items-center gap-2 py-4">
          <Globe aria-hidden className="h-5 w-5 shrink-0 text-brand" />
          Lista 2: por fuera y tienda online
        </CollapsibleCardTitle>
        <p className="mb-4 text-sm text-gray-600">
          El precio de venta es la Lista 1 (local). La Lista 2 se cobra en la tienda online y en la caja cuando eliges Lista 2.
        </p>
      </CollapsibleCardHeader>
      <CollapsibleCardContent className="space-y-3 pb-4">
        <div className="rounded-lg border bg-white p-3" data-testid="online-price-result">
          <p className="text-xs text-gray-500">Precio en la Lista 2</p>
          <p className="text-xl font-bold text-gray-900">
            {formatCurrency(finalPrice)}
            {suffix && <span className="text-sm font-normal text-gray-500">{suffix}</span>}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {own !== null
              ? "Precio propio de este producto."
              : storeMarkup > 0
                ? `Tu precio de venta (${formatCurrency(base)}) más el ${formatPercent(storeMarkup)} de la Lista 2, redondeado a los $100.`
                : "Igual que la Lista 1: la Lista 2 no tiene aumento."}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="online_price">Precio Lista 2 propio{suffix} (opcional)</Label>
          <Input
            id="online_price"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={fromMarkup > 0 ? String(fromMarkup) : "0"}
          />
          <p className="text-xs text-gray-500">
            Déjalo vacío para usar el aumento de la Lista 2. Si escribes un precio, ese es el de este producto en la Lista 2.
          </p>
          {own !== null && base > 0 && own < base && (
            <p className="text-xs text-amber-700" role="status">
              Este precio es menor que el de la Lista 1 ({formatCurrency(base)}).
            </p>
          )}
        </div>

        <p className="text-xs text-gray-500">
          {storeMarkup > 0 ? "El aumento para todos los productos se cambia en " : "Puedes subir toda la Lista 2 con un porcentaje en "}
          <Link href="/dashboard/config#listas-precios" className="font-medium text-brand underline">
            Configuración → Listas de precios
          </Link>
          .
        </p>
      </CollapsibleCardContent>
    </CollapsibleCard>
  );
}
