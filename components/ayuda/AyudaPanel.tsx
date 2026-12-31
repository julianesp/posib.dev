"use client";

import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { BookOpen, ChevronDown, Loader2, MessageCircle, Search, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGuide } from "@/components/guide/GuideProvider";
import { buscarAyuda, loadGuias, preguntaPorDeudores, preguntasDe, type GuiaAyuda } from "@/lib/ayuda/ayuda";
import { getDebtorCustomers } from "@/lib/cloudflare-credit-helpers";
import { formatCurrency } from "@/lib/utils";
import { getSelectedTenantId, getUserProfile } from "@/lib/cloudflare-api";
import { hasAIAccess } from "@/lib/cloudflare-subscription-helpers";
import type { UserProfile } from "@/lib/types";
import type { AyudaAbierta } from "./AyudaProvider";

const SOPORTE = "https://wa.me/573174503604";
const INICIALES = 6;

/** Texto de las guías o de la IA: párrafos, listas y **negrita** (nunca HTML). */
export function TextoAyuda({ texto }: { texto: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-gray-700">
      {texto
        .split("\n")
        .filter((l) => l.trim())
        .map((linea, i) => {
          const lista = linea.match(/^(\s*)(\d+\.|[-*])\s+(.*)$/);
          const contenido = (lista ? lista[3] : linea).split(/\*\*(.+?)\*\*/g).map((t, j) =>
            j % 2 ? <strong key={j} className="font-semibold text-gray-900">{t}</strong> : <Fragment key={j}>{t}</Fragment>,
          );
          if (!lista) return <p key={i}>{contenido}</p>;
          return (
            <div key={i} className={`flex gap-2 ${lista[1] ? "pl-5" : ""}`}>
              <span className="shrink-0 tabular-nums text-gray-500">{/\d/.test(lista[2]) ? lista[2] : "•"}</span>
              <p className="min-w-0">{contenido}</p>
            </div>
          );
        })}
    </div>
  );
}

