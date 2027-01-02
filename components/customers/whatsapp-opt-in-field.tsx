'use client';

import { MessageCircle } from 'lucide-react';
import { WHATSAPP_AUTO } from '@/lib/whatsapp-auto';

const TEXTS = {
  fiado: {
    title: 'Acepta recordatorios de fiado por WhatsApp',
    help: 'Márcalo solo si el cliente te dijo que sí. Le llegará un mensaje desde tu WhatsApp cuando se acerque o pase la fecha de pago.',
  },
  promo: {
    title: 'Acepta saludos de la tienda por WhatsApp',
    help: 'Márcalo solo si el cliente te dijo que sí. Si deja de venir, le llega un saludo desde tu WhatsApp. Si después pide que no le escriban, quita la marca.',
  },
} as const;

/**
 * Permiso del cliente para recibir mensajes por WhatsApp. Meta y la ley de
 * datos personales exigen que el cliente lo acepte, y un permiso por cada uso:
 * `fiado` (recordatorios de pago) y `promo` (saludos como "te extrañamos").
 * El tendero solo debe marcarlo si el cliente le dijo que sí.
 */
export function WhatsAppOptInField({
  checked,
  onChange,
  id,
  kind = 'fiado',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  kind?: keyof typeof TEXTS;
}) {
  if (!WHATSAPP_AUTO) return null;
  const fieldId = id ?? (kind === 'promo' ? 'whatsapp_promo_opt_in' : 'whatsapp_opt_in');
  const text = TEXTS[kind];
  return (
    <label
      htmlFor={fieldId}
      className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 hover:bg-gray-50"
    >
      <input
        id={fieldId}
        type="checkbox"
        className="mt-1 h-5 w-5 shrink-0 accent-[#25D366]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="space-y-0.5">
        <span className="flex items-start gap-1.5 font-medium">
          <MessageCircle className="mt-1 h-4 w-4 shrink-0 text-[#25D366]" />
          {text.title}
        </span>
        <span className="block text-sm text-gray-500">{text.help}</span>
      </span>
    </label>
  );
}
