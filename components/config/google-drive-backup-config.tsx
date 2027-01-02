"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/config/collapsible-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { HardDriveUpload, ExternalLink, CheckCircle2, AlertCircle, HardDrive, RefreshCw } from "lucide-react";
import { driveErrorMessage, type DriveErrorCode } from "@/lib/drive-backup-errors";
import { freeMegabytes } from "@/lib/drive-backup-banner";
import { driveConnectUrl, tenantHeaders } from "@/lib/cloudflare-api";
import { toast } from "sonner";

const WORKER_URL =
  process.env.NEXT_PUBLIC_WORKER_URL ||
  "https://tienda-pos-api.julii1295.workers.dev";

interface LastBackup {
  backup_date: string;
  status: "pending" | "uploaded" | "failed";
  drive_file_link: string | null;
  sales_count: number;
  uploaded_at: string | null;
  last_error: string | null;
  error_code?: DriveErrorCode | null;
}

interface DriveSettings {
  connected: boolean;
  enabled: boolean;
  backup_time: string;
  google_email: string | null;
  connected_at: string | null;
  last_backup: LastBackup | null;
  last_uploaded_date?: string | null;
  alert?: { code: "storage_full" | "storage_low" | "reconnect"; at: string | null } | null;
  storage?: { limit: number | null; usage: number; checked_at: string | null } | null;
}

/** Página de Google que muestra qué ocupa espacio en el Drive. */
const DRIVE_STORAGE_URL = "https://drive.google.com/drive/quota";

