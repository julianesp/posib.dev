'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@clerk/nextjs';
import { Check, Palette } from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/config/collapsible-card';
import {
  ACCENTS,
  DEFAULT_ACCENT,
  buildPalette,
  customAccentId,
  findAccent,
  isCustomAccent,
  readStoredAccent,
  setAccent,
  subscribeAccent,
} from '@/lib/accent';
import { getUserProfile, updateUserProfile } from '@/lib/cloudflare-api';
import { cn } from '@/lib/utils';

/**
 * Selector del color del sistema. El cambio se ve al instante en todo el
 * dashboard (claro y oscuro) y se guarda en el perfil de la tienda para que el
 * tendero y su equipo lo vean igual en cualquier dispositivo.
 */

async function saveAccentToProfile(id: string, getToken: Parameters<typeof getUserProfile>[0]) {
  const profile = await getUserProfile(getToken);
  if (!profile?.id) throw new Error('Perfil no disponible');
  await updateUserProfile(profile.id, { ui_accent: id }, getToken);
  return findAccent(id).name;
}

/**
 * Elegir un color: se aplica de inmediato y se guarda en el perfil de la tienda.
 * Lo usan el selector de Configuración y el anuncio de la nueva interfaz.
 */
export function useChooseAccent() {
  const { getToken } = useAuth();
  const current = useSyncExternalStore(subscribeAccent, readStoredAccent, () => DEFAULT_ACCENT);
  const [saving, setSaving] = useState<string | null>(null);

  const choose = async (id: string): Promise<boolean> => {
    if (id === current) return true;
    const previous = current;
    setAccent(id); // se aplica de inmediato en esta pantalla
    setSaving(id);
    try {
      const name = await saveAccentToProfile(id, getToken);
      toast.success(`Color "${name}" guardado para tu tienda`);
      return true;
    } catch (error) {
      console.error('No se pudo guardar el color en el perfil:', error);
      // El color queda aplicado en este dispositivo aunque no se haya podido sincronizar.
      toast.warning('Color aplicado en este dispositivo. No se pudo guardar en tu cuenta.', {
        action: { label: 'Deshacer', onClick: () => setAccent(previous) },
      });
      return false;
    } finally {
      setSaving(null);
    }
  };

  return { current, saving, choose };
}

const PICKER_SAVE_DELAY_MS = 700;

export function AccentConfig() {
  const { getToken } = useAuth();
  const { current, saving, choose } = useChooseAccent();
  const palette = useMemo(() => buildPalette(), []);
  const accent = findAccent(current);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // El selector de color dispara muchos cambios al arrastrar: se ve en vivo y
  // se guarda una sola vez cuando el usuario se detiene.
  const pickLive = (hex: string) => {
    const id = customAccentId(hex);
    setAccent(id);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const name = await saveAccentToProfile(id, getToken);
        toast.success(`Color "${name}" guardado para tu tienda`);
      } catch (error) {
        console.error('No se pudo guardar el color en el perfil:', error);
        toast.warning('Color aplicado en este dispositivo. No se pudo guardar en tu cuenta.');
      }
    }, PICKER_SAVE_DELAY_MS);
  };

  const busy = saving !== null;
  const customSelected = isCustomAccent(current);

  return (
    <Card
      defaultOpen
      summary={
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10"
            style={{ backgroundColor: accent.light.brand }}
            aria-hidden="true"
          />
          {accent.name}
        </span>
      }
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-brand" />
          Color del sistema
        </CardTitle>
        <CardDescription>
          Elige cualquier color: se aplica a botones, menús y realces, de día y de noche.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Paleta completa: 12 tonos × 4 intensidades + neutros */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-gray-600">Paleta completa</p>
            {/* Cualquier otro color */}
            <label
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:border-gray-300',
                'focus-within:ring-2 focus-within:ring-brand/60',
                customSelected ? 'border-gray-900' : 'border-gray-200'
              )}
            >
              <span
                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10"
                style={{
                  background:
                    'conic-gradient(#ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                }}
                aria-hidden="true"
              />
              Otro color…
              <input
                type="color"
                aria-label="Elegir otro color"
                value={customSelected ? accent.light.brand : '#007c80'}
                onChange={(e) => pickLive(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>
          <div role="radiogroup" aria-label="Paleta completa de colores" className="grid grid-cols-12 gap-1">
            {palette.flat().map((hex) => {
              const id = customAccentId(hex);
              const selected = current.toLowerCase() === id;
              return (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Color ${hex}`}
                  title={hex}
                  disabled={busy}
                  onClick={() => choose(id)}
                  className={cn(
                    'relative flex h-6 items-center justify-center rounded text-white transition-transform',
                    'hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-1',
                    selected && 'ring-2 ring-gray-900 ring-offset-1'
                  )}
                  style={{ backgroundColor: hex }}
                >
                  {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Colores principales */}
        <div>
          <p className="mb-1.5 text-xs font-medium text-gray-600">Colores principales</p>
          <div role="radiogroup" aria-label="Colores principales" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {ACCENTS.map((preset) => {
              const selected = preset.id === current;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => choose(preset.id)}
                  disabled={busy}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border bg-white px-2 py-1.5 text-left text-xs font-medium text-gray-800 transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
                    selected ? 'border-gray-900' : 'border-gray-200 hover:border-gray-300'
                  )}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: preset.light.brand }}
                    aria-hidden="true"
                  >
                    {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  <span className="truncate">{saving === preset.id ? 'Guardando…' : preset.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
