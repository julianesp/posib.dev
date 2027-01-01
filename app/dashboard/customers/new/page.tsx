'use client';

import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { createCustomer } from '@/lib/cloudflare-api';
import { toast } from 'sonner';
import { WhatsAppOptInField } from '@/components/customers/whatsapp-opt-in-field';

const customerSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido'),
  // Email y teléfono opcionales: hay clientes que no tienen ni celular.
  email: z.string().trim().email('Email inválido').optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || v.replace(/\D/g, '').length >= 7, 'El teléfono debe tener al menos 7 dígitos')
    .optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  id_number: z.string().optional(),
});

type CustomerFormData = z.infer<typeof customerSchema>;

export default function NewCustomerPage() {
  const { getToken } = useAuth();

  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [whatsappPromoOptIn, setWhatsappPromoOptIn] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerFormData>({
    resolver: zodResolver(customerSchema),
  });

  const onSubmit = async (data: CustomerFormData) => {
    setLoading(true);
    try {
      await createCustomer({
        ...data,
        email: data.email || undefined,
        phone: data.phone || undefined,
        loyalty_points: 0,
        whatsapp_opt_in: whatsappOptIn ? 1 : 0,
        whatsapp_promo_opt_in: whatsappPromoOptIn ? 1 : 0,
      }, getToken);
      toast.success('Cliente creado correctamente');
      router.push('/dashboard/customers');
      router.refresh();
    } catch (error) {
      console.error('Error saving customer:', error);
      toast.error(error instanceof Error ? error.message : 'Error al guardar cliente');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Nuevo Cliente</h1>
        <p className="text-gray-500">Registra un nuevo cliente en el sistema</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Información del Cliente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Nombre Completo *</Label>
                <Input
                  id="name"
                  {...register('name')}
                  placeholder="Nombre del cliente"
                />
                {errors.name && (
                  <p className="text-sm text-red-600">{errors.name.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="id_number">Documento de Identidad</Label>
                <Input
                  id="id_number"
                  {...register('id_number')}
                  placeholder="Número de documento"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email (opcional)</Label>
                <Input
                  id="email"
                  type="email"
                  {...register('email')}
                  placeholder="cliente@ejemplo.com"
                />
                {errors.email && (
                  <p className="text-sm text-red-600">{errors.email.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Teléfono (opcional)</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  {...register('phone')}
                  placeholder="3001234567"
                />
                {errors.phone && (
                  <p className="text-sm text-red-600">{errors.phone.message}</p>
                )}
              </div>
            </div>

            <WhatsAppOptInField checked={whatsappOptIn} onChange={setWhatsappOptIn} />
            <WhatsAppOptInField kind="promo" checked={whatsappPromoOptIn} onChange={setWhatsappPromoOptIn} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="address">Dirección</Label>
                <Input
                  id="address"
                  {...register('address')}
                  placeholder="Dirección del cliente"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="city">Ciudad</Label>
                <Input
                  id="city"
                  {...register('city')}
                  placeholder="Ciudad"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-4">
          <Button type="submit" disabled={loading}>
            {loading ? 'Guardando...' : 'Crear Cliente'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
          >
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
