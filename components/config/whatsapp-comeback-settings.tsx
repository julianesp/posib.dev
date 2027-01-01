"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  sendWhatsAppComebackTest,
  setWhatsAppComeback,
  type Customer,
  type WhatsAppComeback,
} from "@/lib/cloudflare-api";

const STATUS: Record<string, { text: string; tone: "ok" | "wait" | "bad" }> = {
  APPROVED: { text: "Saludo aprobado por WhatsApp", tone: "ok" },
  PENDING: { text: "WhatsApp está revisando el saludo. Hasta que lo apruebe no se envía nada.", tone: "wait" },
  IN_APPEAL: { text: "WhatsApp está revisando el saludo", tone: "wait" },
  REJECTED: { text: "WhatsApp rechazó el saludo; escríbenos para revisarlo", tone: "bad" },
  PAUSED: { text: "WhatsApp pausó el saludo por quejas de clientes", tone: "bad" },
  DISABLED: { text: "WhatsApp desactivó el saludo", tone: "bad" },
};

/**
 * "Te extrañamos": saludo automático por WhatsApp a los clientes que llevan
 * N días sin comprar. Se envía desde el número del tendero, solo a quien
 * aceptó saludos de la tienda (casilla en la ficha del cliente).
 */
export function WhatsAppComebackSettings({
  comeback,
  onChange,
  testMode = false,
  customers = [],
}: {
  comeback: WhatsAppComeback;
  onChange: (next: WhatsAppComeback) => void;
  testMode?: boolean;
  customers?: Customer[];
}) {
  const { getToken } = useAuth();
  const [saving, setSaving] = useState(false);
  const [days, setDays] = useState(String(comeback.days));
  const [note, setNote] = useState(comeback.note ?? "");
  const [testCustomerId, setTestCustomerId] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const save = async (input: Parameters<typeof setWhatsAppComeback>[0], okText: string) => {
    setSaving(true);
    try {
      const next = await setWhatsAppComeback(input, getToken);
      onChange({ ...next, sent_last_30_days: comeback.sent_last_30_days });
      toast.success(okText);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el cambio");
    } finally {
      setSaving(false);
    }
  };

  const daysNumber = Number(days);
  const daysValid = Number.isInteger(daysNumber) && daysNumber >= comeback.min_days && daysNumber <= comeback.max_days;
  const cleanNote = note.replace(/\s+/g, " ").trim();
  const changed = daysNumber !== comeback.days || (cleanNote || null) !== (comeback.note || null);
  // Vista previa al escribir: solo cambia la frase del tendero.
  const preview = comeback.preview.replace(
    comeback.note || comeback.default_note,
    cleanNote || comeback.default_note
  );
  const status = comeback.template_status ? STATUS[comeback.template_status] : undefined;
  const promoCustomers = customers.filter((c) => c.whatsapp_promo_opt_in === 1 && c.phone);

  const handleSendTest = async () => {
    if (!testCustomerId) return;
    setSendingTest(true);
    try {
      const res = await sendWhatsAppComebackTest(testCustomerId, getToken);
      toast.success(`Saludo enviado a ${res.to}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo enviar el saludo");
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium">Saludar a los clientes que dejaron de venir</p>
          <p className="text-sm text-gray-500">
            Si un cliente lleva {comeback.days} días sin comprar, le llega un saludo desde tu WhatsApp.
            Una sola vez, hasta que vuelva. Nunca los domingos. Solo a clientes que aceptaron saludos
            (casilla en la ficha del cliente).
          </p>
        </div>
        <Switch
          checked={comeback.enabled}
          disabled={saving}
          onCheckedChange={(next) =>
            save({ enabled: next }, next ? "Saludo automático activado" : "Saludo automático apagado")
          }
          aria-label="Saludar por WhatsApp a los clientes que dejaron de venir"
        />
      </div>

      {comeback.enabled && status && (
        <p
          className={`flex items-center gap-1.5 text-sm ${
            status.tone === "ok" ? "text-green-700" : status.tone === "wait" ? "text-amber-700" : "text-red-700"
          }`}
        >
          {status.tone === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : status.tone === "wait" ? (
            <Clock className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          {status.text}
        </p>
      )}

      {typeof comeback.sent_last_30_days === "number" && comeback.sent_last_30_days > 0 && (
        <p className="text-sm text-gray-600">
          En los últimos 30 días saludamos a {comeback.sent_last_30_days}{" "}
          {comeback.sent_last_30_days === 1 ? "cliente" : "clientes"}.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Días sin venir</span>
          <input
            type="number"
            inputMode="numeric"
            min={comeback.min_days}
            max={comeback.max_days}
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="h-9 w-full rounded-md border border-gray-300 bg-transparent px-2"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Tu frase (opcional)</span>
          <input
            type="text"
            maxLength={comeback.max_note}
            value={note}
            placeholder={comeback.default_note}
            onChange={(e) => setNote(e.target.value)}
            className="h-9 w-full rounded-md border border-gray-300 bg-transparent px-2"
          />
        </label>
      </div>
      {!daysValid && (
        <p className="text-sm text-red-700">
          Elige entre {comeback.min_days} y {comeback.max_days} días.
        </p>
      )}

      <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Así le llega</p>
        {preview}
      </div>
      <p className="text-xs text-gray-500">
        WhatsApp revisa el mensaje una vez; por eso solo cambia tu frase. Cada saludo lo cobra WhatsApp a
        la tarjeta que registraste en Meta, y cuesta un poco más que un recordatorio de fiado. Si un
        cliente responde NO, quítale la marca de saludos en su ficha.
      </p>

      {changed && (
        <Button
          size="sm"
          className="bg-brand text-white hover:bg-brand-hover"
          disabled={saving || !daysValid}
          onClick={() => save({ days: daysNumber, note: cleanNote || null }, "Saludo guardado")}
        >
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Guardar cambios
        </Button>
      )}

      {testMode && (
        <div className="space-y-2 rounded-lg border border-dashed border-gray-300 p-3">
          <p className="text-sm font-medium">Enviar saludo ahora (prueba)</p>
          {promoCustomers.length === 0 ? (
            <p className="text-sm text-gray-500">No hay clientes con celular que aceptaron saludos.</p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                className="h-9 flex-1 rounded-md border border-gray-300 bg-transparent px-2 text-sm"
                value={testCustomerId}
                onChange={(e) => setTestCustomerId(e.target.value)}
                aria-label="Cliente para el saludo de prueba"
              >
                <option value="">Elige un cliente…</option>
                {promoCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.phone}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" disabled={!testCustomerId || sendingTest} onClick={handleSendTest}>
                {sendingTest ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Enviar saludo
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
