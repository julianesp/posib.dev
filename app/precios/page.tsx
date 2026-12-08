import type { Metadata } from "next";
import LandingShell from "@/components/landing/LandingShell";
import NavbarRueda from "@/components/landing/NavbarRueda";
import PricingPlans from "@/components/landing/PricingPlans";
import FAQ from "@/components/landing/FAQ";
import Footer from "@/components/landing/Footer";

export const metadata: Metadata = {
  title: "Precios",
  description:
    "Plan Básico de posib desde $24.900 al mes, con 30 días de prueba gratis y sin tarjeta de crédito. Tienda online opcional.",
  alternates: { canonical: "https://posib.dev/precios" },
};

export default function PreciosPage() {
  return (
    <LandingShell>
      <NavbarRueda />
      <main className="pt-20">
        <PricingPlans />
        <div id="faq" className="scroll-mt-24">
          <FAQ />
        </div>
      </main>
      <Footer />
    </LandingShell>
  );
}
