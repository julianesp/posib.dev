import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";

/** Marco de las páginas informativas públicas (mismo estilo que /funcionalidades). */
export function InfoPageShell({
  title,
  intro,
  children,
  cta = { href: "/sign-up", label: "Probar gratis 30 días" },
}: {
  title: string;
  intro: string;
  children: ReactNode;
  cta?: { href: string; label: string; external?: boolean } | null;
}) {
  return (
    <div className="min-h-screen bg-linear-to-br from-gray-600 to-gray-200">
      <div className="container mx-auto max-w-4xl px-4 py-16">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-white">{title}</h1>
          <p className="text-base text-white/85">{intro}</p>
        </div>

        {children}

        {cta && (
          <div className="mt-10 text-center">
            <a
              href={cta.href}
              {...(cta.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="inline-flex h-12 items-center justify-center rounded-md bg-brand px-8 font-medium !text-white transition-colors hover:bg-brand-hover"
            >
              {cta.label}
              <ArrowRight className="ml-2 h-4 w-4" />
            </a>
          </div>
        )}

        <nav aria-label="Más de posib" className="mt-12 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          {[
            { href: "/tienda-online", label: "Tienda online" },
            // Oculto por ahora (dic 2026):
            // { href: "/facturacion-electronica", label: "Facturación electrónica" },
            { href: "/precios", label: "Precios" },
            { href: "/funcionalidades", label: "Funcionalidades" },
            { href: "/como-empezar", label: "Cómo empezar" },
            { href: "/sign-in", label: "Entrar" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="text-gray-800 underline-offset-2 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

/** Tarjeta de una característica (ícono, título y texto). */
export function FeatureCard({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex flex-col rounded-2xl border-t-4 border-brand bg-white p-6 shadow-xl ring-1 ring-black/5">
      <div className="mb-3 inline-flex w-fit rounded-full bg-brand-light p-3">
        <Icon className="h-6 w-6 text-brand" />
      </div>
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-gray-600">{text}</p>
    </div>
  );
}
