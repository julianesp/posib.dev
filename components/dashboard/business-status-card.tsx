"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { AlertTriangle, CheckCircle2, ChevronRight, HeartPulse, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCustomers, getProducts, getSales, getSelectedTenantId, tenantHeaders } from "@/lib/cloudflare-api";
import { datosNegocio, estadoNegocio, type DatosNegocio, type EstadoNegocio } from "@/lib/business-status";
import { localDateString } from "@/lib/local-date";
import { formatCurrency } from "@/lib/utils";

const KEY = "posib-estado-negocio";

// Consejos guardados por tienda y día: así cada equipo le pregunta a la IA una
// vez al día (el cupo gratis de Gemini es pequeño).
const marca = () => `${getSelectedTenantId() || "propia"}|${localDateString(new Date())}`;
function leerConsejos(): string[] | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || "null");
    return g?.marca === marca() && Array.isArray(g.consejos) ? g.consejos : null;
  } catch {
    return null;
  }
}
function guardarConsejos(consejos: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ marca: marca(), consejos }));
  } catch {
    /* sin almacenamiento: se vuelven a pedir */
  }
}

/**
 * «¿Sabías que puedes consultar el estado de tu negocio con un solo clic?»: las
 * cifras salen al instante y, encima, tres consejos de Gemini. Solo el dueño.
 */
export function BusinessStatusCard() {
  const { getToken } = useAuth();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(false);
  const [res, setRes] = useState<{ datos: DatosNegocio; estado: EstadoNegocio } | null>(null);
  const [ia, setIa] = useState<{ estado: "pensando" | "lista" | "fallo"; consejos: string[] } | null>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  const pedirConsejos = async (datos: DatosNegocio) => {
    const guardados = leerConsejos();
    if (guardados) return setIa({ estado: "lista", consejos: guardados });
    setIa({ estado: "pensando", consejos: [] });
    try {
      const r = await fetch("/api/ai/estado-negocio", {
        method: "POST",
        headers: tenantHeaders(),
        body: JSON.stringify({ datos }),
      });
      const data = await r.json();
      if (!r.ok || !Array.isArray(data.consejos)) throw new Error(data.error);
      guardarConsejos(data.consejos);
      setIa({ estado: "lista", consejos: data.consejos });
    } catch {
      setIa({ estado: "fallo", consejos: [] });
    }
  };

  const consultar = async () => {
    setCargando(true);
    setError(false);
    try {
      // Vienen de la caché que ya llenó el Panel: no son lecturas nuevas.
      const [sales, products, customers] = await Promise.all([
        getSales(getToken),
        getProducts(getToken),
        getCustomers(getToken),
      ]);
      const datos = datosNegocio(sales, products, customers);
      setRes({ datos, estado: estadoNegocio(datos, formatCurrency) });
      requestAnimationFrame(() => tituloRef.current?.focus());
      if (datos.ventas > 0) void pedirConsejos(datos);
    } catch {
      setError(true);
    } finally {
      setCargando(false);
    }
  };

  return (
    <section aria-label="Estado de tu negocio" className="card-paper rounded-xl border bg-white p-4 md:p-5">
      {!res ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand sm:flex">
            <HeartPulse className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-gray-900">
              ¿Sabías que puedes consultar el estado de tu negocio con un solo clic?
            </p>
            <p className="text-sm text-gray-600">
              {error
                ? "No se pudo consultar. Revisa tu internet e intenta de nuevo."
                : "Mira cómo van tus ventas, tus fiados y tu inventario, con consejos de la IA."}
            </p>
          </div>
          <Button onClick={consultar} disabled={cargando} className="h-12 shrink-0 text-base">
            {cargando ? (
              <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <HeartPulse className="mr-2 h-5 w-5" aria-hidden="true" />
            )}
            {cargando ? "Consultando…" : "Ver cómo va mi negocio"}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            {res.estado.nivel === "bien" ? (
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-green-600" aria-hidden="true" />
            ) : (
              <AlertTriangle
                className={`mt-0.5 h-7 w-7 shrink-0 ${res.estado.nivel === "cuidado" ? "text-red-600" : "text-amber-600"}`}
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <h2 ref={tituloRef} tabIndex={-1} className="text-lg font-semibold text-gray-900 outline-none">
                {res.estado.titulo}
              </h2>
              {res.datos.ventas > 0 && (
                <p className="text-sm text-gray-600">
                  Vendiste <strong className="text-gray-900">{formatCurrency(res.datos.vendido)}</strong> en{" "}
                  {res.datos.ventas} {res.datos.ventas === 1 ? "venta" : "ventas"} en los últimos 30 días.
                </p>
              )}
            </div>
          </div>

          <ul className="divide-y divide-gray-100">
            {res.estado.puntos.map((p) => (
              <li key={p.texto}>
                <Link href={p.href} className="flex min-h-[44px] items-center gap-2 py-1.5 text-sm text-gray-800 hover:text-brand">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${p.tono === "bien" ? "bg-green-600" : "bg-amber-500"}`}
                  />
                  <span className="min-w-0 flex-1">{p.texto}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>

          {ia && (
            <div className="rounded-lg bg-brand-light p-3" aria-live="polite">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-brand">
                {ia.estado === "pensando" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {ia.estado === "pensando" ? "La IA está preparando tus consejos…" : "Consejos de la IA para esta semana"}
              </p>
              {ia.estado === "lista" && (
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-gray-800">
                  {ia.consejos.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ol>
              )}
              {ia.estado === "fallo" && (
                <p className="mt-1 text-sm text-gray-700">
                  La IA no está disponible en este momento. Lo de arriba sí son tus cifras.{" "}
                  <button
                    type="button"
                    onClick={() => pedirConsejos(res.datos)}
                    className="min-h-[40px] cursor-pointer font-medium text-brand underline"
                  >
                    Intentar de nuevo
                  </button>
                </p>
              )}
            </div>
          )}

          <Link href="/dashboard/analytics" className="inline-flex min-h-[40px] items-center text-sm font-medium text-brand hover:underline">
            Ver el análisis completo
          </Link>
        </div>
      )}
    </section>
  );
}