export function AyudaPanel({ tema, preguntas, onClose }: AyudaAbierta & { onClose: () => void }) {
  const { getToken } = useAuth();
  const { openCenter } = useGuide();
  const [guias, setGuias] = useState<GuiaAyuda[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [duda, setDuda] = useState("");
  const [todas, setTodas] = useState(false);
  const [conIA, setConIA] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [ia, setIa] = useState<{ texto: string; tipo: "ok" | "no-sabe" | "error" } | null>(null);

  useEffect(() => {
    let vivo = true;
    loadGuias().then(
      (g) => vivo && setGuias(g),
      () => vivo && setFallo(true),
    );
    // La IA solo se ofrece si la tienda tiene su clave de Gemini.
    getUserProfile(getToken).then(
      (p) => vivo && setConIA(!!p?.gemini_api_key && hasAIAccess(p as unknown as UserProfile)),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [getToken]);

  const texto = duda.trim();
  const buscando = texto.length >= 3;
  const resultados = useMemo(() => {
    if (!guias) return [];
    return buscando ? buscarAyuda(guias, texto, tema) : preguntasDe(guias, tema, preguntas);
  }, [guias, buscando, texto, tema, preguntas]);

  // "¿Quién me debe?": respuesta con los datos de la tienda. Los nombres se quedan
  // en la pantalla, no van a la IA. Sin permiso o sin internet, no sale.
  const porDeudores = buscando && preguntaPorDeudores(texto);
  const [deudores, setDeudores] = useState<{ nombre: string; debe: number }[] | null>(null);
  useEffect(() => {
    if (!porDeudores || deudores) return;
    let vivo = true;
    getDebtorCustomers(getToken).then(
      (cs) =>
        vivo &&
        setDeudores(
          cs.map((c) => ({ nombre: c.name, debe: c.current_debt || 0 })).sort((a, b) => b.debe - a.debe),
        ),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [porDeudores, deudores, getToken]);

  const visibles = buscando || todas ? resultados : resultados.slice(0, INICIALES);
  const guia = guias?.find((g) => g.tema === tema);

  const preguntarIA = async (e: FormEvent) => {
    e.preventDefault();
    if (!conIA || pensando || texto.length < 4) return;
    setPensando(true);
    setIa(null);
    try {
      const tenant = getSelectedTenantId();
      const res = await fetch("/api/ai/ayuda", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tenant ? { "X-Tenant-ID": tenant } : {}) },
        body: JSON.stringify({ pregunta: texto, tema }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setIa({ tipo: "error", texto: data.error || "No se pudo responder. Intenta de nuevo." });
      else if (!data.sabe) setIa({ tipo: "no-sabe", texto: "No estoy seguro de eso. Escríbele a soporte y te ayudan." });
      else setIa({ tipo: "ok", texto: data.respuesta });
    } catch {
      setIa({ tipo: "error", texto: "Revisa tu internet e intenta de nuevo." });
    } finally {
      setPensando(false);
    }
  };

  const mensaje = texto
    ? `Hola, tengo una duda con posib (${guia?.titulo ?? tema}): ${texto}`
    : `Hola, tengo una duda con posib (${guia?.titulo ?? tema}).`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="z-[90] flex max-h-[88dvh] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-lg"
        // En el celular no abrir el teclado de una: primero se ven las preguntas.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="border-b border-gray-100 p-5 pb-4 text-left">
          <DialogTitle className="pr-8 text-lg text-gray-900">¿Tienes dudas?</DialogTitle>
          <DialogDescription className="text-gray-600">
            {guia ? guia.titulo : "Ayuda de posib"}
          </DialogDescription>
          <form onSubmit={preguntarIA} className="space-y-2 pt-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
              <Input
                value={duda}
                maxLength={300}
                onChange={(e) => {
                  setDuda(e.target.value);
                  setIa(null);
                }}
                placeholder="Escribe tu duda, ej.: cómo registro un abono"
                aria-label="Escribe tu duda"
                className="h-11 pl-9 text-base"
              />
            </div>
            {conIA && buscando && (
              <Button type="submit" disabled={pensando || texto.length < 4} className="h-11 w-full">
                {pensando ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {pensando ? "Buscando la respuesta…" : "Preguntar a la IA"}
              </Button>
            )}
          </form>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3">
          <div aria-live="polite">
            {ia && (
              <div className="mb-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
                <TextoAyuda texto={ia.texto} />
                {ia.tipo === "error" && resultados.length > 0 && (
                  <p className="mt-1 text-sm text-gray-700">Mientras tanto, mira las respuestas de abajo.</p>
                )}
                {ia.tipo === "ok" && (
                  <p className="mt-2 text-xs text-gray-600">Respuesta de la IA basada en las guías de posib. Puede equivocarse.</p>
                )}
              </div>
            )}
          </div>

          {porDeudores && deudores && (
            <div className="mb-3 rounded-xl border border-brand/30 bg-brand-light p-3 text-sm text-gray-900">
              {deudores.length === 0 ? (
                <p>No, ningún cliente te debe en este momento.</p>
              ) : (
                <>
                  <p className="font-semibold">
                    {deudores.length === 1 ? "1 cliente te debe" : `${deudores.length} clientes te deben`}{" "}
                    {formatCurrency(deudores.reduce((s, d) => s + d.debe, 0))}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {deudores.slice(0, 3).map((d, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{d.nombre}</span>
                        <span className="shrink-0 tabular-nums">{formatCurrency(d.debe)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <Link
                href="/dashboard/debtors"
                onClick={onClose}
                className="mt-2 inline-flex min-h-[40px] items-center font-medium text-brand underline"
              >
                Ver Deudores
              </Link>
            </div>
          )}

          {!guias && !fallo && <p className="py-6 text-center text-sm text-gray-600">Cargando ayudas…</p>}
          {fallo && (
            <p className="py-6 text-center text-sm text-gray-600">
              No se pudieron cargar las ayudas. Revisa tu internet e intenta de nuevo.
            </p>
          )}
          {guias && buscando && resultados.length === 0 && !ia && (
            <p className="py-6 text-center text-sm text-gray-600">
              No encontré esa duda. Prueba con otras palabras o escribe a soporte.
            </p>
          )}

          {/* key: al cambiar la búsqueda, las respuestas vuelven a salir cerradas. */}
          <ul key={buscando ? texto : tema} className="divide-y divide-gray-100">
            {visibles.map((r) => (
              <li key={`${r.tema}|${r.titulo}`}>
                <details className="group">
                  <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-3 py-2 text-sm font-medium text-gray-900 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      {r.titulo}
                      {r.tema !== tema && <span className="block text-xs font-normal text-gray-600">{r.guia}</span>}
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="pb-4">
                    <TextoAyuda texto={r.texto} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
          {!buscando && !todas && resultados.length > INICIALES && (
            <button
              type="button"
              onClick={() => setTodas(true)}
              className="min-h-[44px] w-full cursor-pointer text-sm font-medium text-brand hover:underline"
            >
              Ver las {resultados.length} ayudas de esta pantalla
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-gray-100 p-4">
          <Button
            type="button"
            variant="outline"
            className="h-11 px-2 text-sm"
            onClick={() => {
              onClose();
              openCenter();
            }}
          >
            <BookOpen className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Guía paso a paso
          </Button>
          <a
            href={`${SOPORTE}?text=${encodeURIComponent(mensaje)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center rounded-md border border-gray-300 px-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
          >
            <MessageCircle className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Escribir a soporte
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
