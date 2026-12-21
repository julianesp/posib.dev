import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { InstallDesktopApp } from "@/components/landing/InstallDesktopApp";

export const metadata = {
  title: "Descargar posib para computador",
  description:
    "Instala posib en tu computador con Windows, Mac o Linux y sigue vendiendo aunque se vaya el internet. Las ventas se suben solas a tu cuenta cuando vuelve la conexión.",
};

const pasos = [
  {
    titulo: "Instala posib",
    texto:
      "Abre esta página en Google Chrome o Microsoft Edge en el computador de la tienda y toca «Instalar posib en este computador». Queda un ícono de posib en el escritorio y en el menú Inicio, y abre en su propia ventana como cualquier programa.",
  },
  {
    titulo: "Entra con tu cuenta",
    texto:
      "Abre posib desde el ícono e inicia sesión con la misma cuenta que usas en el navegador o en el celular. Es el mismo sistema: tus productos, clientes y ventas ya están ahí.",
  },
  {
    titulo: "Prepara el computador para trabajar sin internet",
    texto:
      "Con internet, entra a Vender y toca «Preparar para trabajar sin internet». Así guardas en el computador tus productos, clientes y el punto de venta. La copia se actualiza sola cada vez que abres Vender con internet.",
  },
  {
    titulo: "Vende aunque se vaya el internet",
    texto:
      "Si se cae el internet o se va la luz, abre posib desde el ícono y vende como siempre en efectivo, Nequi, tarjeta o transferencia. Cada venta queda guardada en el computador y descuenta el inventario.",
  },
  {
    titulo: "Las ventas se suben solas",
    texto:
      "Cuando vuelve el internet, posib sube las ventas guardadas a tu cuenta con la hora en que se hicieron, sin repetir ninguna. Si abriste posib sin internet, aparece un botón verde para recargar y subirlas. Desde ese momento las ves también en el navegador y en el celular.",
  },
];

const sinInternet = [
  "Ventas a crédito (fiado)",
  "Abrir o cerrar la caja",
  "Crear o editar productos y clientes",
  "Reportes y análisis de la tienda",
];

export default function DescargarPage() {
  return (
    <div className="min-h-screen bg-linear-to-br from-gray-600 to-gray-200">
      <div className="container mx-auto max-w-3xl px-4 py-16">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <article className="rounded-2xl bg-gray-800 p-6 text-gray-200 shadow-2xl md:p-10">
          <h1 className="mb-2 text-3xl font-bold text-white">
            posib en tu computador
          </h1>
          <p className="mb-8 text-base text-gray-400">
            Instala posib en el computador de tu tienda y sigue vendiendo aunque
            se vaya el internet. Funciona en Windows, Mac y Linux, y no ocupa
            casi espacio.
          </p>

          <div className="mb-10">
            <InstallDesktopApp />
          </div>

          <h2 className="mb-4 text-xl font-semibold text-white">Cómo funciona</h2>
          <ol className="space-y-6">
            {pasos.map((paso, i) => (
              <li key={i} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-base font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-lg font-semibold text-white">{paso.titulo}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-gray-300">{paso.texto}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 rounded-xl bg-gray-700/60 p-5">
            <h2 className="text-lg font-semibold text-white">
              Lo que necesita internet
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-300">
              {sinInternet.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-gray-400">
              La copia guardada sirve hasta 30 días sin conexión. Mientras tengas
              ventas por subir, no borres los datos de navegación de Chrome o Edge
              en ese computador.
            </p>
          </div>
        </article>
      </div>
    </div>
  );
}
