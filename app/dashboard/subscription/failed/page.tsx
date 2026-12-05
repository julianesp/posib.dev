'use client';

import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { XCircle, RefreshCw } from 'lucide-react';
import { Suspense } from 'react';

function FailedContent() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-50 flex items-center justify-center p-4">
      <Card className="max-w-2xl w-full shadow-xl border-2 border-red-200">
        <CardHeader className="bg-gradient-to-r from-red-500 to-red-600 text-white rounded-t-lg">
          <div className="flex items-center justify-center mb-4">
            <div className="h-20 w-20 bg-white rounded-full flex items-center justify-center">
              <XCircle className="h-12 w-12 text-red-600" />
            </div>
          </div>
          <CardTitle className="text-center text-3xl font-bold">
            Pago Rechazado
          </CardTitle>
          <p className="text-center text-red-100 mt-2">
            No se pudo procesar tu pago
          </p>
        </CardHeader>

        <CardContent className="pt-6">
          {/* Botones de acción */}
          <div className="space-y-3">
            <Button
              onClick={() => router.push('/dashboard/subscription')}
              className="w-full bg-red-600 hover:bg-red-700"
              size="lg"
            >
              <RefreshCw className="mr-2 h-5 w-5" />
              Intentar Nuevamente
            </Button>

            <Button
              onClick={() => router.push('/dashboard')}
              variant="outline"
              className="w-full"
              size="lg"
            >
              Volver al panel de control
            </Button>
          </div>

        </CardContent>
      </Card>
    </div>
  );
}

export default function PaymentFailedPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Cargando...</div>}>
      <FailedContent />
    </Suspense>
  );
}
