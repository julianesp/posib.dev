"use client";

import { Check, Sparkles, Mail /*, FileCheck2 */ } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
// Se usan en la tarjeta del plan anual con facturación electrónica (comentada).
// import {
//   FE_ANNUAL_PRICE,
//   FE_ANNUAL_MONTHLY_EQUIVALENT,
//   FE_VERIFICATION_NOTICE,
// } from "@/lib/fe-annual-plan";

const cop = (n: number) => "$" + n.toLocaleString("es-CO");

const basePlan = {
  name: "Plan Básico",
  price: "$24.900",
  priceValue: 24900,
  description: "Todo lo que tu negocio necesita, en un solo plan",
  features: [
    "Punto de Venta (POS)",
    "Gestión de inventario completa",
    "Gestión de clientes y proveedores",
    "Reportes y estadísticas básicas",
    "Sistema de créditos y deudores",
    "Ofertas y promociones",
    "Soporte técnico por email",
  ],
};

// Funcionalidades que ANTES eran complementos de pago aparte y ahora vienen
// incluidas sin costo adicional dentro del Plan Básico de $24.900.
const includedFeatures = [
  {
    name: "Análisis con IA",
    icon: Sparkles,
    color: "purple",
    description: "Predicciones y análisis inteligentes",
    features: [
      "Predicciones de ventas automáticas",
      "Análisis de tendencias y patrones",
      "Recomendaciones de inventario inteligentes",
      "Alertas automáticas",
      "Detección de anomalías en ventas",
    ],
  },
  {
    name: "Email Marketing",
    icon: Mail,
    color: "green",
    description: "Automatiza tu comunicación con clientes",
    features: [
      "Reportes diarios por email",
      "Campañas personalizadas",
      "Segmentación de clientes",
      "Analytics de emails enviados",
    ],
  },
];

const getColorClasses = (color: string) => {
  const colors: Record<string, { border: string; bg: string; accent: string }> =
    {
      purple: {
        border: "border-brand/80",
        bg: "bg-brand/10",
        accent: "text-brand",
      },
      blue: {
        border: "border-brand/80",
        bg: "bg-brand/10",
        accent: "text-brand/80",
      },
      green: {
        border: "border-brand/80",
        bg: "bg-brand/10",
        accent: "text-brand",
      },
    };
  return colors[color] || colors.purple;
};

