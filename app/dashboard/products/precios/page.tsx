"use client";

// Precios del día y merma (verdulería / fruver).
// - Cambiar precios de muchos productos en una sola pantalla, cada día de surtido.
// - Registrar lo que se daña (merma): descuenta el inventario y guarda lo que costó.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Loader2, Search, Save, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getProducts,
  updateProduct,
  createProductLoss,
  getProductLosses,
  deleteProductLoss,
  type Product,
  type ProductLoss,
} from "@/lib/cloudflare-api";
import { formatCurrency, cn } from "@/lib/utils";
import {
  isSoldByWeight,
  weightUnitOf,
  formatQuantity,
  formatWeight,
  parseDecimalInput,
} from "@/lib/weight";

type Draft = { sale?: string; cost?: string };

const LOSS_REASONS = ["Se pudrió", "Se golpeó", "Se maduró", "Otro"];

function unitLabel(p: Product): string {
  return isSoldByWeight(p) ? weightUnitOf(p) : "und";
}

function stockLabel(p: Product): string {
  return isSoldByWeight(p)
    ? formatWeight(p.stock, weightUnitOf(p))
    : `${Math.round(p.stock)} und`;
}

export default function DailyPricesPage() {
  const { getToken } = useAuth();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [onlyWeight, setOnlyWeight] = useState(true);
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [lossFor, setLossFor] = useState<string | null>(null);
  const [lossQty, setLossQty] = useState("");
  const [lossReason, setLossReason] = useState(LOSS_REASONS[0]);
  const [lossSaving, setLossSaving] = useState(false);
  const [losses, setLosses] = useState<{ losses: ProductLoss[]; total_cost: number } | null>(null);

  const fetchData = () =>
    Promise.all([
      getProducts(getToken, { force: true }),
      getProductLosses(getToken, 30).catch(() => ({ losses: [], total_cost: 0 })),
    ]);

  const load = async () => {
    const [list, lossData] = await fetchData();
    setProducts(list);
    setLosses(lossData);
  };

  useEffect(() => {
    let cancelled = false;
    fetchData()
      .then(([list, lossData]) => {
        if (cancelled) return;
        setProducts(list);
        setLosses(lossData);
        // Si la tienda aún no tiene productos por peso, mostrar todos
        if (!list.some((p) => isSoldByWeight(p))) setOnlyWeight(false);
      })
      .catch(() => toast.error("No se pudieron cargar los productos"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasWeight = !!products?.some((p) => isSoldByWeight(p));

  const visible = useMemo(() => {
    if (!products) return [];
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => p.is_active !== 0 && p.is_active !== false)
      .filter((p) => !onlyWeight || isSoldByWeight(p))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.barcode || "").toLowerCase() === q,
      )
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [products, onlyWeight, query]);

  const changed = useMemo(() => {
    if (!products) return [];
    return products
      .map((p) => {
        const d = drafts[p.id];
        if (!d) return null;
        const sale = d.sale !== undefined ? parseDecimalInput(d.sale) : p.sale_price;
        const cost = d.cost !== undefined ? parseDecimalInput(d.cost) : p.cost_price;
        if (!Number.isFinite(sale) || !Number.isFinite(cost)) return null;
        if (sale === p.sale_price && cost === p.cost_price) return null;
        return { product: p, sale, cost };
      })
      .filter((x): x is { product: Product; sale: number; cost: number } => !!x);
  }, [drafts, products]);

  const setDraft = (id: string, field: keyof Draft, value: string) => {
    if (value !== "" && !/^\d*[.,]?\d*$/.test(value)) return;
    setDrafts((d) => ({ ...d, [id]: { ...d[id], [field]: value } }));
  };

  const saveAll = async () => {
    if (changed.length === 0) return;
    setSaving(true);
    let ok = 0;
    try {
      for (const c of changed) {
        await updateProduct(c.product.id, { sale_price: c.sale, cost_price: c.cost }, getToken);
        ok++;
      }
      toast.success(ok === 1 ? "Precio actualizado" : `${ok} precios actualizados`);
      setDrafts({});
      await load();
    } catch {
      toast.error(`Se guardaron ${ok} de ${changed.length}. Intenta de nuevo.`);
    } finally {
      setSaving(false);
    }
  };

  const openLoss = (id: string) => {
    setLossFor((cur) => (cur === id ? null : id));
    setLossQty("");
    setLossReason(LOSS_REASONS[0]);
  };

  const saveLoss = async (p: Product) => {
    const qty = parseDecimalInput(lossQty);
    if (!(qty > 0)) {
      toast.error("Escribe cuánto se dañó");
      return;
    }
    setLossSaving(true);
    try {
      await createProductLoss({ product_id: p.id, quantity: qty, reason: lossReason }, getToken);
      toast.success(`Merma registrada: ${formatQuantity(qty, p)} de ${p.name}`);
      setLossFor(null);
      await load();
    } catch {
      toast.error("No se pudo registrar la merma");
    } finally {
      setLossSaving(false);
    }
  };

  const undoLoss = async (l: ProductLoss) => {
    try {
      await deleteProductLoss(l.id, getToken);
      toast.success("Merma deshecha; el inventario volvió");
      await load();
    } catch {
      toast.error("No se pudo deshacer");
    }
  };

  const productById = useMemo(
    () => new Map((products ?? []).map((p) => [p.id, p])),
    [products],
  );

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-center gap-2">
        <Link href="/dashboard/products">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="mr-1 h-4 w-4" /> Productos
          </Button>
        </Link>
      </div>
      <div>
        <h1 className="text-2xl font-bold">Precios del día y merma</h1>
        <p className="text-sm text-gray-600">
          Cambia los precios de una vez cuando llega el surtido, y anota lo que se daña para que el
          inventario y la ganancia cuadren.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto o código corto"
            className="pl-9"
          />
        </div>
        {hasWeight && (
          <div className="grid grid-cols-2 gap-1 rounded-lg border p-1 bg-white">
            {[
              { v: true, label: "Por peso" },
              { v: false, label: "Todos" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                onClick={() => setOnlyWeight(o.v)}
                className={cn(
                  "rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer",
                  onlyWeight === o.v ? "bg-brand text-white" : "text-gray-700",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!products ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : visible.length === 0 ? (
        <p className="py-10 text-center text-gray-600">
          No hay productos{onlyWeight ? " por peso" : ""} que coincidan.
        </p>
      ) : (
        <div className="divide-y rounded-xl border bg-white">
          {visible.map((p) => {
            const d = drafts[p.id] ?? {};
            const isChanged = changed.some((c) => c.product.id === p.id);
            const u = unitLabel(p);
            return (
              <div key={p.id} className={cn("p-3 space-y-2", isChanged && "bg-amber-50")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="font-semibold leading-tight">{p.name}</p>
                    <p className="text-xs text-gray-600">
                      {p.barcode ? `Código ${p.barcode} · ` : ""}Hay {stockLabel(p)}
                    </p>
                  </div>
                  <label className="flex flex-col text-[11px] text-gray-600">
                    Compra /{u}
                    <Input
                      inputMode="decimal"
                      value={d.cost ?? String(p.cost_price ?? 0)}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setDraft(p.id, "cost", e.target.value)}
                      className="h-10 w-24 text-right font-num"
                      aria-label={`Precio de compra de ${p.name}`}
                    />
                  </label>
                  <label className="flex flex-col text-[11px] text-gray-600">
                    Venta /{u}
                    <Input
                      inputMode="decimal"
                      value={d.sale ?? String(p.sale_price ?? 0)}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setDraft(p.id, "sale", e.target.value)}
                      className="h-10 w-28 text-right font-num text-base font-bold"
                      aria-label={`Precio de venta de ${p.name}`}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-10 self-end"
                    onClick={() => openLoss(p.id)}
                  >
                    <Trash2 className="mr-1 h-4 w-4" /> Se dañó
                  </Button>
                </div>

                {lossFor === p.id && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
                    <p className="text-sm font-medium">¿Cuánto de {p.name} se dañó?</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        autoFocus
                        inputMode="decimal"
                        value={lossQty}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "" || /^\d*[.,]?\d*$/.test(v)) setLossQty(v);
                        }}
                        placeholder="0"
                        className="h-10 w-24 text-right font-num"
                      />
                      <span className="text-sm">{u}</span>
                      {LOSS_REASONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setLossReason(r)}
                          className={cn(
                            "rounded-full border px-3 py-1 text-xs cursor-pointer",
                            lossReason === r ? "border-red-500 bg-red-500 text-white" : "border-gray-300 bg-white",
                          )}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                    {parseDecimalInput(lossQty) > 0 && (
                      <p className="text-xs text-gray-700">
                        Pierdes unos {formatCurrency(Math.round((p.cost_price || 0) * parseDecimalInput(lossQty)))} (a precio de compra).
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setLossFor(null)}>
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        className="bg-red-600 hover:bg-red-700 text-white"
                        disabled={lossSaving}
                        onClick={() => saveLoss(p)}
                      >
                        {lossSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Registrar merma"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Merma de los últimos 30 días */}
      {losses && losses.losses.length > 0 && (
        <div className="rounded-xl border bg-white p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Merma de los últimos 30 días</h2>
            <p className="font-num font-bold text-red-600">{formatCurrency(losses.total_cost)}</p>
          </div>
          <ul className="divide-y text-sm">
            {losses.losses.slice(0, 30).map((l) => {
              const p = productById.get(l.product_id);
              return (
                <li key={l.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <strong>{formatQuantity(l.quantity, p)}</strong> de {l.product_name}
                    </p>
                    <p className="text-xs text-gray-600">
                      {new Date(l.created_at).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}
                      {l.reason ? ` · ${l.reason}` : ""}
                    </p>
                  </div>
                  <span className="font-num text-red-600">{formatCurrency(l.total_cost)}</span>
                  <Button size="sm" variant="ghost" onClick={() => undoLoss(l)} aria-label="Deshacer">
                    <Undo2 className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Guardar: fijo abajo mientras haya cambios */}
      {changed.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="text-sm">
              {changed.length === 1 ? "1 precio cambiado" : `${changed.length} precios cambiados`}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDrafts({})} disabled={saving}>
                Descartar
              </Button>
              <Button className="bg-brand hover:bg-brand-hover" onClick={saveAll} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Guardar precios
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
