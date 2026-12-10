'use client';

// La ruta NO se llama /publicidad: los bloqueadores de anuncios (uBlock, Brave…)
// bloquean cualquier URL con "publicidad" y la página no carga.

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { Megaphone, UserRoundSearch } from 'lucide-react';
import { toast } from 'sonner';
import {
  getCategories,
  getCustomers,
  getOffers,
  getProducts,
  getSales,
  getUserProfile,
  type Category,
  type Customer,
  type Offer,
  type Product,
  type Sale,
  type UserProfile,
} from '@/lib/cloudflare-api';
import { hasStoreAccess } from '@/lib/cloudflare-subscription-helpers';
import type { UserProfile as AppUserProfile } from '@/lib/types';
import { AdMaker } from '@/components/marketing/product-post-maker';
import { LapsedCustomers } from '@/components/marketing/lapsed-customers';

type Tab = 'anuncios' | 'clientes';

export default function VenderMasPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<Tab>('anuncios');
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [prof, prods, offs, custs, sls, cats] = await Promise.all([
          getUserProfile(getToken),
          getProducts(getToken),
          // Sin ofertas el anuncio igual funciona con precio normal
          getOffers(getToken).catch(() => [] as Offer[]),
          getCustomers(getToken),
          getSales(getToken),
          // Solo para el filtro por letra: si falla, se muestra sin filtro
          getCategories(getToken).catch(() => [] as Category[]),
        ]);
        if (cancelled) return;
        setProfile(prof);
        setProducts(prods);
        setOffers(Array.isArray(offs) ? offs : []);
        setCustomers(custs);
        setSales(sls);
        setCategories(Array.isArray(cats) ? cats : []);
        // Enlace directo a la pestaña de clientes (p. ej. desde un aviso)
        if (window.location.hash === '#clientes') setTab('clientes');
      } catch (error) {
        console.error('Error cargando publicidad:', error);
        if (!cancelled) toast.error('No se pudieron cargar los datos. Intenta de nuevo.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    history.replaceState(null, '', next === 'clientes' ? '#clientes' : location.pathname);
  };

  const storeName = profile?.store_name?.trim() || profile?.full_name?.trim() || 'Mi tienda';
  const storeUrl =
    profile && profile.store_slug && profile.store_enabled && hasStoreAccess(profile as unknown as AppUserProfile)
      ? `https://posib.dev/store/${profile.store_slug}`
      : null;
  const contactPhone = profile?.store_whatsapp || profile?.store_phone || profile?.phone || null;

  const tabs: { id: Tab; label: string; icon: typeof Megaphone }[] = [
    { id: 'anuncios', label: 'Anunciar productos', icon: Megaphone },
    { id: 'clientes', label: 'Clientes que no han vuelto', icon: UserRoundSearch },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold md:text-3xl">Publicidad</h1>
        <p className="text-sm text-gray-500 md:text-base">
          Haz que más gente sepa de tu tienda y que tus clientes vuelvan.
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-gray-200" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => changeTab(id)}
            className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${
              tab === id ? 'border-brand text-brand' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-10 text-center text-gray-500">Cargando…</p>
      ) : tab === 'anuncios' ? (
        <AdMaker
          products={products}
          categories={categories}
          offers={offers}
          storeName={storeName}
          accentId={profile?.ui_accent}
          storeUrl={storeUrl}
          contactPhone={contactPhone}
        />
      ) : (
        <LapsedCustomers customers={customers} sales={sales} products={products} storeName={storeName} />
      )}
    </div>
  );
}
