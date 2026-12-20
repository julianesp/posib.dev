"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Check, Loader2, Plus, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  getMyPosReview,
  getSelectedTenantId,
  getUserProfile,
  saveMyPosReview,
} from "@/lib/cloudflare-api";
import {
  REVIEW_COMMENT_MAX,
  hasSuggestion,
  suggestionsFor,
  toggleSuggestion,
} from "@/lib/review-suggestions";

// Se pide la reseña a quien ya lleva un mes usando posib.
const MIN_DAYS_OF_USE = 30;
// "Ahora no": se vuelve a preguntar una semana después.
const SNOOZE_DAYS = 7;
// Solo en la mañana (hora de Colombia), al empezar el día.
const MORNING_FROM = 5;
const MORNING_UNTIL = 12;

const DAY_MS = 24 * 60 * 60 * 1000;
const keyFor = (tenant: string) => `posib:pedir-resena:${tenant}`;

type Stored = { done?: boolean; snoozeUntil?: number };

function readState(key: string): Stored {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") as Stored;
  } catch {
    return {};
  }
}
function writeState(key: string, value: Stored) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: se puede volver a preguntar, no es grave */
  }
}

function colombiaHour(): number {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    hour: "numeric",
    hour12: false,
  }).format(new Date());
  return Number(h) % 24;
}

const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal]:not([data-review-request]), [role="dialog"][data-state="open"], .swal2-container'
  );

/**
 * Pide al dueño que califique posib (1–5 estrellas + comentario) cuando ya
 * lleva un mes de uso. Sale en la mañana y solo si la tienda aún no ha dejado
 * reseña. Lo enviado va a moderación: el Worker avisa al superadmin por
 * Telegram y la reseña aparece en la página principal solo cuando se aprueba
 * (Superadmin → Reseñas).
 */
export function ReviewRequestModal() {
  const { getToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const firstStarRef = useRef<HTMLButtonElement>(null);
  const key = keyFor(getSelectedTenantId() || "propia");

  useEffect(() => {
    const state = readState(key);
    if (state.done) return;
    if (state.snoozeUntil && Date.now() < state.snoozeUntil) return;
    const hour = colombiaHour();
    if (hour < MORNING_FROM || hour >= MORNING_UNTIL) return;

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let timer: number | undefined;

    const show = () => {
      if (cancelled) return;
      if (!otherModalOpen()) {
        setOpen(true);
        return;
      }
      observer = new MutationObserver(() => {
        if (!otherModalOpen()) {
          observer?.disconnect();
          timer = window.setTimeout(() => {
            if (!cancelled && !otherModalOpen()) setOpen(true);
          }, 800);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    };

    (async () => {
      try {
        const profile = await getUserProfile(getToken);
        const created = profile?.created_at ? new Date(profile.created_at).getTime() : NaN;
        if (!Number.isFinite(created) || Date.now() - created < MIN_DAYS_OF_USE * DAY_MS) return;

        const review = await getMyPosReview(getToken);
        if (review) {
          writeState(key, { done: true });
          return;
        }
      } catch {
        return; // sin datos no se molesta al tendero
      }
      if (cancelled) return;
      // Después de la carga inicial y de los otros avisos del panel.
      timer = window.setTimeout(show, 4000);
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.clearTimeout(timer);
    };
  }, [getToken, key]);

  const later = () => {
    writeState(key, { snoozeUntil: Date.now() + SNOOZE_DAYS * DAY_MS });
    setOpen(false);
  };

  const submit = async () => {
    if (rating < 1) {
      toast.error("Toca las estrellas para calificar");
      return;
    }
    setSaving(true);
    try {
      await saveMyPosReview({ rating, comment: comment.trim() }, getToken);
      writeState(key, { done: true });
      setOpen(false);
      toast.success("¡Gracias! Revisaremos tu comentario antes de publicarlo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo enviar la reseña");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    firstStarRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && later();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const shown = hover || rating;
  const labels = ["", "Mala", "Regular", "Buena", "Muy buena", "Excelente"];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center modal-backdrop p-4"
      style={{ pointerEvents: "auto" }}
      onClick={later}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pedir-resena-titulo"
        data-blocking-modal
        data-review-request
        className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 bg-brand" aria-hidden="true" />
        <button
          type="button"
          onClick={later}
          aria-label="Cerrar"
          className="absolute right-3 top-4 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="px-6 pb-6 pt-5">
          <p className="text-xs font-medium text-brand">Ya llevas un mes con posib</p>
          <h2 id="pedir-resena-titulo" className="mt-1 pr-8 text-2xl font-semibold text-gray-900">
            ¿Qué te ha parecido?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Tu opinión ayuda a otras tiendas a conocer el sistema y a nosotros a mejorarlo.
          </p>

          <div className="mt-5 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                ref={star === 1 ? firstStarRef : undefined}
                type="button"
                onClick={() => setRating(star)}
                onMouseEnter={() => setHover(star)}
                className="p-1 transition-transform hover:scale-110"
                aria-label={`${star} estrella${star > 1 ? "s" : ""}`}
                aria-pressed={rating === star}
              >
                <Star
                  className={`h-9 w-9 transition-colors ${
                    star <= shown ? "fill-brand text-brand" : "text-gray-300"
                  }`}
                />
              </button>
            ))}
            {shown > 0 && <span className="ml-2 text-sm font-medium text-gray-700">{labels[shown]}</span>}
          </div>

          {rating > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-gray-600">Toca para agregar a tu comentario</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestionsFor(rating).map((suggestion) => {
                  const added = hasSuggestion(comment, suggestion);
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setComment((c) => toggleSuggestion(c, suggestion))}
                      aria-pressed={added}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                        added
                          ? "border-brand bg-brand text-white"
                          : "border-gray-300 bg-white text-gray-700 hover:border-brand hover:text-brand"
                      }`}
                    >
                      {added ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      {suggestion}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <Textarea
            className="mt-4"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Cuéntanos qué te gusta y qué le hace falta (opcional)"
            rows={3}
            maxLength={REVIEW_COMMENT_MAX}
          />
          <p className="mt-1 text-xs text-gray-500">
            Tu comentario podría aparecer en nuestra página principal con el nombre de tu tienda,
            después de que lo revisemos.
          </p>

          <Button className="mt-5 h-12 w-full text-base" onClick={submit} disabled={saving || rating < 1}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Enviar calificación
          </Button>
          <button
            type="button"
            onClick={later}
            className="mt-2 w-full py-2 text-sm text-gray-500 hover:text-gray-800"
          >
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
