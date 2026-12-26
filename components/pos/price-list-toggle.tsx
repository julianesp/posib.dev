"use client";

/**
 * Punto de venta: con qué lista de precios se vende (Lista 1 local, Lista 2 por
 * fuera). Cambiarla recalcula los precios del carrito.
 */
import { PRICE_LISTS, type PriceList } from "@/lib/price-lists";
import { cn } from "@/lib/utils";

interface PriceListToggleProps {
  value: PriceList;
  onChange: (list: PriceList) => void;
  disabled?: boolean;
}

export function PriceListToggle({ value, onChange, disabled }: PriceListToggleProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Lista de precios"
      className="grid grid-cols-2 gap-1 rounded-lg border border-gray-300 bg-gray-50 p-1"
      data-guide="pos-price-list"
    >
      {([1, 2] as PriceList[]).map((list) => {
        const active = value === list;
        return (
          <button
            key={list}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(list)}
            className={cn(
              "min-h-10 rounded-md px-2 py-1 text-left text-xs leading-tight transition-colors disabled:opacity-60",
              active
                ? list === 2
                  ? "bg-brand text-white shadow-sm"
                  : "bg-white text-gray-950 shadow-sm ring-1 ring-gray-300"
                : "text-gray-600 hover:bg-white",
            )}
          >
            <span className="block text-sm font-semibold">{PRICE_LISTS[list].name}</span>
            <span className={cn("block", active && list === 2 ? "text-white/90" : "text-gray-500")}>
              {PRICE_LISTS[list].short}
            </span>
          </button>
        );
      })}
    </div>
  );
}
