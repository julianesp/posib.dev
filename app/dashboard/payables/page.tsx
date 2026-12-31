"use client";

import { AyudaButton } from "@/components/ayuda/AyudaProvider";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import {
  Camera,
  ChevronDown,
  Loader2,
  Plus,
  Search,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageGlossary } from "@/components/dashboard/page-glossary";
import {
  addPayablePayment,
  createPayable,
  deletePayable,
  deletePayablePayment,
  getPayable,
  getPayables,
  getSuppliers,
  updatePayable,
  type PayablePaymentMethod,
  type PayablesSummary,
  type Supplier,
  type SupplierBill,
  type SupplierBillPayment,
} from "@/lib/cloudflare-api";
import { cn, formatCurrency } from "@/lib/utils";

const METHODS: { id: PayablePaymentMethod; label: string }[] = [
  { id: "efectivo", label: "Efectivo" },
  { id: "nequi", label: "Nequi" },
  { id: "transferencia", label: "Transferencia" },
  { id: "otro", label: "Otro" },
];
const METHOD_LABEL = Object.fromEntries(
  METHODS.map((m) => [m.id, m.label]),
) as Record<string, string>;

const PLAZOS = [
  { id: "8", label: "8 días" },
  { id: "15", label: "15 días" },
  { id: "30", label: "30 días" },
  { id: "fecha", label: "Otra fecha" },
  { id: "sin", label: "Sin fecha" },
] as const;
type Plazo = (typeof PLAZOS)[number]["id"];

const parsePesos = (text: string) => Number(text.replace(/\D/g, "")) || 0;
const formatPesosInput = (text: string) => {
  const digits = text.replace(/\D/g, "").slice(0, 10);
  return digits ? Number(digits).toLocaleString("es-CO") : "";
};

/** '2026-12-15' -> '15 dic' (sin pasar por la zona horaria del navegador). */
const shortDate = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
};

function dueLabel(bill: SupplierBill): { text: string; urgent: boolean } {
  if (bill.status === "pagada") return { text: "Pagada", urgent: false };
  if (!bill.due_date || bill.days_until_due == null)
    return { text: "Sin fecha de pago", urgent: false };
  const d = bill.days_until_due;
  if (d < 0)
    return {
      text: `Vencida hace ${-d} ${d === -1 ? "día" : "días"}`,
      urgent: true,
    };
  if (d === 0) return { text: "Vence hoy", urgent: true };
  if (d === 1) return { text: "Vence mañana", urgent: true };
  return {
    text: `Vence el ${shortDate(bill.due_date)} (en ${d} días)`,
    urgent: false,
  };
}

function PesosInput({
  id,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
        $
      </span>
      <Input
        id={id}
        inputMode="numeric"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(formatPesosInput(e.target.value))}
        className="h-11 pl-7 text-lg font-semibold"
        placeholder="0"
      />
    </div>
  );
}