export default function PricingPlans() {
  return (
    <section className="py-16 md:py-20 bg-white/5 backdrop-blur-sm">
      <div className="container mx-auto px-4 ">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            Plan para tu negocio
          </h2>
          <p className="text-lg text-white/80 max-w-2xl mx-auto">
            El plan de la tienda incluye todas las funcionalidades del POS, el
            Análisis con IA y el Email Marketing, sin costos adicionales.
          </p>
        </div>

        {/* Plan Base */}
        <div className="max-w-2xl mx-auto mb-12">
          <Card className="border-4 border-brand shadow-2xl bg-gray-800">
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
              <span className="bg-brand text-white text-sm font-bold px-4 py-1 rounded-full">
                Todo Incluido
              </span>
            </div>

            <CardHeader className="text-center pb-4 pt-8">
              <CardTitle className="text-3xl !text-white">
                {basePlan.name}
              </CardTitle>
              <CardDescription className="!text-white text-lg">
                {basePlan.description}
              </CardDescription>
              <div className="mt-4">
                <span className="text-5xl font-bold !text-white">
                  {basePlan.price}
                </span>
                <span className="!text-white text-lg">/mes</span>
              </div>
            </CardHeader>

            <CardContent>
              <ul className="space-y-3 mb-6">
                {basePlan.features.map((feature, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <Check className="h-5 w-5 text-brand flex-shrink-0 mt-0.5" />
                    <span className="!text-white text-sm">{feature}</span>
                  </li>
                ))}
                <li className="flex items-start gap-2">
                  <Sparkles className="h-5 w-5 text-brand flex-shrink-0 mt-0.5" />
                  <span className="!text-white text-sm">
                    <strong className="!text-white">Análisis con IA</strong>{" "}
                    incluido
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mail className="h-5 w-5 text-brand flex-shrink-0 mt-0.5" />
                  <span className="!text-white text-sm">
                    <strong className="!text-white">Email Marketing</strong>{" "}
                    incluido
                  </span>
                </li>
              </ul>

              <Link href="/sign-up" className="block">
                <Button className="w-full bg-brand text-white hover:bg-brand-hover text-lg py-6 cursor-pointer">
                  Comenzar con Plan Básico
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>

        {/* Facturación electrónica oculta por ahora (dic 2026). Para volver a mostrarla, descomenta este bloque.
        Plan anual con facturación electrónica: un solo pago por 12 meses
        <div className="max-w-2xl mx-auto mb-12">
          <Card className="relative border-2 border-brand shadow-xl bg-gray-800">
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
              <span className="bg-brand text-white text-sm font-bold px-4 py-1 rounded-full whitespace-nowrap">
                Con facturación electrónica
              </span>
            </div>

            <CardHeader className="text-center pb-4 pt-8">
              <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-brand/10 flex items-center justify-center border-2 border-brand/80">
                <FileCheck2 className="h-7 w-7 text-brand" />
              </div>
              <CardTitle className="text-3xl !text-white">
                Plan anual con facturación electrónica
              </CardTitle>
              <CardDescription className="!text-white text-lg">
                Todo el Plan Básico más la facturación electrónica DIAN
              </CardDescription>
              <div className="mt-4">
                <span className="text-5xl font-bold !text-white">
                  {cop(FE_ANNUAL_PRICE)}
                </span>
                <span className="!text-white text-lg">/año</span>
              </div>
              <p className="!text-white/80 text-sm mt-2">
                Un solo pago por los 12 meses (equivale a{" "}
                {cop(FE_ANNUAL_MONTHLY_EQUIVALENT)} al mes).
              </p>
              <p className="!text-white text-sm mt-3 rounded-lg border border-brand/60 bg-brand/10 px-3 py-2">
                {FE_VERIFICATION_NOTICE}
              </p>
            </CardHeader>

            <CardContent>
              <ul className="space-y-3 mb-6">
                {[
                  "Facturación electrónica DIAN desde el POS",
                  "Te acompañamos a habilitarla ante la DIAN",
                  "Todo lo del Plan Básico, con IA y Email Marketing",
                  "Tienda Online a precio especial si la agregas",
                ].map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check className="h-5 w-5 text-brand flex-shrink-0 mt-0.5" />
                    <span className="!text-white text-sm">{feature}</span>
                  </li>
                ))}
              </ul>

              <Link href="/sign-up" className="block">
                <Button className="w-full bg-brand text-white hover:bg-brand-hover text-lg py-6 cursor-pointer">
                  Empezar con el plan anual
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
        */}

        {/* Funcionalidades incluidas (antes eran complementos de pago) */}
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8">
            <h3 className="text-2xl md:text-3xl font-bold text-white mb-3">
              Y además, incluido sin costo adicional
            </h3>
            <p className="text-white/80 text-[20px]">
              Estas funcionalidades ya vienen con tu Plan Básico de $24.900
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {includedFeatures.map((feature) => {
              const colors = getColorClasses(feature.color);
              const Icon = feature.icon;

              return (
                <Card
                  key={feature.name}
                  className="relative border-2 border-brand bg-gray-800 hover:shadow-2xl transition-shadow"
                >
                  <div className="absolute -top-3 right-4">
                    <span className="bg-brand !text-white text-xs font-bold px-3 py-1 rounded-full">
                      Incluido
                    </span>
                  </div>
                  <CardHeader className="text-center pb-3 pt-6">
                    <div
                      className={`w-14 h-14 mx-auto mb-3 rounded-full ${colors.bg} flex items-center justify-center border-2 ${colors.border}`}
                    >
                      <Icon className={`h-7 w-7 ${colors.accent}`} />
                    </div>
                    <CardTitle className="text-xl !text-white mb-2">
                      {feature.name}
                    </CardTitle>
                    <CardDescription className="!text-white text-2xl">
                      {feature.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="pt-0">
                    <ul className="space-y-2 min-h-[140px]">
                      {feature.features.slice(0, 5).map((item, index) => (
                        <li key={index} className="flex items-start gap-2">
                          <Check className="h-4 w-4 text-brand mt-0.5" />
                          <span className="!text-white text-[16px] leading-tight">
                            {item}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="mt-12 text-center">
          <p className="text-white/70 text-sm">
            ✨ <strong>30 días de prueba gratis</strong> con acceso completo a
            todas las funcionalidades. Sin tarjeta de crédito.
          </p>
          <p className="text-white/60 text-xs mt-2">
            Plan Básico mes a mes. Sin cargos ocultos.
          </p>
          {/* Texto con facturación electrónica (oculto por ahora):
          <p className="text-white/60 text-xs mt-2">
            Plan Básico mes a mes, o el año completo de una vez si necesitas
            facturación electrónica. Sin cargos ocultos.
          </p>
          */}
        </div>
      </div>
    </section>
  );
}
