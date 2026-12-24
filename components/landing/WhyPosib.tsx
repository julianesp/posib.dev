"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Smartphone,
  Tablet,
  Monitor,
  HandCoins,
  ClipboardList,
  CloudUpload,
  ArrowRight,
  HelpCircle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface HelpModal {
  title: string;
  description: string;
  steps: string[];
}

interface FeatureCard {
  icon: React.ElementType;
  title: string;
  text: string;
  accent: string;
  help: HelpModal;
}

const FEATURES: FeatureCard[] = [
  {
    icon: HandCoins,
    title: "Lleva los fiados sin cuadernos",
    text: "Registra quién te debe, cuánto y desde cuándo. Abona pagos parciales y ten siempre claro tu dinero en la calle.",
    accent: "text-amber-400",
    help: {
      title: "Cómo llevar los fiados",
      description:
        "El control de cuentas por cobrar reemplaza el cuaderno de fiados por algo que no se pierde ni se borra.",
      steps: [
        "En una venta, elige el método de pago \"Crédito\" y selecciona al cliente.",
        "La deuda queda guardada con fecha, monto y productos.",
        "Cuando el cliente abona, registras el pago parcial y la deuda baja sola.",
        "Ves en todo momento cuánto te deben en total y quién tiene la cuenta más vieja.",
      ],
    },
  },
  {
    icon: ClipboardList,
    title: "Reporte diario de lo vendido",
    text: "Cada día recibes un resumen de tus ventas y tus fiados. Sabes cuánto entró sin sacar cuentas a mano.",
    accent: "text-sky-400",
    help: {
      title: "Cómo funciona el reporte diario",
      description:
        "Un resumen automático de tu día que llega sin que tengas que hacer nada.",
      steps: [
        "Vendes normal durante el día desde tu punto de venta.",
        "A la hora que elijas, posib arma el resumen: total vendido, número de ventas y fiados pendientes.",
        "Te llega directo por Telegram (y puedes sumar a un empleado como destinatario).",
        "Empiezas y cierras el día sabiendo exactamente cómo te fue.",
      ],
    },
  },
  {
    icon: CloudUpload,
    title: "Respaldo automático en la nube",
    text: "Una copia de tus ventas se guarda sola en tu Google Drive cada día. Aunque pierdas el teléfono, tu información está a salvo.",
    accent: "text-brand",
    help: {
      title: "Cómo se respaldan tus ventas",
      description:
        "Tu información queda guardada en tu propio Google Drive, sin que tengas que acordarte de hacerlo.",
      steps: [
        "Conectas tu cuenta de Google una sola vez.",
        "Cada día, posib guarda una copia de tus ventas en tu Drive, en un archivo de Excel.",
        "La copia es tuya y queda en tu cuenta, no en un servidor ajeno.",
        "Si cambias de teléfono o se daña, tu historial no se pierde.",
        "Si tu Drive se llena, posib te avisa para que liberes espacio y no se pierda ninguna copia.",
      ],
    },
  },
];

export default function WhyPosib() {
  const [openHelp, setOpenHelp] = useState<HelpModal | null>(null);

  return (
    <section className="lp-section-sep border-t">
      <div className="container mx-auto px-4 py-16 md:py-24">

        {/* Bloque 1: sin comprar equipos */}
        <div className="text-center mb-10 md:mb-14">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-3">
            Sin costos extras
          </p>
          <h2 className="lp-text text-2xl sm:text-3xl md:text-4xl font-bold mb-3">
            No necesitas comprar equipos
          </h2>
          <p className="lp-muted text-base max-w-xl mx-auto">
            posib.dev corre en el navegador — celular, tablet o computador que ya tienes. Sin cajas registradoras costosas.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-4 mb-16 md:mb-24">
          {[
            { icon: Smartphone, label: "Celular" },
            { icon: Tablet, label: "Tablet" },
            { icon: Monitor, label: "Computador" },
          ].map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="lp-card lp-border flex flex-col items-center gap-3 rounded-2xl ring-1 px-8 py-6 min-w-[120px]"
            >
              <div className="rounded-xl bg-brand/15 p-3">
                <Icon className="h-7 w-7 text-brand" />
              </div>
              <span className="lp-text font-medium text-sm">{label}</span>
            </div>
          ))}
        </div>

        {/* Bloque 2: pensado para la tienda */}
        <div className="text-center mb-10 md:mb-14">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-3">
            Pensado para la tienda de barrio
          </p>
          <h2 className="lp-text text-2xl sm:text-3xl md:text-4xl font-bold mb-3">
            Resuelve lo que sí importa
          </h2>
          <p className="lp-muted text-base max-w-xl mx-auto">
            Toca <span className="lp-text font-medium">¿Cómo funciona?</span> en cada uno para verlo por dentro.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-5xl mx-auto">
          {FEATURES.map(({ icon: Icon, title, text, accent, help }) => (
            <div
              key={title}
              data-slide-in
              className="lp-card lp-border group flex flex-col rounded-2xl ring-1 p-6 transition-all duration-200"
            >
              <div className="lp-icon-bg mb-4 inline-flex w-fit rounded-xl p-2.5">
                <Icon className={`h-6 w-6 ${accent}`} />
              </div>
              <h4 className="lp-text text-base font-semibold mb-2">{title}</h4>
              <p className="lp-muted text-sm leading-relaxed grow">{text}</p>
              <button
                type="button"
                onClick={() => setOpenHelp(help)}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-hover transition-colors cursor-pointer"
              >
                <HelpCircle className="h-4 w-4" />
                ¿Cómo funciona?
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Modal de ayuda */}
      {openHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.75)" }}
          onClick={() => setOpenHelp(null)}
        >
          <div
            className="lp-modal-bg relative w-full max-w-lg rounded-2xl ring-1 ring-white/10 p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpenHelp(null)}
              className="absolute top-4 right-4 text-white/40 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="mb-1 text-brand font-bold text-lg">{openHelp.title}</div>
            <p className="lp-muted text-sm mb-5">{openHelp.description}</p>
            <ol className="space-y-3">
              {openHelp.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/20 text-xs font-bold text-brand">
                    {i + 1}
                  </span>
                  <span className="lp-muted text-sm pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex justify-end">
              <Link href="/sign-up">
                <Button className="bg-brand hover:bg-brand-hover text-white text-sm">
                  Quiero probarlo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
