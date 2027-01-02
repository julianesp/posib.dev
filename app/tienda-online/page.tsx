import type { Metadata } from "next";
import { Bell, Bike, Images, Palette, ShoppingBasket, Smartphone, Sparkles, Tag } from "lucide-react";
import { FeatureCard, InfoPageShell } from "@/components/landing/InfoPageShell";
import { STORE_ADDON_PRICE, STORE_ADDON_PRICE_WITH_FE } from "@/lib/store-addon-price";

const peso = (n: number) => `$${n.toLocaleString("es-CO")}`;

export const metadata: Metadata = {
  title: "Tienda online para tu negocio",
  description:
    "Crea la tienda online de tu negocio con posib: tus productos con foto y precio, pedidos que llegan a tu celular, pago por Nequi y domicilios. Gratis durante la prueba de 30 días.",
  alternates: { canonical: "https://posib.dev/tienda-online" },
};

const funciones = [
  {
    icon: Images,
    title: "Tu catálogo, desde tu inventario",
    text: "Los productos que tienes en posib aparecen con foto y precio. Cuando se agotan, dejan de mostrarse solos.",
  },
  {
    icon: Smartphone,
    title: "Tus clientes piden desde el celular",
    text: "Buscan, agregan al carrito y hacen el pedido sin instalar nada. Pueden crear su cuenta y ver sus compras.",
  },
  {
    icon: Bell,
    title: "Te enteras al instante",
    text: "Cada pedido te llega a posib (Pedidos Web) y con aviso al celular. El cliente paga por Nequi y tú confirmas el pago.",
  },
  {
    icon: Bike,
    title: "Domicilio o recoger en tienda",
    text: "Activa el envío por mototaxista: el cliente deja su dirección y su teléfono. O deja que pase a recoger."
  },
  {
    icon: Tag,
    title: "Ofertas a la vista",
    text: "Los productos en oferta salen destacados con su descuento, para que se vendan antes.",
  },
  {
    icon: Sparkles,
    title: "Remesa armada con IA",
    text: "El cliente dice cuánto quiere gastar y la IA le arma el mercado con lo esencial de tu tienda (si activas Gemini).",
  },
  {
    icon: Palette,
    title: "Con el color de tu negocio",
    text: "La tienda usa tu logo y el mismo color que elegiste para tu sistema.",
  },
  {
    icon: ShoppingBasket,
    title: "Un enlace para compartir",
    text: "Comparte el enlace o el código QR de tu tienda por WhatsApp, redes o en el mostrador.",
  },
];

export default function TiendaOnlinePage() {
  return (
    <InfoPageShell
      title="Tienda online"
      intro="Vende también por internet, con los mismos productos que ya tienes en posib."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {funciones.map((f) => (
          <FeatureCard key={f.title} {...f} />
        ))}
      </div>

      <div className="mt-6 rounded-2xl bg-white p-6 shadow-xl ring-1 ring-black/5">
        <h2 className="text-lg font-bold text-gray-900">¿Cuánto cuesta?</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-700">
          Es un complemento opcional del plan: <strong>{peso(STORE_ADDON_PRICE)} al mes</strong>.
          {/* Precio con facturación electrónica, oculto por ahora (dic 2026):
          , o{" "}
          <strong>{peso(STORE_ADDON_PRICE_WITH_FE)} al mes</strong> si también tienes la{" "}
          <a href="/facturacion-electronica" className="text-brand underline-offset-2 hover:underline">
            facturación electrónica
          </a>{" "}
          con posib. */}{" "}
          Durante los 30 días de prueba la tienda online es gratis.
        </p>
      </div>
    </InfoPageShell>
  );
}
