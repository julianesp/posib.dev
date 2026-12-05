import Link from "next/link";

/**
 * Botón flotante de soporte por WhatsApp (Configuración, Suscripción). Va abajo
 * a la IZQUIERDA del contenido, junto al menú (--sidebar-w lo publica el menú
 * lateral), porque abajo a la derecha está el acceso a la tienda
 * (StoreQuickAccess) y lo tapaba.
 *
 * Pequeño y pegado a la esquina para no tapar contenido, con el color del
 * tendero (bg-brand sigue el acento elegido; si no eligió, el de posib).
 */
export function SupportWhatsAppButton({ message }: { message: string }) {
  return (
    <Link
      href={`https://wa.me/573174503604?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-2 z-50 flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white shadow-md transition-transform hover:scale-105 hover:bg-brand-hover md:left-[calc(var(--sidebar-w,16rem)+0.5rem)]"
      aria-label="Contactar a soporte por WhatsApp"
      title="Soporte por WhatsApp"
    >
      {/* Logo de WhatsApp (trazo simple, toma el color del texto) */}
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
        <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.42 9.42 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.68c0 5.2-4.24 9.43-9.45 9.43m8.04-17.47A11.3 11.3 0 0 0 12.05.7C5.78.7.68 5.8.68 12.07c0 2 .52 3.96 1.52 5.68L.58 23.65l6.04-1.58a11.33 11.33 0 0 0 5.43 1.38h.01c6.26 0 11.37-5.1 11.37-11.37 0-3.04-1.18-5.89-3.33-8.04" />
      </svg>
    </Link>
  );
}
