'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, WifiOff } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';
import {
  etiquetaMetodoPago,
  OFFLINE_SYNCED_EVENT,
  resumirVentasSincronizadas,
  type OfflineSyncedDetail,
  type SyncedSaleRecord,
} from '@/lib/offline-sales-report';

function hora(ms: number): string {
  return new Date(ms).toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface Props {
  /** Ventas que se acaban de subir. Si está vacío, el cuadro no se muestra. */
  records: SyncedSaleRecord[];
  /** Ventas que siguen sin subir (por si alguna falló). */
  pending: number;
  onClose: () => void;
}

/**
 * Se abre cuando vuelve el internet y las ventas hechas sin conexión en este
 * equipo (celular o computador) terminan de subirse a posib. Muestra cada venta
 * con sus productos para que el tendero revise que quedó todo.
 */
export default function OfflineSyncedSalesDialog({ records, pending, onClose }: Props) {
  const resumen = resumirVentasSincronizadas(records);

  return (
    <Dialog open={records.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-hidden p-0">
        <div className="flex max-h-[85vh] flex-col">
          <DialogHeader className="space-y-2 p-5 pb-3 text-left">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <DialogTitle className="text-lg">Volvió el internet</DialogTitle>
            </div>
            <DialogDescription>
              Se subieron {resumen.sales} venta{resumen.sales === 1 ? '' : 's'} que
              hiciste sin conexión en este equipo: {resumen.units} unidad
              {resumen.units === 1 ? '' : 'es'} por{' '}
              <strong>{formatCurrency(resumen.total)}</strong>.
            </DialogDescription>
          </DialogHeader>

          <ul className="flex-1 space-y-3 overflow-y-auto px-5 pb-2">
            {records.map((venta) => (
              <li key={venta.localId} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="flex items-center gap-1">
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    {hora(venta.createdAt)} · {etiquetaMetodoPago(venta.paymentMethod)}
                  </span>
                  <strong className="text-sm text-slate-900">
                    {formatCurrency(venta.total)}
                  </strong>
                </div>
                <ul className="divide-y divide-slate-100">
                  {venta.items.map((item, i) => (
                    <li
                      key={`${venta.localId}-${i}`}
                      className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate text-slate-900">
                        {item.quantity} × {item.name}
                      </span>
                      <span className="shrink-0 text-slate-700">
                        {formatCurrency(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>

          {pending > 0 && (
            <p className="mx-5 mb-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {pending === 1
                ? '1 venta más no se pudo subir todavía.'
                : `${pending} ventas más no se pudieron subir todavía.`}{' '}
              Se reintentará sola.
            </p>
          )}

          <DialogFooter className="p-5 pt-3">
            <Button onClick={onClose} className="w-full">
              Listo
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Escucha el aviso de «ventas offline subidas» y abre el cuadro con la lista.
 * Si llegan dos avisos seguidos, junta las ventas de ambos.
 */
export function OfflineSyncedSalesHost() {
  const [records, setRecords] = useState<SyncedSaleRecord[]>([]);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent<OfflineSyncedDetail>).detail;
      if (!detail || detail.records.length === 0) return;
      setRecords((previas) => [...previas, ...detail.records]);
      setPending(detail.pending);
    };
    window.addEventListener(OFFLINE_SYNCED_EVENT, onSynced);
    return () => window.removeEventListener(OFFLINE_SYNCED_EVENT, onSynced);
  }, []);

  return (
    <OfflineSyncedSalesDialog
      records={records}
      pending={pending}
      onClose={() => setRecords([])}
    />
  );
}
