import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { InstallDesktopApp } from "@/components/landing/InstallDesktopApp";

export const metadata = {
  title: "Descargar posib para computador",
  description:
    "Instala posib.dev en tu computador y sigue vendiendo aunque se vaya el internet.",
};

export default function DescargarPage() {
  return (
    <div className="min-h-screen bg-linear-to-br from-gray-600 to-gray-200">
      <div className="container mx-auto max-w-2xl px-4 py-16">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <article className="rounded-2xl bg-gray-800 px-6 py-12 text-center shadow-2xl md:px-10 md:py-16">
          <h1 className="mb-8 text-3xl font-bold text-white md:text-4xl">
            Instala posib.dev en tu computador
          </h1>
          <InstallDesktopApp />
        </article>
      </div>
    </div>
  );
}
