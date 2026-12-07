"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { PackagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getProducts } from "@/lib/cloudflare-api";
import { useTenant } from "@/lib/tenant-context";
import {
  markFirstProductsHelpShown,
  onAccentStepDone,
  settleFirstProductsHelp,
  wasFirstProductsHelpShown,
} from "@/lib/first-products-help";

/** Otro modal abierto (prueba gratis, informe mensual, anuncio, SweetAlert…). */
const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal]:not([data-first-products]), [role="dialog"][data-state="open"], .swal2-container',
  );

/**
 * Ayuda mínima para el usuario nuevo: si la tienda todavía no tiene productos,
 * un aviso corto con un solo botón que lleva a registrar el primero.
 * Sale una vez por sesión hasta que la tienda tenga al menos un producto,
 * siempre después del aviso de elegir el color.
 */
export function FirstProductsHelp() {
  const { getToken } = useAuth();
  const { tenantReady } = useTenant();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Ya está registrando productos: no estorbar.
  const onProductsPage = pathname?.startsWith("/dashboard/products") ?? false;

  useEffect(() => {
    if (!tenantReady || onProductsPage || wasFirstProductsHelpShown()) return;

    let cancelled = false;
    let observer: MutationObserver | null = null;

    const show = () => {
      if (!cancelled) setOpen(true);
    };

    // Primero el aviso de elegir el color; esta ayuda sale después.
    const stopWaiting = onAccentStepDone(() => {
      if (cancelled) return;
      getProducts(getToken)
        .then((products) => {
          if (cancelled) return;
          if (products.length > 0) return settleFirstProductsHelp(false);
          // Aparta la sesión: la presentación de bienvenida ya no sale encima.
          markFirstProductsHelpShown();
          settleFirstProductsHelp(true);
          if (!otherModalOpen()) return show();
          observer = new MutationObserver(() => {
            if (otherModalOpen()) return;
            observer?.disconnect();
            window.setTimeout(() => {
              if (cancelled) return;
              if (otherModalOpen()) {
                observer?.observe(document.body, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                });
                return;
              }
              show();
            }, 400);
          });
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
          });
        })
        .catch(() => {
          /* sin conexión o sin permiso: no se muestra */
          settleFirstProductsHelp(false);
        });
    });

    return () => {
      cancelled = true;
      stopWaiting();
      observer?.disconnect();
    };
  }, [tenantReady, onProductsPage, getToken]);

  useEffect(() => {
    if (!open) return;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const goRegister = () => {
    setOpen(false);
    router.push("/dashboard/products/new");
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center modal-backdrop p-4"
      style={{ pointerEvents: "auto" }}
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="primeros-productos-titulo"
        data-blocking-modal
        data-first-products
        className="relative w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
        >
          <X className="h-5 w-5" />
        </button>

        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
          <PackagePlus className="h-7 w-7" />
        </span>
        <h2
          id="primeros-productos-titulo"
          className="mt-4 text-xl font-semibold text-gray-900"
        >
          ¡Bienvenido!
        </h2>
        <p className="mt-1 text-gray-600">Empieza registrando tus productos.</p>

        <Button
          ref={buttonRef}
          onClick={goRegister}
          className="mt-5 h-12 w-full text-base"
        >
          <PackagePlus className="mr-2 h-5 w-5" />
          Registrar productos
        </Button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-3 text-sm text-gray-500 hover:text-gray-800"
        >
          Ahora no
        </button>
      </div>
    </div>
  );
}
