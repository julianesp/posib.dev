"use client";

/**
 * Tienda Online → "Precios en la tienda online": aumento en % sobre el precio
 * de venta del local para todo lo que se vende por internet. En la caja se
 * sigue cobrando el precio del local. Cada producto puede tener además su
 * propio precio online (formulario del producto).
 */
import { Globe } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/utils";
import { MAX_ONLINE_MARKUP, normalizeOnlineMarkup, onlinePrice } from "@/lib/online-price";

const EXAMPLE_PRICES = [2500, 10000];

interface OnlineMarkupCardProps {
  /** Lo escrito en el campo de porcentaje. */
  value: string;
  onChange: (value: string) => void;
}

export function OnlineMarkupCard({ value, onChange }: OnlineMarkupCardProps) {
  const markup = normalizeOnlineMarkup(value);
  const tooHigh = Number(value) > MAX_ONLINE_MARKUP;

  return (
    <Card id="precios-online" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="h-5 w-5" />
          Precios en la Tienda Online
        </CardTitle>
        <CardDescription>
          Sube los precios de lo que vendes por internet. En la caja se cobra el precio de siempre.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="onlineMarkup">Aumento para ventas online (%)</Label>
          <div className="flex items-center gap-2">
            <Input
              id="onlineMarkup"
              type="number"
              inputMode="decimal"
              min="0"
              max={MAX_ONLINE_MARKUP}
              step="any"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="0"
              className="max-w-[8rem]"
              aria-describedby="onlineMarkupHelp"
            />
            <span className="text-lg font-semibold text-gray-500" aria-hidden>
              %
            </span>
          </div>
          <p id="onlineMarkupHelp" className="text-xs text-gray-500">
            En 0, la tienda online cobra lo mismo que el local. El precio con aumento se redondea a los $100.
          </p>
          {tooHigh && (
            <p className="text-xs text-amber-700" role="status">
              El aumento máximo es {MAX_ONLINE_MARKUP}%. Se guardará {MAX_ONLINE_MARKUP}%.
            </p>
          )}
        </div>

        <div className="rounded-lg bg-gray-50 p-3" data-testid="online-markup-example">
          <p className="mb-2 text-xs font-medium text-gray-600">Así quedan los precios:</p>
          <ul className="space-y-1 text-sm">
            {EXAMPLE_PRICES.map((price) => (
              <li key={price} className="flex flex-wrap justify-between gap-x-3">
                <span className="text-gray-600">En el local {formatCurrency(price)}</span>
                <span className="font-semibold text-gray-900">
                  Por internet {formatCurrency(onlinePrice(price, markup))}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-gray-500">
          ¿Un producto necesita otro precio? Ábrelo en Productos y escribe su precio en &quot;Precio en la Tienda Online&quot;.
        </p>
      </CardContent>
    </Card>
  );
}
