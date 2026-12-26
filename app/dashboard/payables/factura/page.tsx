"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Camera, ImagePlus, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ApiError,
  getProducts,
  getSuppliers,
  savePayableInvoice,
  tenantHeaders,
  type Product,
  type Supplier,
} from "@/lib/cloudflare-api";
import { cn, formatCurrency } from "@/lib/utils";
import {
  buildProductIndex,
  findProductMatch,
  loadInvoiceAliases,
  rememberInvoiceAliases,
} from "@/lib/product-match";
import {
  InvoiceMatchPicker,
  resolveInvoiceRow,
  type InvoiceRowChoice,
  type InvoiceRowMatch,
} from "@/components/products/invoice-match-picker";

const MAX_PHOTOS = 6;
// Lado mayor de cada foto: suficiente para leer la letra pequeña de una factura
// sin mandar fotos de 10 MB desde el celular.
const MAX_SIDE_PX = 2000;
const DEFAULT_MARGIN = 30;

const PLAZOS = [
  { id: "8", label: "8 días" },
  { id: "15", label: "15 días" },
  { id: "30", label: "30 días" },
  { id: "fecha", label: "Otra fecha" },
  { id: "sin", label: "Sin fecha" },
] as const;
type Plazo = (typeof PLAZOS)[number]["id"];

interface Photo {
  id: string;
  base64: string;
  preview: string;
}

interface Row {
  key: string;
  /** Nombre tal como lo leyó la IA (para recordar a qué producto corresponde). */
  readName: string;
  /** Lo que eligió el tendero: id de un producto que ya tiene, "new" o automático. */
  choice?: InvoiceRowChoice;
  name: string;
  quantity: string;
  cost: string;
  sale: string;
  barcode?: string;
}

interface ReadResult {
  items: { name: string; quantity: number; cost_price: number; barcode?: string }[];
  supplier_name?: string;
  invoice_number?: string;
  invoice_date?: string;
  total?: number;
  payment_terms?: "contado" | "credito";
  credit_days?: number;
  due_date?: string;
}

async function resizeToJpeg(file: File): Promise<{ base64: string; preview: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la foto");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { base64: dataUrl.split(",")[1], preview: dataUrl };
}

