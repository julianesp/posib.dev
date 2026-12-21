'use client';

import { useEffect, useCallback } from 'react';
import { useAuth } from '@clerk/nextjs';
import { toast } from 'sonner';
import { registerServiceWorker } from '@/lib/register-sw';
import OfflineIndicator from './OfflineIndicator';
import {
  getQueuedSales,
  removeQueuedSale,
  countQueuedSales,
  readCachedCollection,
} from '@/lib/offline-store';
import {
  armarRegistroSincronizado,
  OFFLINE_SYNCED_EVENT,
  type OfflineSyncedDetail,
  type SyncedSaleRecord,
} from '@/lib/offline-sales-report';
import { OfflineSyncedSalesHost } from './OfflineSyncedSalesDialog';
import { createSale, setSelectedTenantId, getSelectedTenantId } from '@/lib/cloudflare-api';
import { buildSyncPayload, runExclusiveSync } from '@/lib/offline-sync';
import type { Sale } from '@/lib/cloudflare-api';

export default function OfflineProvider({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuth();

  // Sube las ventas que se hicieron sin conexión.
  const uploadQueuedSales = useCallback(async () => {
    const queued = await getQueuedSales();
    if (queued.length === 0) return;

    // Nombres de producto de la copia local del catálogo, para las ventas
    // guardadas antes de que se guardara el resumen con nombres.
    const nombresPorId = new Map<string, string>();
    try {
      const catalogo = await readCachedCollection<{ id: string; name: string }>('products');
      for (const p of catalogo) nombresPorId.set(p.id, p.name);
    } catch {
      // sin catálogo local: esas ventas mostrarán «Producto»
    }

    const originalTenant = getSelectedTenantId();
    let synced = 0;
    const subidas: SyncedSaleRecord[] = [];

    for (const sale of queued) {
      try {
        // Restaurar el tenant con el que se generó la venta.
        if (sale.tenantId) setSelectedTenantId(sale.tenantId);
        // La venta ya ocurrió en el mostrador sin internet: se registra con su
        // hora real y aunque el inventario ya no alcance (ver lib/offline-sync).
        await createSale(buildSyncPayload(sale) as Partial<Sale>, getToken);
        await removeQueuedSale(sale.localId);
        subidas.push(armarRegistroSincronizado(sale, nombresPorId));
        synced++;
      } catch (error) {
        console.error('[offline] Error sincronizando venta encolada:', error);
        // Dejamos la venta en cola para reintentar en el próximo evento online.
      }
    }

    // Restaurar el tenant activo original.
    if (originalTenant) setSelectedTenantId(originalTenant);

    if (synced > 0) {
      const pending = await countQueuedSales();
      // Avisa a <OfflineSyncedSalesHost/> para que muestre la lista de lo vendido.
      window.dispatchEvent(
        new CustomEvent<OfflineSyncedDetail>(OFFLINE_SYNCED_EVENT, {
          detail: { records: subidas, pending },
        }),
      );
      toast.success(
        `${synced} venta${synced === 1 ? '' : 's'} sincronizada${synced === 1 ? '' : 's'}`,
        {
          description:
            pending > 0
              ? `Quedan ${pending} pendientes por sincronizar`
              : 'Todas las ventas offline se subieron correctamente',
        },
      );
    }
  }, [getToken]);

  // Una sola ventana a la vez sube la cola (runExclusiveSync) y cada venta lleva
  // su id local, así que un reenvío no la duplica en el servidor.
  const syncQueuedSales = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.onLine) return;
    await runExclusiveSync(uploadQueuedSales);
  }, [uploadQueuedSales]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    registerServiceWorker().catch((error) => {
      console.error('Error al registrar Service Worker:', error);
    });

    // Intentar sincronizar al montar (por si quedaron ventas de una sesión previa).
    syncQueuedSales().catch((error) => {
      console.error('[offline] Error en sincronización inicial:', error);
    });

    const handleOnline = () => {
      syncQueuedSales().catch((error) => {
        console.error('[offline] Error sincronizando al reconectar:', error);
      });
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncQueuedSales]);

  return (
    <>
      {children}
      <OfflineIndicator />
      <OfflineSyncedSalesHost />
    </>
  );
}
