import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface BackLinkProps {
  href: string;
  /** Texto para lectores de pantalla y para el globo al pasar el mouse. */
  label?: string;
  className?: string;
}

/**
 * Botón "Volver" circular y pequeño (solo la flecha) para la cabecera de las
 * páginas del panel. Ocupa poco al lado del título, así el texto usa casi todo
 * el ancho en el celular. El círculo mide 44 px en el celular (tamaño cómodo
 * para el dedo) y 40 px en el computador.
 */
export function BackLink({ href, label = "Volver", className }: BackLinkProps) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-brand/60 bg-white text-brand shadow-sm transition-colors",
        "hover:border-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
        "sm:h-10 sm:w-10",
        className,
      )}
    >
      <ArrowLeft className="h-5 w-5" aria-hidden="true" />
    </Link>
  );
}
