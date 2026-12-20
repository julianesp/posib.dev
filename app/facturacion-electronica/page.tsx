// Página oculta por ahora (dic 2026): responde 404. El contenido original queda
// en PaginaFacturacionElectronica. Para volver a publicarla, exporta esa
// función por defecto, descomenta `metadata` y quita la de abajo.
import { notFound } from "next/navigation";
// import type { Metadata } from "next";
import { BellRing, FileCheck2, MessageCircle, ShieldCheck, Store } from "lucide-react";
import { FeatureCard, InfoPageShell } from "@/components/landing/InfoPageShell";
import { landingConfig } from "@/lib/landing-config";
import { STORE_ADDON_PRICE_WITH_FE } from "@/lib/store-addon-price";
import { FE_ANNUAL_PRICE, FE_VERIFICATION_NOTICE } from "@/lib/fe-annual-plan";

// export const metadata: Metadata = {
//   title: "Facturación electrónica DIAN para tiendas",
//   description:
//     "Pide la facturación electrónica para tu tienda con posib. Te avisamos antes de llegar al tope de ventas de la DIAN y te ayudamos a habilitarla.",
//   alternates: { canonical: "https://posib.dev/facturacion-electronica" },
// };

const WHATSAPP = `https://wa.me/${landingConfig.contact.whatsapp.phoneNumber}?text=${encodeURIComponent(
  "Hola, necesito facturación electrónica",
)}`;

const puntos = [
  {
    icon: FileCheck2,
    title: "Plan anual: un solo pago",
    text: "La facturación electrónica viene en el plan anual de posib: $" + FE_ANNUAL_PRICE.toLocaleString("es-CO") + " por los 12 meses, pagados una sola vez. Lo pagas desde Suscripción en tu panel.",
  },
  {
    icon: ShieldCheck,
    title: "Activación tras verificar documentos",
    text: FE_VERIFICATION_NOTICE,
  },
  {
    icon: BellRing,
    title: "Te avisamos antes del tope",
    text: "posib suma tus ventas del año y te avisa en el panel, por correo y por Telegram cuando te acercas al tope de 3.500 UVT, desde el cual la DIAN exige facturar electrónicamente.",
  },
  {
    icon: FileCheck2,
    title: "Te ayudamos a habilitarla",
    text: "Escríbenos y te acompañamos con los pasos para empezar a facturar electrónicamente desde posib.",
  },
  {
    icon: Store,
    title: "Tienda online más barata",
    text: `Si tienes la facturación electrónica con posib, la tienda online te queda en $${STORE_ADDON_PRICE_WITH_FE.toLocaleString("es-CO")} al mes.`,
  },
  {
    icon: MessageCircle,
    title: "Atención por WhatsApp",
    text: "Resolvemos tus dudas por WhatsApp, en español y sin enredos.",
  },
];

export default function FacturacionElectronicaPage() {
  notFound();
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function PaginaFacturacionElectronica() {
  return (
    <InfoPageShell
      title="Facturación electrónica"
      intro="Cuando tus ventas del año pasan el tope de la DIAN, debes facturar electrónicamente. Con posib sabes cuándo te toca y no lo haces solo."
      cta={{ href: WHATSAPP, label: "Pedir facturación electrónica", external: true }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {puntos.map((p) => (
          <FeatureCard key={p.title} {...p} />
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-gray-800">
        Las reglas de la DIAN cambian; confirma tu caso con tu contador.
      </p>
    </InfoPageShell>
  );
}
