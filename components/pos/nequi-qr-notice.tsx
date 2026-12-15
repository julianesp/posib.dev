"use client";

import { useEffect, useState } from "react";
import { getSelectedTenantId } from "@/lib/cloudflare-api";
import { NEQUI_PINK, NEQUI_PURPLE } from "@/components/pos/nequi-qr-button";

// Novedad: botón de Nequi junto al total del carrito (2026-12-15).
const NOTICE_ID = "pos-nequi-2026-12";
// "No mostrar más": no vuelve a salir en este equipo para esta tienda.
const neverKey = (tenant: string) => `posib:anuncio:${NOTICE_ID}:${tenant}`;
// "Seguir viendo": se cierra solo por esta visita y vuelve a salir otro día.
const sessionKey = (tenant: string) => `posib:anuncio:${NOTICE_ID}:sesion:${tenant}`;

function read(storage: () => Storage, key: string): boolean {
  try {
    return storage().getItem(key) === "1";
  } catch {
    return false;
  }
}
function write(storage: () => Storage, key: string) {
  try {
    storage().setItem(key, "1");
  } catch {
    /* sin almacenamiento: el aviso puede volver a salir, no es grave */
  }
}

/**
 * Aviso a las tiendas, en el carrito, de que la N morada sirve para cobrar
 * con Nequi. Va debajo del total con una flecha hacia la N y dos botones:
 * «Seguir viendo» (lo cierra por ahora) y «No mostrar más» (no vuelve).
 */
export function NequiQrNotice({ hasQr }: { hasQr: boolean }) {
  const [open, setOpen] = useState(false);
  const [tenant, setTenant] = useState("propia");

  useEffect(() => {
    let current = "propia";
    try {
      current = getSelectedTenantId() || "propia";
    } catch {
      /* sin almacenamiento: se usa la tienda propia */
    }
    // Leer el almacenamiento solo puede hacerse tras montar (SSR)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTenant(current);
    setOpen(
      !read(() => localStorage, neverKey(current)) &&
        !read(() => sessionStorage, sessionKey(current)),
    );
  }, []);

  if (!open) return null;

  const keepBrowsing = () => {
    write(() => sessionStorage, sessionKey(tenant));
    setOpen(false);
  };
  const never = () => {
    write(() => localStorage, neverKey(tenant));
    setOpen(false);
  };

  return (
    <div
      role="status"
      className="relative mt-1 rounded-xl border-2 p-3 text-white shadow-lg"
      style={{ backgroundColor: NEQUI_PURPLE, borderColor: NEQUI_PINK }}
    >
      {/* Flecha hacia la N, que queda arriba a la izquierda junto a «Total» */}
      <span
        aria-hidden="true"
        className="absolute -top-2 left-16 h-3.5 w-3.5 rotate-45 border-l-2 border-t-2"
        style={{ backgroundColor: NEQUI_PURPLE, borderColor: NEQUI_PINK }}
      />
      <p className="text-sm font-semibold">Nuevo: cobra con Nequi</p>
      <p className="mt-1 text-sm leading-snug text-white/90">
        {hasQr
          ? "Toca la N para mostrarle tu QR de Nequi al cliente con el total a pagar."
          : "Toca la N para cobrar con Nequi. Primero sube el QR de tu Nequi en Configuración."}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={never}
          className="flex-1 rounded-lg border border-white/50 py-2 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
        >
          No mostrar más
        </button>
        <button
          type="button"
          onClick={keepBrowsing}
          style={{ backgroundColor: NEQUI_PINK }}
          className="flex-1 rounded-lg py-2 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          Seguir viendo
        </button>
      </div>
    </div>
  );
}