const digits = (text: string) => text.replace(/\D/g, "");
const pesos = (text: string) => Number(digits(text)) || 0;
const formatPesos = (text: string) => {
  const d = digits(text).slice(0, 10);
  return d ? Number(d).toLocaleString("es-CO") : "";
};
/** Cantidad con coma o punto decimal (kilos): "2,5" -> 2.5 */
const parseQty = (text: string) => {
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

let rowSeq = 0;
const newKey = () => `r${++rowSeq}`;

export default function InvoicePhotoPage() {
  const router = useRouter();
  const { getToken } = useAuth();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [reading, setReading] = useState(false);
  const [step, setStep] = useState<"photos" | "review">("photos");
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Revisión
  const [rows, setRows] = useState<Row[]>([]);
  const [supplierName, setSupplierName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [invoiceTotal, setInvoiceTotal] = useState("");
  const [margin, setMargin] = useState(DEFAULT_MARGIN);
  const [paid, setPaid] = useState<boolean | null>(null);
  const [plazo, setPlazo] = useState<Plazo | null>("15");
  const [dueDate, setDueDate] = useState("");
  const [fromCash, setFromCash] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duplicateMsg, setDuplicateMsg] = useState<string | null>(null);

  useEffect(() => {
    getProducts(getToken)
      .then(setProducts)
      .catch(() => toast.error("No se pudieron cargar tus productos"));
    getSuppliers(getToken)
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, [getToken]);

  // Reconocer productos que ya tienes: por código, por un nombre que ya uniste
  // antes, por el mismo nombre escrito distinto ("1K" = "1 KILO") o, si solo se
  // parece, preguntando "¿Es este producto?" (lib/product-match.ts).
  const productIndex = useMemo(() => buildProductIndex(products), [products]);
  // Nombres de factura que el tendero ya unió con sus productos (este navegador).
  // Solo se usan después de leer una factura, así que no cambian lo que pinta el servidor.
  const [aliases] = useState<Record<string, string>>(loadInvoiceAliases);
  const resolveRow = useCallback(
    (row: Row): InvoiceRowMatch =>
      resolveInvoiceRow(
        row.choice,
        findProductMatch(productIndex, { name: row.name, barcode: row.barcode }, aliases),
        productIndex.byId,
      ),
    [productIndex, aliases],
  );
  const matchOf = useCallback(
    (row: Row): Product | undefined => {
      const m = resolveRow(row);
      return m.kind === "linked" ? m.product : undefined;
    },
    [resolveRow],
  );
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return toast.error(`Máximo ${MAX_PHOTOS} fotos por factura`);
    const list = Array.from(files).slice(0, room);
    if (files.length > room) toast.info(`Solo se agregaron ${room}: el máximo es ${MAX_PHOTOS} fotos`);
    try {
      const added = await Promise.all(
        list.map(async (f) => ({ id: newKey(), ...(await resizeToJpeg(f)) })),
      );
      setPhotos((prev) => [...prev, ...added]);
    } catch {
      toast.error("No se pudo abrir una de las fotos");
    }
  };

  const readInvoice = async () => {
    if (photos.length === 0) return toast.error("Toma al menos una foto de la factura");
    setReading(true);
    try {
      const res = await fetch("/api/ai/read-invoice", {
        method: "POST",
        headers: tenantHeaders(),
        body: JSON.stringify({ images: photos.map((p) => ({ base64: p.base64, mimeType: "image/jpeg" })) }),
      });
      const data = (await res.json().catch(() => ({}))) as ReadResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo leer la factura");
      if (!data.items?.length) {
        toast.warning("La IA no encontró productos. Prueba con fotos más claras y derechas.");
        return;
      }

      const factor = 1 + margin / 100;
      setRows(
        data.items.map((it) => ({
          key: newKey(),
          readName: it.name,
          name: it.name,
          quantity: String(it.quantity).replace(".", ","),
          cost: formatPesos(String(it.cost_price)),
          // Precio sugerido para si queda como nuevo; si se suma a uno que ya
          // tienes, se muestra y se conserva el precio de ese.
          sale: formatPesos(String(Math.round(it.cost_price * factor))),
          barcode: it.barcode,
        })),
      );
      const known = data.supplier_name
        ? suppliers.find((s) => norm(s.name) === norm(data.supplier_name!))
        : undefined;
      setSupplierName(known?.name || data.supplier_name || "");
      setInvoiceNumber(data.invoice_number || "");
      setInvoiceDate(data.invoice_date || "");
      setInvoiceTotal(data.total ? formatPesos(String(data.total)) : "");
      if (data.payment_terms === "contado") setPaid(true);
      else if (data.payment_terms === "credito" || data.credit_days || data.due_date) setPaid(false);
      else setPaid(null);
      if (data.due_date) {
        setPlazo("fecha");
        setDueDate(data.due_date);
      } else if (data.credit_days) {
        const preset = PLAZOS.find((p) => p.id === String(data.credit_days));
        setPlazo(preset ? preset.id : "fecha");
        if (!preset) {
          const base = data.invoice_date ? new Date(`${data.invoice_date}T12:00:00`) : new Date();
          base.setDate(base.getDate() + data.credit_days);
          setDueDate(base.toISOString().split("T")[0]);
        }
      }
      setDuplicateMsg(null);
      setStep("review");
      toast.success(`La IA leyó ${data.items.length} productos. Revísalos antes de guardar.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo leer la factura");
    } finally {
      setReading(false);
    }
  };

  const updateRow = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const changeMargin = (next: number) => {
    setMargin(next);
    const factor = 1 + next / 100;
    setRows((prev) => prev.map((r) => ({ ...r, sale: formatPesos(String(Math.round(pesos(r.cost) * factor))) })));
  };

  const productsTotal = rows.reduce((sum, r) => sum + Math.round(parseQty(r.quantity) * pesos(r.cost)), 0);
  const totalValue = pesos(invoiceTotal) || productsTotal;
  const diff = pesos(invoiceTotal) ? pesos(invoiceTotal) - productsTotal : 0;
  const newCount = rows.filter((r) => !matchOf(r)).length;
  const askCount = rows.filter((r) => resolveRow(r).kind === "ask").length;

  const save = async (allowDuplicate = false) => {
    if (!supplierName.trim()) return toast.error("Escribe el nombre del proveedor");
    if (rows.length === 0) return toast.error("No hay productos para guardar");
    const bad = rows.find((r) => !r.name.trim() || parseQty(r.quantity) <= 0);
    if (bad) return toast.error(`Revisa el nombre y la cantidad de "${bad.name || "un producto"}"`);
    const pending = rows.find((r) => resolveRow(r).kind === "ask");
    if (pending) {
      rowRefs.current.get(pending.key)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return toast.error(`Dinos si "${pending.name}" es un producto que ya tienes o es nuevo`);
    }
    if (paid === null) return toast.error("Dinos si la pagaste o quedó debiendo");
    if (paid === false && plazo === "fecha" && !dueDate) return toast.error("Elige la fecha de pago");

    const known = suppliers.find((s) => norm(s.name) === norm(supplierName));
    setSaving(true);
    try {
      const res = await savePayableInvoice(
        {
          ...(known ? { supplier_id: known.id } : { supplier_name: supplierName.trim() }),
          invoice_number: invoiceNumber.trim() || undefined,
          issue_date: invoiceDate || undefined,
          invoice_total: totalValue,
          items: rows.map((r) => {
            const existing = matchOf(r);
            return {
              ...(existing ? { product_id: existing.id } : { sale_price: pesos(r.sale) }),
              name: r.name.trim(),
              barcode: r.barcode || undefined,
              quantity: parseQty(r.quantity),
              unit_cost: pesos(r.cost),
            };
          }),
          paid,
          ...(paid
            ? { from_cash: fromCash }
            : plazo === "fecha"
              ? { due_date: dueDate }
              : plazo && plazo !== "sin"
                ? { credit_days: Number(plazo) }
                : {}),
          allow_duplicate: allowDuplicate,
        },
        getToken,
      );
      // Recordar los nombres de esta factura que el tendero unió con sus
      // productos, para no volver a preguntar la próxima vez.
      rememberInvoiceAliases(
        rows.flatMap((r) => {
          const m = resolveRow(r);
          return m.kind === "linked" && m.how !== "barcode" ? [{ invoiceName: r.readName, product: m.product }] : [];
        }),
      );
      const partes = [
        res.updated > 0 && `${res.updated} sumados al inventario`,
        res.created > 0 && `${res.created} productos nuevos`,
      ].filter(Boolean);
      toast.success(`Factura guardada: ${partes.join(" y ")}.`);
      if (res.bill) toast.info(`Quedó la deuda de ${formatCurrency(res.total)} con ${res.bill.supplier_name}.`);
      else if (fromCash && !res.cash_open) toast.info("No había caja abierta: el pago no salió de la caja.");
      router.push("/dashboard/payables");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setDuplicateMsg(error.message);
      } else {
        toast.error(error instanceof Error ? error.message : "No se pudo guardar la factura");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard/payables"
          aria-label="Volver a cuentas por pagar"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-gray-900 md:text-2xl">Subir factura con foto</h1>
          <p className="text-sm text-gray-600">
            Suma los productos al inventario y, si quedaste debiendo, anota la deuda.
          </p>
        </div>
      </div>

      {step === "photos" && (
        <div className="space-y-4 rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-700">
            Toma una foto por cada hoja de la factura (hasta {MAX_PHOTOS}). Que se vea derecha, con buena luz y sin
            cortar los números.
          </p>

          {photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.map((p, i) => (
                <li key={p.id} className="relative overflow-hidden rounded-lg border bg-gray-50">
                  {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (data URL) */}
                  <img src={p.preview} alt={`Hoja ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                  <span className="absolute left-1 top-1 rounded bg-white/90 px-1.5 text-xs font-semibold text-gray-800">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`Quitar hoja ${i + 1}`}
                    disabled={reading}
                    onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                    className="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/90 text-gray-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {photos.length < MAX_PHOTOS && (
            <div className="grid grid-cols-2 gap-2">
              <label
                className={cn(
                  "flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand/40 bg-brand-light/50 text-sm font-medium text-brand hover:bg-brand-light",
                  reading && "pointer-events-none opacity-50",
                )}
              >
                <Camera className="h-6 w-6" />
                {photos.length === 0 ? "Tomar foto" : "Otra hoja"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              <label
                className={cn(
                  "flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50",
                  reading && "pointer-events-none opacity-50",
                )}
              >
                <ImagePlus className="h-6 w-6" />
                Elegir de la galería
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}

          <Button
            className="h-12 w-full cursor-pointer text-base"
            disabled={photos.length === 0 || reading}
            onClick={readInvoice}
          >
            {reading ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Leyendo la factura…
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-5 w-5" />
                Leer factura{photos.length > 1 ? ` (${photos.length} hojas)` : ""}
              </>
            )}
          </Button>
          {reading && (
            <p className="text-center text-xs text-gray-600">
              Puede tardar hasta un minuto, sobre todo con varias hojas. No cierres esta pantalla.
            </p>
          )}
        </div>
      )}

      {step === "review" && (
        <>
          {/* Datos de la factura */}
          <div className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-semibold text-gray-900">Datos de la factura</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="inv-supplier" className="text-sm font-medium text-gray-800">
                  Proveedor
                </label>
                <Input
                  id="inv-supplier"
                  list="inv-suppliers"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="h-11"
                  autoComplete="off"
                  placeholder="Ej: Postobón"
                />
                <datalist id="inv-suppliers">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-number" className="text-sm font-medium text-gray-800">
                  N.º de factura
                </label>
                <Input
                  id="inv-number"
                  value={invoiceNumber}
                  maxLength={60}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-date" className="text-sm font-medium text-gray-800">
                  Fecha
                </label>
                <Input id="inv-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-total" className="text-sm font-medium text-gray-800">
                  Total de la factura
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                  <Input
                    id="inv-total"
                    inputMode="numeric"
                    value={invoiceTotal}
                    placeholder={productsTotal.toLocaleString("es-CO")}
                    onChange={(e) => setInvoiceTotal(formatPesos(e.target.value))}
                    className="pl-7 font-semibold"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Productos */}
          <div className="space-y-3 rounded-xl border bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-gray-900">
                Productos <span className="font-normal text-gray-500">({rows.length})</span>
              </h2>
              {newCount > 0 && (
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  Ganancia para los nuevos
                  <Input
                    type="number"
                    value={margin}
                    min={0}
                    onChange={(e) => changeMargin(Math.max(0, Number(e.target.value)))}
                    className="h-9 w-20"
                  />
                  %
                </label>
              )}
            </div>
            <p className="text-xs text-gray-600">
              Si un producto ya lo tienes con otro nombre, escribe o elige su nombre de tu lista: así se suma a ese y no
              se crea uno repetido.
            </p>
            {askCount > 0 && (
              <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">
                {askCount === 1
                  ? "1 producto se parece a uno que ya tienes. Dinos si es el mismo antes de guardar."
                  : `${askCount} productos se parecen a otros que ya tienes. Dinos si son los mismos antes de guardar.`}
              </p>
            )}

            <datalist id="inv-products">
              {products.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>

            <ul className="space-y-3">
              {rows.map((r) => {
                const match = resolveRow(r);
                const existing = match.kind === "linked" ? match.product : undefined;
                const qty = parseQty(r.quantity);
                return (
                  <li
                    key={r.key}
                    ref={(el) => {
                      if (el) rowRefs.current.set(r.key, el);
                      else rowRefs.current.delete(r.key);
                    }}
                    className={cn("space-y-2 rounded-lg border p-3", match.kind === "ask" && "border-amber-300")}
                  >
                    <div className="flex items-start gap-2">
                      <Input
                        value={r.name}
                        list="inv-products"
                        aria-label="Nombre del producto"
                        // Al cambiar el nombre se vuelve a buscar (y se olvida lo elegido).
                        onChange={(e) => updateRow(r.key, { name: e.target.value, choice: undefined })}
                        className="h-10 flex-1"
                      />
                      <button
                        type="button"
                        aria-label={`Quitar ${r.name}`}
                        onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                        className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-0.5 text-xs text-gray-600">
                        Cantidad
                        <Input
                          inputMode="decimal"
                          value={r.quantity}
                          onChange={(e) => updateRow(r.key, { quantity: e.target.value.replace(/[^\d.,]/g, "") })}
                          className="h-10"
                        />
                      </label>
                      <label className="space-y-0.5 text-xs text-gray-600">
                        Costo c/u
                        <Input
                          inputMode="numeric"
                          value={r.cost}
                          onChange={(e) => {
                            const cost = formatPesos(e.target.value);
                            updateRow(r.key, {
                              cost,
                              sale: formatPesos(String(Math.round(pesos(cost) * (1 + margin / 100)))),
                            });
                          }}
                          className="h-10"
                        />
                      </label>
                      <label className="space-y-0.5 text-xs text-gray-600">
                        Precio venta
                        <Input
                          inputMode="numeric"
                          value={existing ? formatPesos(String(existing.sale_price)) : r.sale}
                          disabled={Boolean(existing)}
                          title={existing ? "Ya lo tienes: su precio de venta no cambia" : undefined}
                          onChange={(e) => updateRow(r.key, { sale: formatPesos(e.target.value) })}
                          className="h-10"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                      {/* La pregunta "¿Es este producto?" va a lo ancho, debajo del valor. */}
                      <div className={cn("min-w-0 flex-1", match.kind === "ask" && "order-last basis-full")}>
                        <InvoiceMatchPicker
                          rowName={r.name}
                          quantity={qty}
                          match={match}
                          onPick={(id) => updateRow(r.key, { choice: id })}
                          onNew={() => updateRow(r.key, { choice: "new" })}
                          onReset={() => updateRow(r.key, { choice: undefined })}
                        />
                      </div>
                      <span className="ml-auto shrink-0 pt-0.5 text-gray-600">
                        {formatCurrency(Math.round(qty * pesos(r.cost)))}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between text-gray-700">
                <span>Suma de los productos</span>
                <span className="font-semibold">{formatCurrency(productsTotal)}</span>
              </div>
              {diff !== 0 && (
                <p className="text-xs text-gray-600">
                  {diff > 0
                    ? `La factura cobra ${formatCurrency(diff)} más que los productos (IVA, fletes u otros cobros).`
                    : `La factura cobra ${formatCurrency(-diff)} menos que los productos (descuentos). Revisa si falta o sobra algún producto.`}
                </p>
              )}
            </div>
          </div>

          {/* Pago */}
          <div className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-semibold text-gray-900">¿La pagaste o quedó debiendo?</h2>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  [false, "Quedé debiendo"],
                  [true, "Ya la pagué"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setPaid(value)}
                  className={cn(
                    "h-12 cursor-pointer rounded-lg border text-sm transition-colors",
                    paid === value
                      ? "border-brand bg-brand-light font-semibold text-brand"
                      : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {paid === false && (
              <div className="space-y-2">
                <p className="text-sm text-gray-800">
                  Se anota una deuda de <strong>{formatCurrency(totalValue)}</strong>. ¿En cuánto tiempo hay que pagar?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PLAZOS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPlazo(p.id)}
                      className={cn(
                        "h-10 cursor-pointer rounded-lg border px-3 text-sm",
                        plazo === p.id
                          ? "border-brand bg-brand-light font-semibold text-brand"
                          : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {plazo === "fecha" && (
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-11" />
                )}
              </div>
            )}

            {paid === true && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm text-gray-800">
                <input
                  type="checkbox"
                  checked={fromCash}
                  onChange={(e) => setFromCash(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                />
                <span>
                  <strong>La pagué en efectivo de la caja</strong>
                  <span className="block text-xs text-gray-600">
                    Si la caja está abierta, {formatCurrency(totalValue)} quedan como salida y el cuadre lo descuenta.
                  </span>
                </span>
              </label>
            )}
          </div>

          {duplicateMsg && (
            <div className="space-y-3 rounded-xl border border-brand bg-brand-light/40 p-4 text-sm text-gray-800">
              <p>{duplicateMsg}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => router.push("/dashboard/payables")}>
                  No guardar
                </Button>
                <Button onClick={() => save(true)} disabled={saving}>
                  Es otra factura, guardar
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              className="h-12 cursor-pointer"
              disabled={saving}
              onClick={() => setStep("photos")}
            >
              Volver a las fotos
            </Button>
            <Button className="h-12 cursor-pointer text-base" disabled={saving} onClick={() => save(false)}>
              {saving && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
              Guardar factura
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
