import Link from "next/link";
import Image from "next/image";
import {
  ShoppingCart,
  Package,
  BarChart3,
  Users,
  ArrowRight,
  CreditCard,
  TrendingUp,
  Bell,
  Gift,
  Smartphone,
  Calendar,
  Check,
  // MessageCircle, // se usa en la sección de facturación electrónica (comentada)
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import NavbarRueda from "@/components/landing/NavbarRueda";
import FadeInSection from "@/components/landing/FadeInSection";
import WhatsAppButton from "@/components/landing/WhatsAppButton";
import BackToTop from "@/components/landing/BackToTop";
import ScrollCue from "@/components/landing/ScrollCue";
import HeroEntrance from "@/components/landing/HeroEntrance";
import AuthCtas from "@/components/landing/AuthCtas";
import PricingPlans from "@/components/landing/PricingPlans";
import WhyPosib from "@/components/landing/WhyPosib";
import ProblemsSolved from "@/components/landing/ProblemsSolved";
import HorizontalSnapRow from "@/components/landing/HorizontalSnapRow";
import ProcessShowcase from "@/components/landing/process-showcase/ProcessShowcase";
import FreeMigration from "@/components/landing/FreeMigration";
import TrustBadges from "@/components/landing/TrustBadges";
import VideoTutorials from "@/components/landing/VideoTutorials";
import OvercomeResistance from "@/components/landing/OvercomeResistance";
import ClientStores from "@/components/landing/ClientStores";
import PosReviews from "@/components/landing/PosReviews";
import FAQ from "@/components/landing/FAQ";
import Footer from "@/components/landing/Footer";
import LandingShell from "@/components/landing/LandingShell";
import SlideInCards from "@/components/landing/SlideInCards";
import { landingConfig } from "@/lib/landing-config";

export default function Home() {
  return (
    <LandingShell>
      <SlideInCards />
      {/* Header */}
      <NavbarRueda />

      {/* WhatsApp Button */}
      <WhatsAppButton />
      <BackToTop />

      {/* Hero Section: ocupa toda la pantalla (svh: sin saltos cuando la barra
          del navegador del celular aparece o se esconde). El bloque principal
          queda centrado y los tres textos del precio van abajo, en columna,
          justo encima de la flecha que invita a bajar. */}
      <section className="lp-hero relative flex flex-col overflow-hidden">
        {/* Resplandor de fondo arriba al centro: grande y con un pulso suave
            (quieto con prefers-reduced-motion; ver .lp-hero-glow). */}
        <div
          aria-hidden
          className="lp-hero-glow pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 120% 85% at 50% -10%, var(--landing-glow) 0%, transparent 75%)",
          }}
        />
        <div className="container relative mx-auto flex flex-1 flex-col px-4 pt-28 md:pt-36 pb-28 text-center [@media(max-height:700px)]:pt-18 [@media(max-height:700px)]:pb-22">
          <div className="my-auto">
            {/* Etiqueta de confianza */}
            <div className="lp-badge inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium mb-8 backdrop-blur-sm [@media(max-height:700px)]:mb-4">
              <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse" />
              Sistema POS para tiendas colombianas
            </div>

            <h1 className="lp-text text-4xl sm:text-5xl md:text-7xl font-extrabold tracking-tight mb-5 leading-[1.05] [@media(max-height:700px)]:mb-3">
              Tu tienda, <span className="text-brand">bajo control</span>
            </h1>
            <p className="lp-muted text-base sm:text-lg md:text-xl mb-10 max-w-xl mx-auto leading-relaxed px-2 [@media(max-height:700px)]:mb-6 [@media(max-height:700px)]:text-sm">
              Punto de venta, inventario, fiados y reportes — todo desde el
              celular que ya tienes. Sin cajas registradoras ni equipos costosos.
            </p>
            <AuthCtas />
          </div>

          {/* Social proof mínimo: tres textos separados, uno debajo del otro.
              Al cargar la página suben uno tras otro (quietos con
              prefers-reduced-motion). */}
          <ul className="mx-auto mt-10 flex flex-col items-center gap-3 text-sm font-medium [@media(max-height:700px)]:mt-5 [@media(max-height:700px)]:gap-1 [@media(max-height:700px)]:text-xs">
            {["Desde $24.900/mes", "Sin tarjeta de crédito", "Cancela cuando quieras"].map(
              (texto, i) => (
                <li
                  key={texto}
                  className="lp-text lp-rise-in flex items-center gap-2 rounded-full border-2 border-brand px-4 py-1.5 [@media(max-height:700px)]:py-0.5"
                  style={{ animationDelay: `${150 + i * 220}ms` }}
                >
                  <Check className="h-4 w-4 shrink-0 text-brand" strokeWidth={3} aria-hidden="true" />
                  {texto}
                </li>
              ),
            )}
          </ul>
        </div>

        <ScrollCue targetId="del-cuaderno-al-control" />
        <HeroEntrance />
        {/* Sin JavaScript la entrada nunca arrancaría: se muestran quietos. */}
        <noscript>
          <style>{".lp-rise-in{animation:none!important}"}</style>
        </noscript>
      </section>

      {/* Del caos al control */}
      <FadeInSection>
        <section id="del-cuaderno-al-control" className="lp-section-sep border-t scroll-mt-16">
          <div className="container mx-auto px-4 py-16 md:py-24">
            <div className="text-center mb-12 md:mb-16">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-3">
                Para la tienda de barrio
              </p>
              <h2 className="lp-text text-2xl sm:text-3xl md:text-4xl font-bold mb-4">
                Del cuaderno al control total
              </h2>
              <p className="lp-muted text-base max-w-lg mx-auto">
                Mira cómo posib.dev transforma el día a día de tu negocio
              </p>
            </div>

            {/* Siempre en fila horizontal. En celular y tablet se avanza con flechas
                (sin barra de desplazamiento); desde md se ven las 3 juntas. */}
            <HorizontalSnapRow label="Antes y después de usar posib.dev">
              <div role="listitem" className="lp-card lp-border group relative w-[82%] shrink-0 snap-center overflow-hidden rounded-2xl ring-1 sm:w-[58%] md:w-auto md:flex-1">
                <div className="relative aspect-[4/5] overflow-hidden">
                  <Image
                    src="https://pub-ea40242d92ce470fbb6e43d46f01cefe.r2.dev/images/homepage_1.jpg"
                    alt="Tendero abrumado entre montañas de ventas y recibos en papel"
                    fill
                    sizes="(max-width: 768px) 82vw, 400px"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6">
                    <span className="inline-block rounded-full bg-white border border-black/10 text-black text-xs font-semibold px-3 py-1 mb-3">
                      Antes
                    </span>
                    <h3 className="text-xl font-bold !text-white dark:!text-white">
                      Papeles, cuadernos y cuentas perdidas
                    </h3>
                    <p className="text-sm !text-white mt-1 dark:!text-white">
                      Sin saber cuánto vendiste hoy ni cuánto te deben
                    </p>
                  </div>
                </div>
              </div>

              <div role="listitem" className="lp-card group relative w-[82%] shrink-0 snap-center overflow-hidden rounded-2xl ring-1 ring-brand/20 sm:w-[58%] md:w-auto md:flex-1">
                <div className="relative aspect-4/5 overflow-hidden">
                  <Image
                    src="https://pub-ea40242d92ce470fbb6e43d46f01cefe.r2.dev/images/homepage_2.jpg"
                    alt="Panel de control mostrando ventas y tendencias de la tienda"
                    fill
                    sizes="(max-width: 768px) 82vw, 400px"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6 text-white dark:text-white">
                    <span className="inline-block rounded-full bg-white border border-brand/30 text-brand text-xs font-semibold px-3 py-1 mb-3">
                      Con posib
                    </span>
                    <h3 className="text-xl font-bold !text-white dark:!text-white">
                      Ventas, inventario y fiados en tu celular
                    </h3>
                    <p className="text-sm !text-white mt-1 dark:!text-white">
                      La IA te muestra qué vender más y qué reponer
                    </p>
                  </div>
                </div>
              </div>

              <div
                role="listitem"
                className="lp-card group relative w-[82%] shrink-0 snap-center overflow-hidden rounded-2xl ring-1 ring-brand/20 sm:w-[58%] md:w-auto md:flex-1"
              >
                <div className="relative aspect-[4/5] overflow-hidden">
                  <Image
                    src="/images/homepage_3.jpg"
                    alt="Tendero con su tablet vendiendo en la tienda online sincronizada con el inventario de posib.dev"
                    fill
                    sizes="(max-width: 768px) 82vw, 400px"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6">
                    <span className="inline-block rounded-full bg-white border border-brand/30 text-brand text-xs font-semibold px-3 py-1 mb-3">
                      Tienda online
                    </span>
                    <h3 className="text-xl font-bold !text-white dark:!text-white">
                      Tus clientes piden desde el celular
                    </h3>
                    <p className="text-sm !text-white mt-1 dark:!text-white">
                      Confirmas el pago y el stock se descuenta solo
                    </p>
                  </div>
                </div>
              </div>
            </HorizontalSnapRow>

            <div className="text-center mt-10">
              <Link href="/sign-up">
                <Button
                  size="lg"
                  className="bg-brand hover:bg-brand-hover text-white cursor-pointer shadow-lg shadow-brand/20"
                >
                  Quiero verlo en mi tienda
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </FadeInSection>

      {/* Problemas de la tienda de barrio y cómo los resuelve posib */}
      <FadeInSection>
        <ProblemsSolved />
      </FadeInSection>

      {/* Demos animadas de cada proceso (registrar producto, vender, fiados, etc.) */}
      <FadeInSection>
        <ProcessShowcase />
      </FadeInSection>

      {/* Por qué posib llega a cualquier tienda: sin equipos, fiados, reporte diario y respaldo en nube */}
      <FadeInSection>
        <WhyPosib />
      </FadeInSection>

      {/* Videos */}
      <FadeInSection>
        <section className="lp-section-sep border-t">
          <div className="container mx-auto px-4 py-16 md:py-20">
            <div className="text-center mb-10">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-3">
                Vélo en acción
              </p>
              <h2 className="lp-text text-2xl md:text-3xl font-bold">
                El sistema en 2 minutos
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto">
              <div className="lp-card lp-border rounded-2xl overflow-hidden ring-1">
                <div className="aspect-video">
                  <iframe
                    className="w-full h-full"
                    src="https://www.youtube.com/embed/I6qJtQ1t2rQ"
                    title="Demo: Punto de Venta Rápido"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="p-4">
                  <p className="lp-text font-semibold text-sm">
                    Punto de Venta Rápido
                  </p>
                  <p className="lp-muted text-xs mt-0.5">
                    Escanea, cobra y registra en segundos
                  </p>
                </div>
              </div>
              <div className="lp-card lp-border rounded-2xl overflow-hidden ring-1">
                <div className="aspect-video">
                  <iframe
                    className="w-full h-full"
                    src="https://www.youtube.com/embed/b-yYlIAqopM"
                    title="Demo: Vende un producto"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="p-4">
                  <p className="lp-text font-semibold text-sm">
                    Registra una venta
                  </p>
                  <p className="lp-muted text-xs mt-0.5">
                    Lleva el historial de cada transacción
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </FadeInSection>

      {/* Funcionalidades principales — bento oscuro */}
      <FadeInSection>
        <section className="lp-section-sep border-t">
          <div className="container mx-auto px-4 py-16 md:py-24">
            <div className="text-center mb-12">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-3">
                Todo en uno
              </p>
              <h2 className="lp-text text-2xl sm:text-3xl md:text-4xl font-bold">
                Funcionalidades principales
              </h2>
              <p className="lp-muted mt-3 max-w-lg mx-auto text-sm">
                Todo lo que necesitas para administrar tu tienda de manera
                profesional
              </p>
            </div>

            {/* Bento 2×2 grande + items listados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-5xl mx-auto mb-6">
              {[
                {
                  icon: ShoppingCart,
                  title: "Punto de Venta",
                  desc: "POS rápido con escaneo de código de barras, múltiples métodos de pago y recibos digitales.",
                  accent: true,
                },
                {
                  icon: Package,
                  title: "Control de Inventario",
                  desc: "Stock en tiempo real, alertas de agotamiento y control de vencimientos.",
                  accent: false,
                },
                {
                  icon: BarChart3,
                  title: "Reportes y Ganancias",
                  desc: "Ventas del día, productos más rentables y comparativos por período.",
                  accent: false,
                },
                {
                  icon: Users,
                  title: "Gestión de Clientes",
                  desc: "Historial de compras, cuentas por cobrar (fiados) y puntos de lealtad.",
                  accent: false,
                },
              ].map(({ icon: Icon, title, desc, accent }) => (
                <div
                  key={title}
                  data-slide-in
                  className={`group rounded-2xl p-6 ring-1 transition-all duration-200 hover:ring-brand/40 ${
                    accent ? "bg-brand/10 ring-brand/20" : "lp-card lp-border"
                  }`}
                >
                  <div
                    className={`inline-flex rounded-xl p-2.5 mb-4 ${accent ? "bg-brand/20" : "lp-icon-bg"}`}
                  >
                    <Icon
                      className={`h-5 w-5 ${accent ? "text-brand" : "text-brand"}`}
                    />
                  </div>
                  <h3 className="lp-text font-semibold mb-1.5">{title}</h3>
                  <p className="lp-muted text-sm leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>

            {/* Features secundarias en fila compacta */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-5xl mx-auto">
              {[
                { icon: Gift, label: "Ofertas y descuentos" },
                { icon: Bell, label: "Alertas de stock y vencimientos" },
                { icon: Users, label: "Multi-usuario con roles" },
                { icon: CreditCard, label: "Efectivo, Nequi y crédito" },
                { icon: Smartphone, label: "Celular, tablet y PC" },
                { icon: TrendingUp, label: "Reportes diarios automáticos" },
              ].map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="lp-card lp-border flex items-center gap-3 rounded-xl px-4 py-3 ring-1"
                >
                  <Icon className="h-4 w-4 text-brand shrink-0" />
                  <span className="lp-muted text-sm">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </FadeInSection>

      {/* Tiendas Clientes */}
      <FadeInSection>
        <ClientStores />
      </FadeInSection>

      {/* Reseñas del sistema POS */}
      <FadeInSection>
        <div id="resenas" className="scroll-mt-24">
          <PosReviews />
        </div>
      </FadeInSection>

      {/* Pricing Plans */}
      <FadeInSection>
        <div id="precios" className="scroll-mt-24">
          <PricingPlans />
        </div>
      </FadeInSection>

      {/* Free Migration */}
      {/* <FreeMigration /> */}

      {/* Trust & Social Proof */}
      {/* <TrustBadges /> */}

      {/* Overcome Resistance to Change */}
      <FadeInSection>
        <OvercomeResistance />
      </FadeInSection>

      {/* Video Tutorials */}
      {/* <VideoTutorials /> */}

      {/* FAQ */}
      <FadeInSection>
        <div id="faq" className="scroll-mt-24">
          <FAQ />
        </div>
      </FadeInSection>

      {/* CTA final */}
      <FadeInSection>
        <section className="lp-section-sep border-t">
          <div className="container mx-auto px-4 py-20 md:py-28 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand mb-4">
              Empieza hoy
            </p>
            <h2 className="lp-text text-3xl sm:text-4xl md:text-5xl font-extrabold mb-4 tracking-tight">
              Tu tienda, bajo control
            </h2>
            <p className="lp-muted text-base max-w-md mx-auto mb-10">
              30 días gratis sin tarjeta. Configura en minutos y empieza a
              vender hoy mismo.
            </p>
            <AuthCtas primaryLabel="Crear cuenta gratis" />
            <p className="lp-text mt-6 inline-block rounded-2xl border-2 border-brand px-4 py-2 text-xs font-medium leading-relaxed">
              Sin tarjeta de crédito · Cancela cuando quieras · Soporte en
              español
            </p>
          </div>
        </section>
      </FadeInSection>

      {/* Facturación electrónica oculta por ahora (dic 2026). Para volver a mostrarla, descomenta este bloque.
      Facturación electrónica: contacto directo por WhatsApp
      <FadeInSection>
        <section className="lp-section-sep border-t">
          <div className="container mx-auto px-4 py-10 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-center sm:gap-6">
            <p className="lp-text text-lg font-semibold">
              ¿Necesita facturación electrónica? Escríbeme al WhatsApp.
            </p>
            <a
              className="inline-flex items-center justify-center rounded-md bg-brand px-8 h-11 text-sm font-medium !text-white transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
              href={`https://wa.me/${landingConfig.contact.whatsapp.phoneNumber}?text=${encodeURIComponent(
                  "Hola, necesito facturación electrónica",
                )}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="mr-2 h-5 w-5" aria-hidden="true" />
              Escribir por WhatsApp
            </a>
          </div>
        </section>
      </FadeInSection>
      */}

      {/* Footer */}
      <Footer />

      {/* Chat en Vivo con Tawk.to */}
      {/* <TawkToChat
        propertyId={landingConfig.contact.tawkTo.propertyId}
        widgetId={landingConfig.contact.tawkTo.widgetId}
      /> */}
    </LandingShell>
  );
}
