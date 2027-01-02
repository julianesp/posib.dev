"use client";

/**
 * Cuenta qué páginas y herramientas abre cada tienda. Solo en posib.dev, sin
 * guardar quién fue. Un fallo aquí nunca se le muestra al tendero.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { sendUsage } from "@/lib/cloudflare-api";
import { NO_TRACK_KEY } from "@/components/SiteVisitTracker";
import { USAGE_EVENT } from "@/lib/usage";

// Pasar de largo por una página no es usarla.
const DWELL_MS = 3000;
// La caja queda abierta todo el día: al volver a ella se cuenta otra vez.
const AGAIN_MS = 30 * 60 * 1000;
const HOSTS = new Set(["posib.dev", "www.posib.dev"]);

function enabled() {
  try {
    return HOSTS.has(window.location.hostname) && !navigator.webdriver && localStorage.getItem(NO_TRACK_KEY) !== "1";
  } catch {
    return false;
  }
}

export function UsageTracker() {
  const pathname = usePathname();
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  useEffect(() => {
    if (!pathname || !enabled()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sentAt = 0;
    const send = (key: string) => {
      sendUsage(key, () => getTokenRef.current()).catch(() => {});
    };
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      if (sentAt && Date.now() - sentAt < AGAIN_MS) return;
      timer = setTimeout(() => {
        sentAt = Date.now();
        send(pathname);
      }, DWELL_MS);
    };
    const onTool = (e: Event) => send((e as CustomEvent<string>).detail);
    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener(USAGE_EVENT, onTool);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener(USAGE_EVENT, onTool);
    };
  }, [pathname]);

  return null;
}