function formatGb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toLocaleString("es-CO", { maximumFractionDigits: 1 })} GB`;
}

/**
 * Copia de seguridad automática de las ventas del día a Google Drive.
 * El tendero conecta su cuenta de Google, elige la hora y el sistema sube el
 * Excel del día solo (aunque no esté presente). Si una noche falla, se reintenta
 * a la mañana siguiente.
 */
export function GoogleDriveBackupConfig() {
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingNow, setSavingNow] = useState(false);
  const [settings, setSettings] = useState<DriveSettings | null>(null);
  // Si no se pudo leer el estado no se muestra "Sin conectar": sería falso.
  const [loadError, setLoadError] = useState<"owner_only" | "failed" | null>(null);
  const [time, setTime] = useState("22:00");

  const load = useCallback(async () => {
    try {
      const token = await getToken();
      if (!token) {
        setLoadError("failed");
        return;
      }
      const res = await fetch(`${WORKER_URL}/api/backup/settings`, {
        headers: { ...tenantHeaders(), Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const s: DriveSettings = data.data;
        setSettings(s);
        setLoadError(null);
        // Solo la hora cuenta (el cron ignora los minutos): normalizamos a HH:00.
        setTime(`${(s.backup_time || "22:00").slice(0, 2)}:00`);
      } else {
        setLoadError(res.status === 403 ? "owner_only" : "failed");
      }
    } catch {
      setLoadError("failed");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    load();
  }, [load]);

  // Mostrar el resultado del OAuth al volver del callback (?drive=ok|error).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const drive = params.get("drive");
    if (drive === "ok") {
      toast.success("Google Drive conectado. Tus ventas se respaldarán automáticamente.");
    } else if (drive === "error") {
      toast.error(params.get("drive_msg") || "No se pudo conectar Google Drive.");
    }
    if (drive) {
      params.delete("drive");
      params.delete("drive_msg");
      const qs = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
  }, []);

  const connect = () => {
    // Redirección al flujo OAuth (Next.js arma el consentimiento de Google).
    window.location.href = driveConnectUrl();
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/backup/google/disconnect", {
        method: "POST",
        headers: tenantHeaders(),
      });
      if (!res.ok) throw new Error();
      toast.success("Google Drive desconectado.");
      await load();
    } catch {
      toast.error("No se pudo desconectar.");
    } finally {
      setBusy(false);
    }
  };

  const backupNow = async () => {
    setBusy(true);
    setSavingNow(true);
    try {
      const res = await fetch("/api/backup/now", { method: "POST", headers: tenantHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const n = Number(data.sales_count) || 0;
        toast.success(
          n === 0
            ? "Copia guardada en tu Drive. Hoy todavía no hay ventas."
            : `Copia guardada en tu Drive: ${n} ${n === 1 ? "venta" : "ventas"} de hoy.`
        );
      } else {
        toast.error(
          data.error_code && data.error_code !== "system"
            ? driveErrorMessage(data.error_code)
            : "No se pudo guardar la copia. Intenta de nuevo en un momento."
        );
      }
      await load();
    } catch {
      toast.error("No se pudo guardar la copia. Revisa tu internet e intenta de nuevo.");
    } finally {
      setSavingNow(false);
      setBusy(false);
    }
  };

  const patchSettings = async (payload: { enabled?: boolean; backup_time?: string }) => {
    setBusy(true);
    try {
      const token = await getToken();
      const res = await fetch(`${WORKER_URL}/api/backup/settings`, {
        method: "PATCH",
        headers: {
          ...tenantHeaders(),
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      await load();
      return true;
    } catch {
      toast.error("No se pudo guardar el cambio.");
      if (settings) setTime(`${settings.backup_time.slice(0, 2)}:00`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const connected = settings?.connected ?? false;

  // Estado en la fila de la tarjeta cerrada.
  const summary = loading ? null : loadError === "owner_only" ? (
    "Solo el dueño"
  ) : loadError ? (
    "No se pudo revisar"
  ) : !connected ? (
    "Sin conectar"
  ) : settings?.alert?.code === "storage_full" ? (
    <span className="font-medium text-red-600">Drive lleno</span>
  ) : settings?.alert?.code === "reconnect" ? (
    <span className="font-medium text-red-600">Volver a conectar</span>
  ) : settings?.enabled ? (
    "Activo"
  ) : (
    "En pausa"
  );

  return (
    <Card summary={summary}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDriveUpload className="h-5 w-5 text-brand" />
          Copia de seguridad en Google Drive
        </CardTitle>
        <CardDescription>
          Sube automáticamente un Excel con las ventas de cada día a tu Google Drive.
          Funciona solo, aunque no tengas el sistema abierto. Si un día falla, se
          reintenta a la mañana siguiente, y si tu Drive se llena te avisamos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : loadError === "owner_only" ? (
          <p className="text-sm text-muted-foreground">
            Solo el dueño de la tienda puede conectar y ver la copia en Google Drive.
          </p>
        ) : loadError ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              No se pudo revisar si tu Google Drive está conectado.
            </p>
            <Button variant="outline" onClick={load}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Intentar de nuevo
            </Button>
          </div>
        ) : !connected ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Conecta tu cuenta de Google para activar las copias automáticas.
            </p>
            <Button onClick={connect} disabled={busy}>
              <ExternalLink className="mr-2 h-4 w-4" />
              Conectar Google Drive
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <span>
                Conectado como{" "}
                <span className="font-medium">{settings?.google_email || "tu cuenta"}</span>
              </span>
            </div>

            {settings?.alert?.code === "storage_full" && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <p className="flex items-center gap-2 font-medium">
                  <HardDrive className="h-4 w-4" /> Tu Google Drive está lleno
                </p>
                <p className="mt-1">
                  La copia de tus ventas no se pudo guardar. Libera espacio y posib guarda sola
                  las copias que faltan a la mañana siguiente.
                </p>
                <a
                  href={DRIVE_STORAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 font-medium underline"
                >
                  Ver qué ocupa espacio <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
            {settings?.alert?.code === "reconnect" && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <p className="flex items-center gap-2 font-medium">
                  <RefreshCw className="h-4 w-4" /> Google dejó de darle permiso a posib
                </p>
                <p className="mt-1">Vuelve a conectar para que la copia de tus ventas se siga guardando.</p>
                <Button size="sm" className="mt-2" onClick={connect} disabled={busy}>
                  Volver a conectar
                </Button>
              </div>
            )}
            {settings?.alert?.code === "storage_low" && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">A tu Google Drive le queda poco espacio</p>
                <p className="mt-1">
                  {freeMegabytes(settings.storage ?? null) !== null
                    ? `Te quedan ${freeMegabytes(settings.storage ?? null)} MB libres. `
                    : ""}
                  Libera espacio para que las copias sigan guardándose.
                </p>
                <a
                  href={DRIVE_STORAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 font-medium underline"
                >
                  Ver qué ocupa espacio <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
            {settings?.storage && settings.storage.limit !== null && settings.storage.limit > 0 && (
              <p className="text-xs text-muted-foreground">
                Espacio de tu Drive: usas {formatGb(settings.storage.usage)} de{" "}
                {formatGb(settings.storage.limit)}.
              </p>
            )}

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Respaldo automático</p>
                <p className="text-xs text-muted-foreground">
                  Activa o pausa la subida diaria.
                </p>
              </div>
              <Switch
                checked={settings?.enabled ?? false}
                disabled={busy}
                onCheckedChange={(checked) => patchSettings({ enabled: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Hora de la copia</p>
                <p className="text-xs text-muted-foreground">
                  Cada día a esta hora (Colombia).
                </p>
              </div>
              <select
                  value={time.slice(0, 2)}
                  disabled={busy}
                  aria-label="Hora de la copia"
                  className="flex h-9 w-32 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  onChange={async (e) => {
                    const next = `${e.target.value}:00`;
                    setTime(next);
                    if (await patchSettings({ backup_time: next })) toast.success(`La copia se hará a las ${next}.`);
                  }}
                >
                  {Array.from({ length: 24 }, (_, h) => {
                    const hh = h.toString().padStart(2, "0");
                    return (
                      <option key={hh} value={hh}>
                        {hh}:00
                      </option>
                    );
                  })}
                </select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Copia manual</p>
                <p className="text-xs text-muted-foreground">
                  Guarda en tu Drive las ventas que llevas hoy.
                </p>
              </div>
              <Button size="sm" className="shrink-0" disabled={busy} onClick={backupNow}>
                <HardDriveUpload className="mr-2 h-4 w-4" />
                {savingNow ? "Guardando…" : "Guardar ahora"}
              </Button>
            </div>

            {settings?.last_backup && (
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium mb-1">Última copia</p>
                {settings.last_backup.status === "uploaded" ? (
                  <div className="flex items-center gap-2 text-green-700">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {settings.last_backup.backup_date} · {settings.last_backup.sales_count}{" "}
                      ventas
                    </span>
                    {settings.last_backup.drive_file_link && (
                      <a
                        href={settings.last_backup.drive_file_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-brand underline"
                      >
                        Ver <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-amber-700">
                    <AlertCircle className="h-4 w-4" />
                    <span>
                      {settings.last_backup.backup_date}:{" "}
                      {settings.last_backup.status === "failed"
                        ? driveErrorMessage(settings.last_backup.error_code || "system")
                        : "pendiente de subir"}
                    </span>
                  </div>
                )}
              </div>
            )}

            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={busy}
              onClick={disconnect}
            >
              Desconectar Google Drive
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
