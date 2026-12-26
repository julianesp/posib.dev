"use client";

/**
 * Precio en la tienda online (formulario del producto).
 *
 * La tienda online cobra el precio de venta del local más el aumento que el
 * tendero puso en Tienda Online, o el precio online propio que escriba aquí.
 * La cuenta es la misma que hace el Worker al cobrar (lib/online-price.ts).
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
  /** Aumento de la tienda online en %, de Tienda Online. */
  markup: number;
  /** Lo escrito en "Precio online" (vacío = usar el aumento). */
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
          Precio en la Tienda Online
        </CollapsibleCardTitle>
        <p className="mb-4 text-sm text-gray-600">
          Lo que paga un cliente que compra por internet. En la caja se sigue cobrando el precio de venta.
        </p>
      </CollapsibleCardHeader>
      <CollapsibleCardContent className="space-y-3 pb-4">
        <div className="rounded-lg border bg-white p-3" data-testid="online-price-result">
          <p className="text-xs text-gray-500">En la tienda online se vende a</p>
          <p className="text-xl font-bold text-gray-900">
            {formatCurrency(finalPrice)}
            {suffix && <span className="text-sm font-normal text-gray-500">{suffix}</span>}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {own !== null
              ? "Precio propio de este producto."
              : storeMarkup > 0
                ? `Tu precio de venta (${formatCurrency(base)}) más el ${formatPercent(storeMarkup)} de la tienda online, redondeado a los $100.`
                : "Igual que en el local: tu tienda online no tiene aumento."}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="online_price">Precio online propio{suffix} (opcional)</Label>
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
            Déjalo vacío para usar el aumento de la tienda. Si escribes un precio, ese es el que se cobra por internet.
          </p>
          {own !== null && base > 0 && own < base && (
            <p className="text-xs text-amber-700" role="status">
              Este precio es menor que el del local ({formatCurrency(base)}).
            </p>
          )}
        </div>

        <p className="text-xs text-gray-500">
          {storeMarkup > 0 ? "El aumento para todos los productos se cambia en " : "Puedes subir todos los precios online con un porcentaje en "}
          <Link href="/dashboard/store-config#precios-online" className="font-medium text-brand underline">
            Tienda Online
          </Link>
          .
        </p>
      </CollapsibleCardContent>
    </CollapsibleCard>
  );
}
