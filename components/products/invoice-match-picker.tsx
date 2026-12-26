"use client";

import { Check, HelpCircle, Link2, Plus } from "lucide-react";
import type { Product } from "@/lib/cloudflare-api";
import type { MatchCandidate } from "@/lib/product-match";
import { cn, formatCurrency } from "@/lib/utils";

/**
 * Cómo quedó un renglón de la factura frente a los productos de la tienda:
 *  - linked: se suma a un producto que ya existe (seguro o elegido).
 *  - ask: se parece a uno o varios; el tendero tiene que decir cuál o "es nuevo".
 *  - new: se crea un producto nuevo.
 */
export type InvoiceRowMatch =
  | { kind: "linked"; product: Product; how: "barcode" | "alias" | "name" | "picked" }
  | { kind: "ask"; candidates: MatchCandidate<Product>[] }
  | { kind: "new"; candidates: MatchCandidate<Product>[]; chosen: boolean };

/** Elección del tendero en un renglón: id de un producto o "new". Sin elección = automático. */
export type InvoiceRowChoice = string | "new" | undefined;

/**
 * Resuelve el renglón con lo que eligió el tendero y lo que encontró el
 * buscador (lib/product-match.ts).
 */
export function resolveInvoiceRow(
  choice: InvoiceRowChoice,
  match: { sure?: Product; reason?: "barcode" | "alias" | "name"; candidates: MatchCandidate<Product>[] },
  byId: Map<string, Product>,
): InvoiceRowMatch {
  const candidates = match.sure ? [{ product: match.sure, score: 1 }, ...match.candidates] : match.candidates;
  if (choice === "new") return { kind: "new", candidates, chosen: true };
  if (choice) {
    const picked = byId.get(choice);
    if (picked) return { kind: "linked", product: picked, how: "picked" };
  }
  if (match.sure) return { kind: "linked", product: match.sure, how: match.reason || "name" };
  if (match.candidates.length > 0) return { kind: "ask", candidates: match.candidates };
  return { kind: "new", candidates: [], chosen: false };
}

const stockText = (stock: number | undefined) =>
  Number(Number(stock || 0).toFixed(3)).toLocaleString("es-CO");

interface Props {
  rowName: string;
  quantity: number;
  match: InvoiceRowMatch;
  onPick: (productId: string) => void;
  onNew: () => void;
  /** Volver a lo automático (deshacer "es nuevo"). */
  onReset: () => void;
  compact?: boolean;
}

export function InvoiceMatchPicker({ rowName, quantity, match, onPick, onNew, onReset, compact }: Props) {
  if (match.kind === "ask") {
    return (
      <div
        role="group"
        aria-label={`¿${rowName} es un producto que ya tienes?`}
        className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm"
      >
        <p className="flex items-start gap-1.5 font-medium text-amber-900">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {match.candidates.length === 1
            ? "Se parece a un producto que ya tienes. ¿Es este?"
            : "Se parece a productos que ya tienes. ¿Es alguno de estos?"}
        </p>
        <ul className="space-y-1.5">
          {match.candidates.map(({ product }) => (
            <li
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-2.5 py-2"
            >
              <span className="min-w-0">
                <span className="block font-semibold text-gray-900">{product.name}</span>
                <span className="block text-xs text-gray-600">
                  {product.barcode ? `Código ${product.barcode} · ` : ""}
                  Tienes {stockText(product.stock)} · Vende a {formatCurrency(product.sale_price)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onPick(product.id)}
                className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md bg-brand px-3 text-sm font-medium text-white hover:bg-brand-hover"
              >
                <Check className="h-4 w-4" aria-hidden />
                Sí, es este
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-800 hover:bg-gray-50"
        >
          <Plus className="h-4 w-4" aria-hidden />
          No, es un producto nuevo
        </button>
      </div>
    );
  }

  if (match.kind === "linked") {
    const { product } = match;
    const sameName = product.name.trim().toLowerCase() === rowName.trim().toLowerCase();
    return (
      <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs", compact && "text-[11px]")}>
        <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-800">
          <Link2 className="h-3.5 w-3.5" aria-hidden />
          {sameName ? "Ya lo tienes" : <>Se suma a «{product.name}»</>}
          {" · "}quedará con {stockText(Number(product.stock || 0) + quantity)}
        </span>
        {match.how !== "barcode" && (
          <button
            type="button"
            onClick={onNew}
            className="cursor-pointer text-gray-600 underline underline-offset-2 hover:text-gray-900"
          >
            No es este
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs", compact && "text-[11px]")}>
      <span className="rounded-full bg-brand-light px-2 py-0.5 font-medium text-brand">Nuevo</span>
      {match.chosen && match.candidates.length > 0 && (
        <button
          type="button"
          onClick={onReset}
          className="cursor-pointer text-gray-600 underline underline-offset-2 hover:text-gray-900"
        >
          ¿Era «{match.candidates[0].product.name}»?
        </button>
      )}
    </div>
  );
}
