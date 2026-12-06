'use client';

// Aviso del estado de la prueba gratuita (una vez por sesión del navegador).
// Corto y con el color de marca (bg-brand / text-brand siguen el acento del
// tendero o el de posib): antes tenía degradados fucsia y precios viejos.

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowRight, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { formatCurrency } from '@/lib/utils';
import { getBusinessType } from '@/lib/business-types';

interface TrialUsageModalProps {
  daysUsed: number;
  daysRemaining: number;
  totalDays: number;
  userEmail: string;
}

export function TrialUsageModal({
  daysUsed,
  daysRemaining,
  totalDays,
  userEmail,
}: TrialUsageModalProps) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    // Solo una vez por sesión del navegador
    const sessionKey = `trial-modal-session-${userEmail}`;
    if (sessionStorage.getItem(sessionKey)) return;
    const timer = setTimeout(() => {
      setOpen(true);
      sessionStorage.setItem(sessionKey, 'true');
    }, 3000);
    return () => clearTimeout(timer);
  }, [userEmail]);

  const usagePercentage = Math.min(100, Math.max(0, (daysUsed / totalDays) * 100));
  const planPrice = getBusinessType('abarrotes').price;

  const message =
    daysRemaining <= 3
      ? 'Últimos días de prueba. Suscríbete para seguir vendiendo sin interrupciones.'
      : daysRemaining <= 7
        ? 'Tu prueba está por terminar. Suscríbete antes de perder el acceso.'
        : 'Usa todo el sistema gratis durante la prueba.';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Clock className="h-5 w-5 text-brand" />
            Tu prueba gratuita
          </DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">
              Día {daysUsed} de {totalDays}
            </span>
            <span className="text-gray-600">
              {daysRemaining} {daysRemaining === 1 ? 'día restante' : 'días restantes'}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-light">
            <div
              className="h-full rounded-full bg-brand transition-all duration-500"
              style={{ width: `${usagePercentage}%` }}
            />
          </div>
        </div>

        <p className="text-sm text-gray-700">
          Después, el plan cuesta <strong>{formatCurrency(planPrice)}/mes</strong> con todo incluido.
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>
            Ahora no
          </Button>
          <Button
            className="flex-1 bg-brand text-white hover:bg-brand-hover"
            onClick={() => {
              setOpen(false);
              router.push('/dashboard/subscription');
            }}
          >
            Ver planes
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
