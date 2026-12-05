'use client';

// Superadmin: tiendas que pidieron salir en la página de inicio de posib.dev
// (Configuración → "Mostrar mi tienda en posib.dev"). Llega aviso por Telegram
// con cada solicitud. Las de lib/landing-stores.ts salen siempre (aparte).

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { Check, Globe, Loader2, Store, X } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  getLandingListingsAdmin,
  reviewLandingListing,
  type LandingListing,
} from '@/lib/cloudflare-api';

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Por aprobar', className: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Publicada', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rechazada', className: 'bg-red-100 text-red-800' },
};

export default function LandingListingsAdminPage() {
  const { getToken } = useAuth();
  const [items, setItems] = useState<LandingListing[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () =>
    getLandingListingsAdmin(getToken)
      .then(setItems)
      .catch((error) => {
        setItems([]);
        toast.error(error instanceof Error ? error.message : 'No se pudo cargar');
      });

  useEffect(() => {
    let cancelled = false;
    getLandingListingsAdmin(getToken)
      .then((data) => !cancelled && setItems(data))
      .catch((error) => {
        if (cancelled) return;
        setItems([]);
        toast.error(error instanceof Error ? error.message : 'No se pudo cargar');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const review = async (item: LandingListing, action: 'approve' | 'reject') => {
    setBusy(item.id);
    try {
      await reviewLandingListing(item.id, action, getToken);
      toast.success(action === 'approve' ? `${item.store_name} ya sale en la página de inicio` : 'Solicitud rechazada');
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Globe className="h-6 w-6 text-brand" /> Tiendas en la página de inicio
        </h1>
        <p className="text-sm text-gray-600">
          Tiendas que pidieron aparecer en &ldquo;Tiendas que ya confían en posib.dev&rdquo;. Solo salen las
          aprobadas y con suscripción vigente. Las escritas en <code>lib/landing-stores.ts</code> salen siempre.
        </p>
      </div>

      {!items ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-gray-600">
            Todavía ninguna tienda lo ha pedido. Te llegará un aviso por Telegram cuando pase.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const st = item.status ? STATUS[item.status] : null;
            return (
              <Card key={item.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between gap-2">
                    <span className="truncate">{item.store_name}</span>
                    {st && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>}
                  </CardTitle>
                  <CardDescription className="truncate">
                    {item.location || 'Sin municipio'}
                    {item.email ? ` · ${item.email}` : ''}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-gray-800 flex items-center justify-center">
                    {item.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image_url} alt={item.store_name} className="h-full w-full object-cover" />
                    ) : (
                      <Store className="h-14 w-14 text-white" />
                    )}
                  </div>
                  {item.requested_at && (
                    <p className="text-xs text-gray-500">
                      Pedida el{' '}
                      {new Date(item.requested_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                  )}
                  <div className="flex gap-2">
                    {item.status !== 'approved' && (
                      <Button
                        size="sm"
                        className="flex-1 bg-brand hover:bg-brand-hover"
                        disabled={busy === item.id}
                        onClick={() => review(item, 'approve')}
                      >
                        <Check className="mr-1 h-4 w-4" /> Aprobar
                      </Button>
                    )}
                    {item.status !== 'rejected' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        disabled={busy === item.id}
                        onClick={() => review(item, 'reject')}
                      >
                        <X className="mr-1 h-4 w-4" /> {item.status === 'approved' ? 'Quitar' : 'Rechazar'}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
