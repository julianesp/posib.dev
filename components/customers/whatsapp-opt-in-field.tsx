'use client';

import { MessageCircle } from 'lucide-react';

/**
 * Permiso del cliente para recibir recordatorios de fiado por WhatsApp.
 * Meta y la ley de datos personales exigen que el cliente lo acepte: el
 * tendero solo debe marcarlo si el cliente le dijo que sí.
 */
export function WhatsAppOptInField({
  checked,
  onChange,
  id = 'whatsapp_opt_in',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-gray-50"
    >
      <input
        id={id}
        type="checkbox"
        className="mt-1 h-5 w-5 shrink-0 accent-[#25D366]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="space-y-0.5">
        <span className="flex items-center gap-1.5 font-medium">
          <MessageCircle className="h-4 w-4 text-[#25D366]" />
          Acepta recordatorios de fiado por WhatsApp
        </span>
        <span className="block text-sm text-gray-500">
          Márcalo solo si el cliente te dijo que sí. Le llegará un mensaje desde tu
          WhatsApp cuando se acerque o pase la fecha de pago.
        </span>
      </span>
    </label>
  );
}
