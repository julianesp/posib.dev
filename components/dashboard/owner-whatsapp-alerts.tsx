"use client";

/**
 * Dueño: recibir también por WhatsApp lo que sus empleados le piden autorizar.
 * No se muestra mientras posib no tenga su número de avisos configurado.
 */
import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  getOwnerWhatsAppAlerts,
  saveOwnerWhatsAppAlerts,
  type OwnerWhatsAppAlerts as Alerts,
} from "@/lib/cloudflare-api";

export function OwnerWhatsAppAlerts() {
  const { getToken } = useAuth();
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getOwnerWhatsAppAlerts(getToken)
      .then((a) => {
        setAlerts(a);
        setPhone((a.phone ?? "").replace(/^57(?=3\d{9}$)/, ""));
      })
      .catch(() => {
        // Sin conexión o sin permiso: no se ofrece.
      });
  }, [getToken]);

  if (!alerts?.available) return null;

  const save = async (enabled: boolean) => {
    setSaving(true);
    try {
      setAlerts(await saveOwnerWhatsAppAlerts({ phone, enabled }, getToken));
      toast.success(enabled ? "Te avisaremos por WhatsApp" : "Avisos por WhatsApp apagados");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border bg-white p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <MessageCircle className="h-4 w-4 text-brand" aria-hidden />
            Avisarme por WhatsApp
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Cuando un empleado te pida autorización, posib te escribe a tu celular.
          </p>
        </div>
        <Switch
          checked={alerts.enabled}
          disabled={saving}
          onCheckedChange={save}
          aria-label="Avisarme por WhatsApp"
        />
      </div>
      <div className="flex gap-2">
        <Input
          type="tel"
          inputMode="tel"
          placeholder="Tu celular, ej. 3001234567"
          aria-label="Tu celular"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Button variant="outline" disabled={saving || !phone.trim()} onClick={() => save(true)}>
          Guardar
        </Button>
      </div>
      {alerts.enabled && alerts.last_error && (
        <p className="text-sm text-red-700">El último aviso no salió: {alerts.last_error}</p>
      )}
    </section>
  );
}
