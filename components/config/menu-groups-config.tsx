'use client';

import { useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/config/collapsible-card';
import { Switch } from '@/components/ui/switch';
import { useHiddenMenuGroups, type MenuGroupKey } from '@/lib/menu-groups';
import { useSwipeHintPreference } from '@/lib/swipe-hint';

const GROUPS: { key: MenuGroupKey; title: string; description: string }[] = [
  {
    key: 'online',
    title: 'Vende más',
    description: 'Tienda Online, Pedidos Web y Publicidad.',
  },
  {
    key: 'team',
    title: 'Mis empleados',
    description: 'Autorizaciones y Equipo (invitar cajeros y darles permisos).',
  },
];

/**
 * Elegir qué grupos del menú lateral se ven. Se ocultan también desde la tuerca
 * del propio grupo en el menú. Es solo de presentación: no cambia permisos.
 */
export function MenuGroupsConfig() {
  const { hidden, isLoaded, setGroupHidden } = useHiddenMenuGroups();
  const [saving, setSaving] = useState<MenuGroupKey | 'swipe' | null>(null);
  const swipeHint = useSwipeHintPreference();

  const toggleSwipeHint = async (show: boolean) => {
    setSaving('swipe');
    const ok = await swipeHint.setEnabled(show);
    setSaving(null);
    if (!ok) {
      toast.error('No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.');
    } else {
      toast.success(show ? 'La pista para abrir el menú vuelve a salir' : 'Pista para abrir el menú apagada');
    }
  };

  const toggle = async (key: MenuGroupKey, show: boolean) => {
    setSaving(key);
    const ok = await setGroupHidden(key, !show);
    setSaving(null);
    const title = GROUPS.find((g) => g.key === key)?.title ?? '';
    if (!ok) {
      toast.error('No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.');
    } else {
      toast.success(show ? `«${title}» vuelve a salir en el menú` : `«${title}» oculto del menú`);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PanelLeft className="h-5 w-5 text-brand" />
          Menú lateral
        </CardTitle>
        <CardDescription>
          Elige qué secciones quieres ver en el menú y si se muestra la pista para abrirlo. Solo
          cambia lo que ves: no quita permisos ni borra nada, y se aplica en todos tus dispositivos.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {GROUPS.map(({ key, title, description }) => (
          <label
            key={key}
            className="flex cursor-pointer items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-gray-900">{title}</span>
              <span className="block text-sm text-gray-600">{description}</span>
            </span>
            <Switch
              checked={!hidden.includes(key)}
              disabled={!isLoaded || saving === key}
              onCheckedChange={(show) => toggle(key, show)}
              aria-label={`Mostrar «${title}» en el menú`}
            />
          </label>
        ))}
        <label className="flex cursor-pointer items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-gray-900">Pista para abrir el menú</span>
            <span className="block text-sm text-gray-600">
              En el celular: un asa en el borde izquierdo (tócala o desliza el dedo desde la
              izquierda) y una animación al abrir posib.
            </span>
          </span>
          <Switch
            checked={swipeHint.enabled}
            disabled={!swipeHint.isLoaded || saving === 'swipe'}
            onCheckedChange={toggleSwipeHint}
            aria-label="Mostrar la pista para abrir el menú"
          />
        </label>
      </CardContent>
    </Card>
  );
}
