'use client';

import { Volume2 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/config/collapsible-card';
import { Switch } from '@/components/ui/switch';
import {
  SOUNDS_OFF,
  anySoundOn,
  setSaleSounds,
  useSaleSounds,
  type SaleSounds,
} from '@/lib/sale-sounds';

const OPTIONS: { key: keyof SaleSounds; title: string; description: string }[] = [
  {
    key: 'cashVoice',
    title: 'Voz en «¿Con cuánto paga?»',
    description: 'Dice los billetes que tocas y cuánto debes devolver.',
  },
  {
    key: 'speakTotal',
    title: 'Decir el total de la venta',
    description: 'En voz alta, al terminar cada venta.',
  },
  {
    key: 'cameraBeep',
    title: 'Pitido de la cámara',
    description: 'Suena al leer un código de barras con la cámara.',
  },
  {
    key: 'posSounds',
    title: 'Pitidos al agregar productos',
    description: 'Uno si el producto entra a la venta, dos si no se encuentra.',
  },
];

/** Encender o apagar cada audio del punto de venta (lib/sale-sounds.ts). */
export function SaleSoundsConfig() {
  const sounds = useSaleSounds();
  const anyOn = !!sounds && anySoundOn(sounds);

  return (
    <Card summary={sounds ? (anyOn ? 'Con sonido' : 'En silencio') : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Volume2 className="h-5 w-5 text-brand" />
          Voz y sonidos al vender
        </CardTitle>
        <CardDescription>
          Elige qué quieres escuchar en el Punto de Venta. Se guarda solo en este equipo: si vendes
          también desde otro computador o celular, cámbialo allá.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {OPTIONS.map(({ key, title, description }) => (
          <label key={key} className="flex cursor-pointer items-center justify-between gap-4 py-3 first:pt-0">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-gray-900">{title}</span>
              <span className="block text-sm text-gray-600">{description}</span>
            </span>
            <Switch
              checked={!!sounds?.[key]}
              disabled={!sounds}
              onCheckedChange={(on) => setSaleSounds({ [key]: on })}
              aria-label={title}
            />
          </label>
        ))}
        <button
          type="button"
          disabled={!anyOn}
          onClick={() => setSaleSounds(SOUNDS_OFF)}
          className="min-h-[44px] w-full pt-3 text-left text-sm font-medium text-brand disabled:text-gray-400"
        >
          Apagar todos
        </button>
      </CardContent>
    </Card>
  );
}
