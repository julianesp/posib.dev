"use client";

/**
 * Aviso al empleado cuando el dueño resuelve una solicitud de autorización:
 * un modal con la decisión (aprobada, rechazada con su nota, o aprobada pero
 * que no se pudo hacer). Se muestra una sola vez por solicitud en este
 * dispositivo; las de más de 48 h no se muestran.
 */
import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import Swal from "sweetalert2";
import {
  getApprovalRequests,
  invalidateCustomersCache,
  invalidateProductsCache,
  invalidateSalesCache,
  type ApprovalRequest,
} from "@/lib/cloudflare-api";

const SEEN_KEY = "posib-approvals-seen";
const POLL_MS = 15_000;
const MAX_AGE_MS = 48 * 60 * 60 * 1000;

function readSeen(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSeen(ids: string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // sin almacenamiento: a lo sumo se vuelve a mostrar
  }
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function modalFor(r: ApprovalRequest) {
  const summary = `<p style="margin-top:8px"><b>${escapeHtml(r.summary)}</b></p>`;
  if (r.status === "approved") {
    return {
      icon: "success" as const,
      title: "El dueño aprobó tu solicitud",
      html: `${summary}<p style="margin-top:8px">El cambio ya se hizo.</p>`,
    };
  }
  if (r.status === "rejected") {
    const note = r.result
      ? `<p style="margin-top:8px"><b>Nota del dueño:</b> ${escapeHtml(r.result)}</p>`
      : "";
    return {
      icon: "error" as const,
      title: "El dueño rechazó tu solicitud",
      html: `${summary}<p style="margin-top:8px">No se hizo ningún cambio.</p>${note}`,
    };
  }
  return {
    icon: "warning" as const,
    title: "Aprobada, pero no se pudo hacer",
    html: `${summary}<p style="margin-top:8px">${escapeHtml(r.result ?? "Habla con el dueño.")}</p>`,
  };
}

export function ApprovalResultNotifier() {
  const { getToken } = useAuth();
  const showing = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      if (showing.current || document.visibilityState !== "visible") return;
      let requests: ApprovalRequest[];
      try {
        requests = (await getApprovalRequests(getToken)) ?? [];
      } catch {
        return; // sin conexión o sin sesión: se reintenta en el siguiente ciclo
      }
      if (cancelled) return;

      const seen = new Set(readSeen());
      const now = Date.now();
      const toShow = requests
        .filter((r) => r.status !== "pending" && r.status !== "cancelled")
        .filter((r) => !seen.has(r.id))
        .filter((r) => now - new Date(r.resolved_at ?? r.created_at).getTime() < MAX_AGE_MS)
        .sort((a, b) => (a.resolved_at ?? "").localeCompare(b.resolved_at ?? ""));
      if (toShow.length === 0) return;

      showing.current = true;
      try {
        for (const r of toShow) {
          // Se marca antes de mostrar: otra pestaña no repite el mismo aviso.
          writeSeen([...readSeen(), r.id]);
          if (r.status === "approved") {
            invalidateSalesCache();
            invalidateProductsCache();
            invalidateCustomersCache();
          }
          await Swal.fire({ ...modalFor(r), confirmButtonText: "Entendido" });
        }
      } finally {
        showing.current = false;
      }
    };

    check();
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [getToken]);

  return null;
}
