"use client";

/**
 * Botón redondo de Nequi en el carrito del POS.
 *
 * Aparece junto al total apenas se pasa el primer producto por el lector, sin
 * tapar el listado. Al tocarlo se abre el QR de pagos del tendero en grande
 * con el monto y el botón para confirmar el pago.
 *
 * Usa el morado característico de Nequi (no el color del tendero) para que el
 * cajero y el cliente lo reconozcan de una.
 */
export const NEQUI_PURPLE = "#200020";
export const NEQUI_PINK = "#DA0081";

export function NequiQrButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Cobrar con Nequi: mostrar el QR al cliente"
      title="Cobrar con Nequi"
      style={{ backgroundColor: NEQUI_PURPLE, borderColor: NEQUI_PINK }}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-lg font-extrabold leading-none text-white shadow-md transition-transform hover:scale-105 active:scale-95 cursor-pointer"
    >
      N
    </button>
  );
}
