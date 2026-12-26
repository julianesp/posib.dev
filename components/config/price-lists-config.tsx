'use client';

/**
 * Configuración → "Listas de precios".
 *
 * Lista 1 = precio de venta del local. Lista 2 = por fuera y tienda online:
 * el precio de venta + el % que se pone aquí (o el precio de Lista 2 propio de
 * cada producto). En Punto de venta se elige con cuál lista se vende.
 *
 * Solo aparece cuando la base tiene la migración 049 (el perfil trae
 * store_online_markup); antes no se muestra para no guardar un campo que la
 * API todavía no conoce.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { ListOrdered, Loader2 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/config/collapsible-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getUserProfile, updateUserProfile, type UserProfile } from '@/lib/cloudflare-api';
import { formatCurrency } from '@/lib/utils';
import { MAX_ONLINE_MARKUP, normalizeOnlineMarkup, onlinePrice } from '@/lib/online-price';
import { priceListsEnabled } from '@/lib/price-lists';
import { toast } from 'sonner';

const EXAMPLE_PRICES = [2500, 10000];

const formatPercent = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })}%`;

interface PriceListsFieldsProps {
  value: string;
  onChange: (value: string) => void;
}

/** Campo del % y ejemplo de precios (también lo usan las pruebas y los pantallazos). */
export function PriceListsFields({ value, onChange }: PriceListsFieldsProps) {
  const markup = normalizeOnlineMarkup(value);
  const tooHigh = Number(value) > MAX_ONLINE_MARKUP;

  return (
    <div className="space-y-4">
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-lg border bg-white p-3">
          <p className="font-semibold text-gray-900">Lista 1 · Local</p>
          <p className="text-xs text-gray-500">El precio de venta de cada producto. Es la que usa la caja siempre que no elijas otra.</p>
        </div>
        <div className="rounded-lg border border-brand/40 bg-white p-3">
          <p className="font-semibold text-gray-900">Lista 2 · Por fuera</p>
          <p className="text-xs text-gray-500">Para ventas por fuera del local y la tienda online. La eliges en Punto de venta.</p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="priceList2Markup">Lista 2: aumento sobre el precio de venta (%)</Label>
        <div className="flex items-center gap-2">
          <Input
            id="priceList2Markup"
            type="number"
            inputMode="decimal"
            min="0"
            max={MAX_ONLINE_MARKUP}
            step="any"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="0"
            className="max-w-[8rem]"
            aria-describedby="priceList2Help"
          />
          <span className="text-lg font-semibold text-gray-500" aria-hidden>
            %
          </span>
        </div>
        <p id="priceList2Help" className="text-xs text-gray-500">
          En 0, la Lista 2 cuesta lo mismo que la Lista 1. El precio con aumento se redondea a los $100.
        </p>
        {tooHigh && (
          <p className="text-xs text-amber-700" role="status">
            El aumento máximo es {MAX_ONLINE_MARKUP}%. Se guardará {MAX_ONLINE_MARKUP}%.
          </p>
        )}
      </div>

      <div className="rounded-lg bg-gray-50 p-3" data-testid="price-lists-example">
        <p className="mb-2 text-xs font-medium text-gray-600">Así quedan los precios:</p>
        <ul className="space-y-1 text-sm">
          {EXAMPLE_PRICES.map((price) => (
            <li key={price} className="flex flex-wrap justify-between gap-x-3">
              <span className="text-gray-600">Lista 1 {formatCurrency(price)}</span>
              <span className="font-semibold text-gray-900">Lista 2 {formatCurrency(onlinePrice(price, markup))}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-gray-500">
        ¿Un producto necesita otro precio en la Lista 2? Ábrelo en Productos y escríbelo en &quot;Lista 2: por fuera y tienda online&quot;.
      </p>
    </div>
  );
}

export function PriceListsConfig() {
  const { getToken } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getUserProfile(getToken)
      .then((data) => {
        setProfile(data);
        const markup = normalizeOnlineMarkup(data?.store_online_markup);
        setSaved(markup);
        setValue(markup ? String(markup) : '');
      })
      .catch(() => {
        /* sin perfil (miembro del equipo o sin internet): la tarjeta no aparece */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!profile || !priceListsEnabled(profile)) return null;

  const markup = normalizeOnlineMarkup(value);
  const dirty = markup !== saved;

  const save = async () => {
    setSaving(true);
    try {
      await updateUserProfile(profile.id, { store_online_markup: markup }, getToken);
      setSaved(markup);
      setValue(markup ? String(markup) : '');
      toast.success('Lista 2 guardada');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar la Lista 2');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card summary={saved > 0 ? `Lista 2: +${formatPercent(saved)}` : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListOrdered className="h-5 w-5" />
          Listas de precios
        </CardTitle>
        <CardDescription>Un precio para el local y otro para lo que vendes por fuera y en la tienda online.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pb-4">
        <PriceListsFields value={value} onChange={setValue} />
        <Button onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Guardar Lista 2
        </Button>
      </CardContent>
    </Card>
  );
}
