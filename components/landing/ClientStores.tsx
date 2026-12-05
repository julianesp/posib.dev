"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Store, MapPin } from "lucide-react";
import { getVisibleLandingStores } from "@/lib/landing-stores";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_CLOUDFLARE_API_URL ||
  "https://tienda-pos-api.julii1295.workers.dev";

/** Tienda que pidió salir desde Configuración y el superadmin aprobó. */
interface PublishedStore {
  id: string;
  name: string;
  location: string | null;
  image: string | null;
}

export default function ClientStores() {
  // Las de lib/landing-stores.ts salen siempre (se pintan de una vez); las
  // aprobadas desde el panel llegan del Worker y se agregan después.
  const stores = getVisibleLandingStores();
  const [published, setPublished] = useState<PublishedStore[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/stats/landing-stores`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.stores) return;
        const known = new Set(stores.map((s) => s.name.trim().toLowerCase()));
        setPublished(
          (data.stores as PublishedStore[]).filter(
            (s) => s.name && !known.has(s.name.trim().toLowerCase()),
          ),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si no hay tiendas visibles, no renderizamos la sección.
  if (stores.length === 0 && published.length === 0) {
    return null;
  }

  return (
    <section className="py-16 md:py-20 bg-linear-to-br from-gray-800 to-gray-900">
      <div className="container mx-auto px-4">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold !text-white mb-4">
            Tiendas que ya confían en posib.dev
          </h2>
          <p className="text-lg !text-white max-w-2xl mx-auto">
            Negocios reales en Colombia que ya venden con nuestro sistema POS.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-6 md:gap-8 max-w-5xl mx-auto">
          {stores.map((store) => {
            const card = (
              <>
                <div className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-gray-700/50 border border-gray-600 shadow-lg flex items-center justify-center">
                  {store.image ? (
                    <Image
                      src={store.image}
                      alt={store.name}
                      fill
                      sizes="(max-width: 640px) 160px, 192px"
                      className="object-cover"
                    />
                  ) : (
                    <Store className="h-16 w-16 !text-white" />
                  )}
                </div>
                <p className="mt-4 !text-white font-semibold text-base sm:text-lg">
                  {store.name}
                </p>
                <p className="mt-1 flex items-center justify-center gap-1 text-sm !text-white">
                  <MapPin className="h-4 w-4 shrink-0" />
                  {store.location}
                </p>
              </>
            );

            // La tarjeta enlaza al perfil solo si el perfil público está habilitado.
            return store.profileEnabled ? (
              <Link
                key={store.slug}
                href={`/tienda/${store.slug}`}
                className="flex flex-col items-center text-center w-40 sm:w-48 transition-transform hover:scale-[1.03]"
              >
                {card}
              </Link>
            ) : (
              <div
                key={store.slug}
                className="flex flex-col items-center text-center w-40 sm:w-48"
              >
                {card}
              </div>
            );
          })}
          {published.map((store) => (
            <div key={store.id} className="flex flex-col items-center text-center w-40 sm:w-48">
              <div className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-gray-700/50 border border-gray-600 shadow-lg flex items-center justify-center">
                {store.image ? (
                  // Foto subida por el tendero (Cloudinary u otro https): <img> para no depender de remotePatterns.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={store.image} alt={store.name} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <Store className="h-16 w-16 !text-white" />
                )}
              </div>
              <p className="mt-4 !text-white font-semibold text-base sm:text-lg">{store.name}</p>
              {store.location && (
                <p className="mt-1 flex items-center justify-center gap-1 text-sm !text-white">
                  <MapPin className="h-4 w-4 shrink-0" />
                  {store.location}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
