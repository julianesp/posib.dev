"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import { toast } from "sonner";
import { ApiError, claimReferralCode } from "@/lib/cloudflare-api";
import { clearPendingReferral, readPendingReferral } from "@/lib/referrals";

/**
 * Si la persona llegó con un enlace de referido (posib.dev/?ref=CODIGO, lo
 * guarda ReferralCapture) y ya entró a su panel, registra en el Worker quién
 * la recomendó. Si el Worker dice que no aplica (su propio código, ya pagó, ya
 * tenía recomendador…) el código se descarta en silencio; si falla la conexión
 * se intenta de nuevo la próxima vez. Solo para el dueño de la tienda.
 */
export function ReferralClaimer() {
  const { getToken } = useAuth();
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current) return;
    const code = readPendingReferral();
    if (!code) return;
    tried.current = true;
    (async () => {
      try {
        const result = await claimReferralCode(code, getToken);
        clearPendingReferral();
        const who = result.referred_by?.name;
        toast.success(
          who ? `Quedó registrado que te recomendó ${who}.` : "Quedó registrado quién te recomendó.",
        );
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) clearPendingReferral();
      }
    })();
  }, [getToken]);

  return null;
}
