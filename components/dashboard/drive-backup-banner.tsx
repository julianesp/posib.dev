"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { AlertTriangle, CloudUpload, HardDrive, RefreshCw, X } from "lucide-react";
import { driveConnectUrl, getDriveBackupStatus, getSelectedTenantId } from "@/lib/cloudflare-api";
import {
  DISMISS_MS,
  freeMegabytes,
  pickDriveBanner,
  type DriveBackupStatus,
  type DriveBannerKind,
} from "@/lib/drive-backup-banner";
import { cn } from "@/lib/utils";

/** Página de Google que muestra qué ocupa espacio en el Drive. */
const DRIVE_STORAGE_URL = "https://drive.google.com/drive/quota";

const dismissKey = (tenant: string) => `posib:respaldo-drive:cerrado:${tenant}`;

function readDismissed(key: string): Partial<Record<DriveBannerKind, number>> {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}

/**
 * Aviso del respaldo diario en Google Drive para el dueño de la tienda (no
 * empleados ni superadmin). Pide conectar Drive a quien no lo ha hecho y avisa
 * si el Drive está lleno, casi lleno, sin permiso o si las copias no se guardan.
 */
export function DriveBackupBanner() {
  const { getToken, isSignedIn } = useAuth();
  const pathname = usePathname();
  const [status, setStatus] = useState<DriveBackupStatus | null>(null);
  const [kind, setKind] = useState<DriveBannerKind | null>(null);
  const tenant = getSelectedTenantId() || "propia";
  const key = dismissKey(tenant);

  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    getDriveBackupStatus(getToken)
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => {
        // Sin conexión o API caída: no se muestra nada.
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, isSignedIn, tenant]);

  useEffect(() => {
    setKind(pickDriveBanner(status, Date.now(), readDismissed(key)));
  }, [status, key]);

  // En Configuración ya está la tarjeta completa del respaldo.
  if (!kind || pathname?.startsWith("/dashboard/config")) return null;

  const dismiss = () => {
    const current = readDismissed(key);
    current[kind] = Date.now() + DISMISS_MS[kind];
    try {
      localStorage.setItem(key, JSON.stringify(current));
    } catch {
      /* sin almacenamiento: vuelve a salir en la próxima carga */
    }
    setKind(null);
  };

  const connectUrl = driveConnectUrl();
  const free = freeMegabytes(status?.storage ?? null);

  const content: Record<
    DriveBannerKind,
    {
      tone: "brand" | "danger" | "warning" | "info";
      icon: ReactNode;
      title: string;
      text: string;
      action: { label: string; href: string; external?: boolean };
      dismissLabel: string;
    }
  > = {
    connect: {
      tone: "brand",
      icon: <CloudUpload className="h-5 w-5" />,
      title: "Guarda una copia de tus ventas en tu Google Drive",
      text: "Lo conectas una sola vez y cada día se guarda sola. Si pierdes el teléfono, tus ventas no se pierden.",
      action: { label: "Conectar Google Drive", href: connectUrl },
      dismissLabel: "Ahora no",
    },
    storage_full: {
      tone: "danger",
      icon: <HardDrive className="h-5 w-5" />,
      title: "Tu Google Drive está lleno",
      text: "La copia de tus ventas no se pudo guardar. Libera espacio en tu Drive y posib guarda sola las copias que faltan a la mañana siguiente.",
      action: { label: "Liberar espacio", href: DRIVE_STORAGE_URL, external: true },
      dismissLabel: "Cerrar",
    },
    reconnect: {
      tone: "danger",
      icon: <RefreshCw className="h-5 w-5" />,
      title: "Vuelve a conectar Google Drive",
      text: "Google dejó de darle permiso a posib, así que la copia de tus ventas no se está guardando.",
      action: { label: "Volver a conectar", href: connectUrl },
      dismissLabel: "Cerrar",
    },
    storage_low: {
      tone: "warning",
      icon: <HardDrive className="h-5 w-5" />,
      title: "A tu Google Drive le queda poco espacio",
      text: `${free !== null ? `Te quedan ${free} MB libres. ` : ""}Libera espacio para que las copias de tus ventas sigan guardándose.`,
      action: { label: "Liberar espacio", href: DRIVE_STORAGE_URL, external: true },
      dismissLabel: "Cerrar",
    },
    failing: {
      tone: "info",
      icon: <AlertTriangle className="h-5 w-5" />,
      title: "La copia en Drive no se ha guardado en los últimos días",
      text: "No tienes que hacer nada: posib lo sigue intentando solo y guarda los días que faltan apenas se pueda.",
      action: { label: "Ver la copia", href: "/dashboard/config#google-drive" },
      dismissLabel: "Cerrar",
    },
  };

  const c = content[kind];
  const toneClasses = {
    brand: "border-brand/30 bg-brand-light text-gray-900",
    danger: "border-red-200 bg-red-50 text-red-950",
    warning: "border-amber-200 bg-amber-50 text-amber-950",
    info: "border-sky-200 bg-sky-50 text-sky-950",
  }[c.tone];
  const iconClasses = {
    brand: "bg-brand text-white",
    danger: "bg-red-600 text-white",
    warning: "bg-amber-500 text-white",
    info: "bg-sky-600 text-white",
  }[c.tone];
  const buttonClasses = {
    brand: "bg-brand text-white hover:opacity-90",
    danger: "bg-red-600 text-white hover:bg-red-700",
    warning: "bg-amber-600 text-white hover:bg-amber-700",
    info: "bg-sky-700 text-white hover:bg-sky-800",
  }[c.tone];

  return (
    <div
      role={c.tone === "danger" ? "alert" : "status"}
      data-drive-backup-banner={kind}
      className={cn("mb-4 mt-2 rounded-xl border px-4 py-3", toneClasses)}
    >
      <div className="flex items-start gap-3">
        <div className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", iconClasses)}>
          {c.icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{c.title}</p>
          <p className="mt-0.5 text-sm leading-relaxed opacity-90">{c.text}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href={c.action.href}
              {...(c.action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-medium",
                buttonClasses
              )}
            >
              {c.action.label}
            </a>
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium opacity-80 hover:opacity-100"
            >
              {c.dismissLabel}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Cerrar aviso"
          className="-mr-1 -mt-1 rounded-lg p-1.5 opacity-60 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
