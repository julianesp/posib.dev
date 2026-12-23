"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Gift, MessageCircle, Send, Store } from "lucide-react";
import { readPendingReferral, REFERRAL_PAGE } from "@/lib/referrals";

const STEPS = [
  {
    icon: Send,
    title: "Envía tu enlace",
    text: "Entra a tu cuenta, abre Recomienda y gana y mándale tu enlace a otro tendero por WhatsApp.",
  },
  {
    icon: Store,
    title: "Prueba 30 días gratis",
    text: "La otra tienda crea su cuenta con tu enlace y usa posib gratis durante su prueba.",
  },
  {
    icon: Gift,
    title: "Tu mes sale gratis",
    text: "Cuando pague su primer mes, se te suma un mes gratis. Sin límite de tiendas.",
  },
];

/**
 * Sección de la página principal del programa de referidos: cada tienda que
 * llega recomendada y paga su primer mes le da un mes gratis a quien la trajo.
 * Si quien la ve llegó con un enlace de referido (?ref=…), se le avisa que el
 * código quedó guardado para cuando cree su cuenta.
 */
export default function ReferralProgram() {
  const [invited, setInvited] = useState(false);

  useEffect(() => {
    // ReferralCapture (layout raíz) guarda el código al abrir el enlace.
    const t = window.setTimeout(() => setInvited(!!readPendingReferral()), 0);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <section className="lp-section-sep border-t">
      <div className="container mx-auto px-4 py-16 md:py-20">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-brand">Recomienda y gana</p>
          <h2 className="lp-text text-2xl font-bold md:text-3xl">Trae otra tienda y gana un mes gratis</h2>
          <p className="lp-muted mt-3 text-base">
            ¿Conoces a otro tendero que todavía lleva las cuentas en cuaderno? Recomiéndale posib.
          </p>
        </div>

        <ol className="mx-auto grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="lp-card lp-border rounded-2xl border p-5">
              <div className="flex items-center gap-3">
                <span className="lp-check-bg flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-brand">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="lp-text font-semibold">
                  <span className="text-brand">{i + 1}.</span> {title}
                </p>
              </div>
              <p className="lp-muted mt-3 text-sm leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          {invited ? (
            <>
              <p className="lp-text inline-flex items-center gap-2 rounded-2xl border-2 border-brand px-4 py-2 text-sm font-medium">
                <MessageCircle className="h-4 w-4 text-brand" aria-hidden="true" />
                Te recomendó otro tendero. Crea tu cuenta y quedará registrado.
              </p>
              <Link
                href="/sign-up"
                className="inline-flex h-12 items-center justify-center rounded-md bg-brand px-7 text-sm font-semibold !text-white shadow-lg shadow-brand/20 transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
              >
                Crear mi cuenta gratis
              </Link>
            </>
          ) : (
            <Link
              href={REFERRAL_PAGE}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-brand px-7 text-sm font-semibold !text-white shadow-lg shadow-brand/20 transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <Gift className="h-4 w-4" aria-hidden="true" />
              Ver mi enlace para recomendar
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
