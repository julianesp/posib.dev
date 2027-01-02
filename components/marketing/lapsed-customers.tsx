'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { WHATSAPP_AUTO } from '@/lib/whatsapp-auto';
import { useAuth } from '@clerk/nextjs';
import { BellRing, ChevronDown, MessageCircle, Pencil, UserRoundCheck } from 'lucide-react';
import { getWhatsAppComebackRecent, type Customer, type Product, type Sale } from '@/lib/cloudflare-api';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import {
  buildComebackMessage,
  DEFAULT_COMEBACK_TEMPLATE,
  findLapsedCustomers,
  formatCOP,
} from '@/lib/marketing-helpers';

const TEMPLATE_KEY = 'posib-comeback-template';
const CONTACTED_KEY = 'posib-comeback-contacted';
/** Tras escribirle, el cliente baja al final de la lista durante estos días. */
const CONTACTED_DAYS = 14;
const DAY_MS = 86400000;

interface Props {
  customers: Customer[];
  sales: Sale[];
  products: Product[];
  storeName: string;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** 'YYYY-MM-DD' → '5 dic'. */
function formatDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : day;
}

function readContacted(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(CONTACTED_KEY) || '{}');
  } catch {
    return {};
  }
}

export function LapsedCustomers({ customers, sales, products, storeName }: Props) {
  // Este componente solo se monta en el navegador (la página espera los datos),
  // así que se puede leer localStorage al iniciar el estado.
  const [template, setTemplate] = useState(() => {
    try {
      return localStorage.getItem(TEMPLATE_KEY) || DEFAULT_COMEBACK_TEMPLATE;
    } catch {
      return DEFAULT_COMEBACK_TEMPLATE;
    }
  });
  const [editing, setEditing] = useState(false);
  const [contacted, setContacted] = useState<Record<string, number>>(readContacted);
  const [now] = useState(() => Date.now());
  const { getToken } = useAuth();
  // Saludos automáticos que posib ya envió desde el WhatsApp de la tienda
  // (solo el dueño los puede leer; a un empleado simplemente no le salen).
  const [autoSent, setAutoSent] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let alive = true;
    getWhatsAppComebackRecent(getToken)
      .then((rows) => {
        if (!alive) return;
        const map = new Map<string, string>();
        for (const r of rows) if (r.status === 'sent' && !map.has(r.customer_id)) map.set(r.customer_id, r.sent_on);
        setAutoSent(map);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [getToken]);

  const saveTemplate = (value: string) => {
    setTemplate(value);
    try {
      localStorage.setItem(TEMPLATE_KEY, value);
    } catch {
      /* sin localStorage */
    }
  };

  const productNames = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);

  const lapsed = useMemo(() => findLapsedCustomers(customers, sales), [customers, sales]);

  const isRecentlyContacted = (id: string) => !!contacted[id] && now - contacted[id] < CONTACTED_DAYS * DAY_MS;
  const pending = lapsed.filter((l) => !isRecentlyContacted(l.customer.id));
  const done = lapsed.filter((l) => isRecentlyContacted(l.customer.id));

  const markContacted = (id: string) => {
    const at = new Date().getTime();
    const next = { ...readContacted(), [id]: at };
    // Limpiar marcas viejas para no crecer sin fin
    for (const [k, t] of Object.entries(next)) if (at - t > 90 * DAY_MS) delete next[k];
    setContacted(next);
    try {
      localStorage.setItem(CONTACTED_KEY, JSON.stringify(next));
    } catch {
      /* sin localStorage */
    }
  };

  const preview = buildComebackMessage(template, {
    customerName: 'María Pérez',
    storeName,
    favoriteProduct: 'pan',
  });

  const renderRow = (l: (typeof lapsed)[number], wasContacted: boolean) => {
    const c = l.customer;
    const favorite = l.favoriteProductId ? productNames.get(l.favoriteProductId) : null;
    const message = buildComebackMessage(template, { customerName: c.name, storeName, favoriteProduct: favorite });
    const href = c.phone ? buildWhatsAppLink(c.phone, message) : null;
    const days = Math.floor((now - (contacted[c.id] ?? now)) / DAY_MS);

    return (
      <li key={c.id} className={`flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between ${wasContacted ? 'opacity-60' : ''}`}>
        <div className="min-w-0">
          <p className="truncate font-medium">{c.name}</p>
          <p className="text-sm text-gray-500">
            No viene hace <b className="text-gray-700">{l.daysSince} días</b> · venía cada {l.avgGapDays === 1 ? 'día' : `${l.avgGapDays} días`} · {l.visits} visitas · {formatCOP(l.totalSpent)}
          </p>
          {favorite && <p className="text-xs text-gray-500">Suele llevar: {favorite}</p>}
          {wasContacted && (
            <p className="text-xs text-gray-500">
              Le escribiste {days === 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`}
            </p>
          )}
          {autoSent.has(c.id) && (
            <p className="flex items-center gap-1 text-xs text-brand">
              <BellRing className="h-3 w-3" /> posib le envió el saludo automático el {formatDay(autoSent.get(c.id)!)}
            </p>
          )}
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => markContacted(c.id)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
          >
            <MessageCircle className="h-4 w-4" />
            {wasContacted ? 'Escribir otra vez' : 'Escribir por WhatsApp'}
          </a>
        ) : (
          <Link
            href={`/dashboard/customers/${c.id}`}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
          >
            <Pencil className="h-4 w-4" /> Sin celular: agregarlo
          </Link>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-600">
        Clientes que compraban seguido y dejaron de venir. Un saludo a tiempo los trae de vuelta: es la venta más
        barata que hay. Solo aparecen los clientes registrados en las ventas.
      </p>
      {WHATSAPP_AUTO && (
        <p className="text-sm text-gray-600">
          ¿Quieres que el saludo salga solo? Enciéndelo en{' '}
          <Link href="/dashboard/config" className="font-medium text-brand underline">
            Configuración, WhatsApp de la tienda
          </Link>
          .
        </p>
      )}

      <div className="rounded-lg border border-gray-200">
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium"
        >
          Cambiar el mensaje
          <ChevronDown className={`h-4 w-4 transition-transform ${editing ? 'rotate-180' : ''}`} />
        </button>
        {editing && (
          <div className="space-y-2 border-t border-gray-200 p-4">
            <textarea
              value={template}
              onChange={(e) => saveTemplate(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-200 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <p className="text-xs text-gray-500">
              <code>{'{nombre}'}</code> = nombre del cliente, <code>{'{tienda}'}</code> = tu tienda,{' '}
              <code>{'{producto}'}</code> = lo que más compra. Lo que va entre [corchetes] solo sale si se sabe el
              producto.
            </p>
            <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">Así se ve: {preview}</p>
            {template !== DEFAULT_COMEBACK_TEMPLATE && (
              <button type="button" onClick={() => saveTemplate(DEFAULT_COMEBACK_TEMPLATE)} className="text-xs text-brand underline">
                Volver al mensaje original
              </button>
            )}
          </div>
        )}
      </div>

      {lapsed.length === 0 ? (
        <div className="py-10 text-center text-gray-500">
          <UserRoundCheck className="mx-auto mb-3 h-10 w-10 opacity-50" />
          <p>Por ahora tus clientes habituales siguen viniendo. 🎉</p>
          <p className="mt-1 text-sm">Para que esto funcione, elige al cliente en el punto de venta cuando le vendas.</p>
        </div>
      ) : (
        <>
          <h2 className="font-semibold">
            {pending.length === 0 ? 'Ya les escribiste a todos 👏' : `${pending.length} por saludar`}
          </h2>
          {pending.length > 0 && <ul className="divide-y divide-gray-100">{pending.map((l) => renderRow(l, false))}</ul>}
          {done.length > 0 && (
            <details className="rounded-lg border border-gray-200 px-4">
              <summary className="cursor-pointer py-3 text-sm font-medium">Ya les escribiste ({done.length})</summary>
              <ul className="divide-y divide-gray-100">{done.map((l) => renderRow(l, true))}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