function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { id: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "h-10 cursor-pointer rounded-lg border px-3 text-sm transition-colors",
            value === o.id
              ? "border-brand bg-brand-light font-semibold text-brand"
              : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function PayablesPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<"open" | "paid">("open");
  const [bills, setBills] = useState<SupplierBill[]>([]);
  const [summary, setSummary] = useState<PayablesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showBySupplier, setShowBySupplier] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Diálogos
  const [newOpen, setNewOpen] = useState(false);
  const [payBill, setPayBill] = useState<SupplierBill | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getPayables(getToken, tab);
      setBills(data.bills);
      setSummary(data.summary);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudieron cargar las cuentas",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, tab]);

  useEffect(() => {
    // Diferido para no hacer setState síncrono dentro del efecto.
    const id = window.setTimeout(load, 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const changeTab = (next: "open" | "paid") => {
    if (next === tab) return;
    setLoading(true);
    setTab(next);
  };

  useEffect(() => {
    getSuppliers(getToken)
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, [getToken]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return bills;
    return bills.filter(
      (b) =>
        b.supplier_name.toLowerCase().includes(term) ||
        (b.invoice_number || "").toLowerCase().includes(term) ||
        (b.description || "").toLowerCase().includes(term),
    );
  }, [bills, search]);

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Cuentas por pagar
          </h1>
          <p className="text-sm text-gray-600">
            Lo que le debes a tus proveedores y cuándo hay que pagarlo.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Link
            href="/dashboard/payables/factura"
            className="inline-flex h-11 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand-hover"
          >
            <Camera className="mr-1.5 h-4 w-4" />
            Subir factura con foto
          </Link>
          <Button
            variant="outline"
            className="h-11 cursor-pointer"
            onClick={() => setNewOpen(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Anotar deuda
          </Button>
        </div>
      </div>

      {/* Resumen */}
      {summary && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-4">
            <p className="text-sm text-gray-600">Debes en total</p>
            <p className="text-2xl font-bold text-gray-900">
              {formatCurrency(summary.total_pending)}
            </p>
            <p className="text-xs text-gray-500">
              {summary.open_count}{" "}
              {summary.open_count === 1 ? "cuenta" : "cuentas"}
            </p>
          </div>
          <div
            className={cn(
              "rounded-xl border bg-white p-4",
              summary.overdue_count > 0 && "border-brand",
            )}
          >
            <p className="text-sm text-gray-600">Vencidas</p>
            <p
              className={cn(
                "text-2xl font-bold",
                summary.overdue_count > 0 ? "text-brand" : "text-gray-900",
              )}
            >
              {formatCurrency(summary.overdue_total)}
            </p>
            <p className="text-xs text-gray-500">
              {summary.overdue_count === 0
                ? "Ninguna"
                : `${summary.overdue_count} sin pagar a tiempo`}
            </p>
          </div>
          <div className="rounded-xl border bg-white p-4">
            <p className="text-sm text-gray-600">Vencen esta semana</p>
            <p className="text-2xl font-bold text-gray-900">
              {formatCurrency(summary.due_soon_total)}
            </p>
            <p className="text-xs text-gray-500">
              {summary.due_soon_count === 0
                ? "Ninguna"
                : `${summary.due_soon_count} en los próximos 7 días`}
            </p>
          </div>
        </div>
      )}

      {/* Por proveedor (desplegable) */}
      {summary && summary.by_supplier.length > 1 && (
        <div className="rounded-xl border bg-white">
          <button
            type="button"
            onClick={() => setShowBySupplier((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-sm font-medium text-gray-800"
            aria-expanded={showBySupplier}
          >
            Ver cuánto le debes a cada proveedor
            <ChevronDown
              className={cn(
                "h-4 w-4 transition-transform",
                showBySupplier && "rotate-180",
              )}
            />
          </button>
          {showBySupplier && (
            <ul className="divide-y border-t">
              {summary.by_supplier.map((s) => (
                <li
                  key={s.supplier_name}
                  className="flex items-center justify-between px-4 py-2.5 text-sm"
                >
                  <span className="text-gray-800">
                    {s.supplier_name}{" "}
                    <span className="text-gray-500">
                      ({s.count} {s.count === 1 ? "cuenta" : "cuentas"})
                    </span>
                  </span>
                  <span className="font-semibold text-gray-900">
                    {formatCurrency(s.pending)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Pestañas + búsqueda */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex rounded-lg border bg-white p-1"
          role="tablist"
        >
          {(
            [
              ["open", "Por pagar"],
              ["paid", "Pagadas"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => changeTab(id)}
              className={cn(
                "h-9 cursor-pointer rounded-md px-4 text-sm",
                tab === id
                  ? "bg-brand font-semibold text-white"
                  : "text-gray-700 hover:bg-gray-50",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            placeholder="Buscar proveedor o factura"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border bg-white px-4 py-12 text-center">
          <Truck className="mx-auto mb-3 h-10 w-10 text-gray-400" />
          <p className="font-medium text-gray-800">
            {search
              ? "No hay cuentas con ese nombre"
              : tab === "open"
                ? "No le debes nada a ningún proveedor"
                : "Todavía no has terminado de pagar ninguna cuenta"}
          </p>
          {tab === "open" && !search && (
            <p className="mt-1 text-sm text-gray-600">
              Cuando compres a crédito, sube la factura con foto o toca{" "}
              <strong>Anotar deuda</strong> para que no se te pase la fecha.
            </p>
          )}
        </div>
      ) : (
        <ul className="divide-y rounded-xl border bg-white">
          {filtered.map((bill) => {
            const due = dueLabel(bill);
            return (
              <li key={bill.id} className="flex items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setDetailId(bill.id)}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <p className="truncate font-semibold text-gray-900">
                    {bill.supplier_name}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {[
                      bill.invoice_number && `Factura ${bill.invoice_number}`,
                      bill.description,
                      `Compra del ${shortDate(bill.issue_date)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p
                    className={cn(
                      "text-sm",
                      due.urgent ? "font-semibold text-brand" : "text-gray-600",
                    )}
                  >
                    {due.text}
                  </p>
                </button>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-gray-900">
                    {formatCurrency(
                      bill.status === "pagada" ? bill.total : bill.pending,
                    )}
                  </p>
                  {bill.status === "parcial" && (
                    <p className="text-xs text-gray-500">
                      de {formatCurrency(bill.total)}
                    </p>
                  )}
                  {bill.status !== "pagada" && (
                    <Button
                      size="sm"
                      className="mt-1 h-9 cursor-pointer"
                      onClick={() => setPayBill(bill)}
                    >
                      Pagar
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <PageGlossary
        storageKey="payables"
        items={[
          {
            term: "Cuenta por pagar",
            meaning:
              "Una compra que te fiaron: mercancía que recibiste y todavía no pagas.",
          },
          {
            term: "Abono",
            meaning:
              "Un pago parcial. Puedes pagar una cuenta en varias partes.",
          },
          {
            term: "Vencida",
            meaning: "Ya pasó la fecha en que debías pagarla.",
          },
          {
            term: "Sacar de la caja",
            meaning:
              "Si pagas en efectivo con la caja abierta, el pago queda como salida del turno y el cuadre lo descuenta.",
          },
        ]}
      />

      {newOpen && (
        <NewBillDialog
          onClose={() => setNewOpen(false)}
          suppliers={suppliers}
          onSaved={() => {
            if (tab === "open") load();
            else changeTab("open");
            getSuppliers(getToken)
              .then(setSuppliers)
              .catch(() => {});
          }}
        />
      )}
      {payBill && (
        <PayDialog
          key={payBill.id}
          bill={payBill}
          onClose={() => setPayBill(null)}
          onPaid={load}
        />
      )}
      {detailId && (
        <DetailDialog
          key={detailId}
          billId={detailId}
          onClose={() => setDetailId(null)}
          onChanged={load}
          onPay={(b) => {
            setDetailId(null);
            setPayBill(b);
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Anotar una deuda nueva
// ------------------------------------------------------------------
function NewBillDialog({
  onClose,
  suppliers,
  onSaved,
}: {
  onClose: () => void;
  suppliers: Supplier[];
  onSaved: () => void;
}) {
  const { getToken } = useAuth();
  const [supplierName, setSupplierName] = useState("");
  const [total, setTotal] = useState("");
  const [plazo, setPlazo] = useState<Plazo | null>("15");
  const [dueDate, setDueDate] = useState("");
  const [invoice, setInvoice] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const amount = parsePesos(total);
    if (!supplierName.trim())
      return toast.error("Escribe a qué proveedor le debes");
    if (amount <= 0) return toast.error("Escribe cuánto le debes");
    if (plazo === "fecha" && !dueDate)
      return toast.error("Elige la fecha de pago");

    const known = suppliers.find(
      (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase(),
    );
    setBusy(true);
    try {
      await createPayable(
        {
          ...(known
            ? { supplier_id: known.id }
            : { supplier_name: supplierName.trim() }),
          total: amount,
          ...(plazo === "fecha"
            ? { due_date: dueDate }
            : plazo && plazo !== "sin"
              ? { credit_days: Number(plazo) }
              : {}),
          invoice_number: invoice.trim() || undefined,
          description: description.trim() || undefined,
        },
        getToken,
      );
      toast.success("Deuda anotada");
      onClose();
      onSaved();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo guardar",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anotar deuda con un proveedor</DialogTitle>
          <DialogDescription>
            Una compra que te fiaron y tienes que pagar después.
          </DialogDescription>
          <AyudaButton punto="anotarDeuda" />
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ap-supplier"
              className="text-sm font-medium text-gray-800"
            >
              Proveedor
            </label>
            <Input
              id="ap-supplier"
              list="ap-suppliers"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Ej: Postobón, Alpina, Don Luis (huevos)"
              className="h-11"
              autoComplete="off"
            />
            <datalist id="ap-suppliers">
              {suppliers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ap-total"
              className="text-sm font-medium text-gray-800"
            >
              ¿Cuánto le debes?
            </label>
            <PesosInput id="ap-total" value={total} onChange={setTotal} />
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium text-gray-800">
              ¿En cuánto tiempo hay que pagar?
            </p>
            <Chips
              options={PLAZOS}
              value={plazo}
              onChange={setPlazo}
              label="Plazo de pago"
            />
            {plazo === "fecha" && (
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-11"
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="ap-invoice"
                className="text-sm font-medium text-gray-800"
              >
                N.º de factura{" "}
                <span className="font-normal text-gray-500">(opcional)</span>
              </label>
              <Input
                id="ap-invoice"
                value={invoice}
                maxLength={60}
                onChange={(e) => setInvoice(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="ap-desc"
                className="text-sm font-medium text-gray-800"
              >
                Nota{" "}
                <span className="font-normal text-gray-500">(opcional)</span>
              </label>
              <Input
                id="ap-desc"
                value={description}
                maxLength={300}
                placeholder="Ej: pedido de gaseosas"
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={busy}
            className="cursor-pointer"
          >
            Cancelar
          </Button>
          <Button onClick={save} disabled={busy} className="cursor-pointer">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------
// Registrar un pago (abono o total)
// ------------------------------------------------------------------
function PayDialog({
  bill,
  onClose,
  onPaid,
}: {
  bill: SupplierBill;
  onClose: () => void;
  onPaid: () => void;
}) {
  const { getToken } = useAuth();
  // Por defecto, todo lo que se debe.
  const [amount, setAmount] = useState(() =>
    formatPesosInput(String(Math.round(bill.pending))),
  );
  const [method, setMethod] = useState<PayablePaymentMethod | null>("efectivo");
  const [fromCash, setFromCash] = useState(true);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const value = parsePesos(amount);
    if (value <= 0) return toast.error("Escribe cuánto pagaste");
    if (!method) return toast.error("Elige cómo pagaste");
    setBusy(true);
    try {
      const res = await addPayablePayment(
        bill.id,
        {
          amount: value,
          payment_method: method,
          notes: notes.trim() || undefined,
          from_cash: method === "efectivo" && fromCash,
        },
        getToken,
      );
      const done = res.bill.status === "pagada";
      toast.success(
        done
          ? `Cuenta con ${bill.supplier_name} pagada`
          : `Abono registrado. Quedan ${formatCurrency(res.bill.pending)}`,
      );
      if (res.from_cash)
        toast.info("El pago quedó como salida de la caja abierta.");
      else if (!res.cash_open)
        toast.info(
          "No había caja abierta: el pago se anotó, pero no salió de la caja.",
        );
      onClose();
      onPaid();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo registrar el pago",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Pagar a {bill.supplier_name}</DialogTitle>
          <DialogDescription>
            Debes {formatCurrency(bill.pending)}
            {bill.status === "parcial" && ` de ${formatCurrency(bill.total)}`}.
          </DialogDescription>
          <AyudaButton punto="pagarProveedor" />
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ap-pay"
              className="text-sm font-medium text-gray-800"
            >
              ¿Cuánto pagas?
            </label>
            <PesosInput
              id="ap-pay"
              value={amount}
              onChange={setAmount}
              autoFocus
            />
            <p className="text-xs text-gray-500">
              Si pagas solo una parte, queda como abono.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium text-gray-800">¿Cómo pagaste?</p>
            <Chips
              options={METHODS}
              value={method}
              onChange={setMethod}
              label="Forma de pago"
            />
          </div>

          {method === "efectivo" && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={fromCash}
                onChange={(e) => setFromCash(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
              />
              <span>
                <strong>Sacarlo de la caja</strong>
                <span className="block text-xs text-gray-600">
                  Si la caja está abierta, queda como salida y el cuadre lo
                  descuenta.
                </span>
              </span>
            </label>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="ap-notes"
              className="text-sm font-medium text-gray-800"
            >
              Nota <span className="font-normal text-gray-500">(opcional)</span>
            </label>
            <Input
              id="ap-notes"
              value={notes}
              maxLength={200}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={busy}
            className="cursor-pointer"
          >
            Cancelar
          </Button>
          <Button onClick={save} disabled={busy} className="cursor-pointer">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Registrar pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------
// Detalle: pagos hechos, cambiar fecha o valor, borrar
// ------------------------------------------------------------------
function DetailDialog({
  billId,
  onClose,
  onChanged,
  onPay,
}: {
  billId: string;
  onClose: () => void;
  onChanged: () => void;
  onPay: (bill: SupplierBill) => void;
}) {
  const { getToken } = useAuth();
  const [bill, setBill] = useState<
    (SupplierBill & { payments: SupplierBillPayment[] }) | null
  >(null);
  const [editing, setEditing] = useState(false);
  const [total, setTotal] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const fetchBill = useCallback(async () => {
    try {
      const data = await getPayable(billId, getToken);
      setBill(data);
      setTotal(formatPesosInput(String(Math.round(data.total))));
      setDueDate(data.due_date || "");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo cargar la cuenta",
      );
      onClose();
    }
  }, [billId, getToken, onClose]);

  useEffect(() => {
    const id = window.setTimeout(fetchBill, 0);
    return () => window.clearTimeout(id);
  }, [fetchBill]);

  const run = async (fn: () => Promise<unknown>, ok: string, close = false) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      onChanged();
      if (close) onClose();
      else {
        setEditing(false);
        setConfirmDelete(null);
        await fetchBill();
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo hacer el cambio",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        {!bill ? (
          <div className="flex justify-center py-10">
            <DialogTitle className="sr-only">Cargando cuenta</DialogTitle>
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{bill.supplier_name}</DialogTitle>
              <DialogDescription>
                {[
                  bill.invoice_number && `Factura ${bill.invoice_number}`,
                  `Compra del ${shortDate(bill.issue_date)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {bill.description && (
                <p className="text-sm text-gray-700">{bill.description}</p>
              )}

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-gray-50 p-3 text-center">
                <div>
                  <p className="text-xs text-gray-500">Valor</p>
                  <p className="font-semibold text-gray-900">
                    {formatCurrency(bill.total)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Pagado</p>
                  <p className="font-semibold text-gray-900">
                    {formatCurrency(bill.amount_paid)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Debes</p>
                  <p className="font-bold text-brand">
                    {formatCurrency(bill.pending)}
                  </p>
                </div>
              </div>
              <p
                className={cn(
                  "text-sm",
                  dueLabel(bill).urgent
                    ? "font-semibold text-brand"
                    : "text-gray-700",
                )}
              >
                {dueLabel(bill).text}
              </p>

              {editing ? (
                <div className="space-y-3 rounded-lg border p-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="ap-edit-total"
                      className="text-sm font-medium text-gray-800"
                    >
                      Valor de la cuenta
                    </label>
                    <PesosInput
                      id="ap-edit-total"
                      value={total}
                      onChange={setTotal}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="ap-edit-due"
                      className="text-sm font-medium text-gray-800"
                    >
                      Fecha de pago{" "}
                      <span className="font-normal text-gray-500">
                        (vacía = sin fecha)
                      </span>
                    </label>
                    <Input
                      id="ap-edit-due"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-11"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(false)}
                      disabled={busy}
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () =>
                            updatePayable(
                              bill.id,
                              {
                                total: parsePesos(total),
                                due_date: dueDate || null,
                              },
                              getToken,
                            ),
                          "Cuenta actualizada",
                        )
                      }
                    >
                      Guardar cambios
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {bill.status !== "pagada" && (
                    <Button
                      className="cursor-pointer"
                      onClick={() => onPay(bill)}
                    >
                      Pagar
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() => setEditing(true)}
                  >
                    Cambiar valor o fecha
                  </Button>
                </div>
              )}

              <div>
                <p className="mb-2 text-sm font-semibold text-gray-900">
                  Pagos hechos
                </p>
                {bill.payments.length === 0 ? (
                  <p className="text-sm text-gray-600">
                    Todavía no le has pagado nada.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {bill.payments.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center gap-2 px-3 py-2 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-gray-900">
                            {formatCurrency(p.amount)} ·{" "}
                            {METHOD_LABEL[p.payment_method] || p.payment_method}
                            {p.cash_movement_id && (
                              <span className="font-normal text-gray-500">
                                {" "}
                                (de la caja)
                              </span>
                            )}
                          </p>
                          <p className="truncate text-xs text-gray-500">
                            {new Date(p.created_at).toLocaleString("es-CO", {
                              day: "numeric",
                              month: "short",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                            {p.created_by_name && ` · ${p.created_by_name}`}
                            {p.notes && ` · ${p.notes}`}
                          </p>
                        </div>
                        {confirmDelete === p.id ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            className="h-8 cursor-pointer"
                            onClick={() =>
                              run(
                                () =>
                                  deletePayablePayment(bill.id, p.id, getToken),
                                "Pago borrado",
                              )
                            }
                          >
                            ¿Borrar?
                          </Button>
                        ) : (
                          <button
                            type="button"
                            aria-label="Borrar pago"
                            onClick={() => setConfirmDelete(p.id)}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {bill.payments.length === 0 && (
                <div className="border-t pt-3">
                  {confirmDelete === "bill" ? (
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-gray-700">
                        ¿Borrar esta cuenta?
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmDelete(null)}
                          disabled={busy}
                        >
                          No
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            run(
                              () => deletePayable(bill.id, getToken),
                              "Cuenta borrada",
                              true,
                            )
                          }
                        >
                          Sí, borrar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete("bill")}
                      className="cursor-pointer text-sm text-gray-600 underline-offset-2 hover:underline"
                    >
                      Borrar cuenta (la anoté por error)
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
